import { clamp } from '../math/math';
import { MaterialSound } from '../registry/blocks';

export interface SpatialSoundParams {
  gain: number;
  pan: number;
}

export function computeSpatialSound(
  listenerX: number,
  listenerY: number,
  listenerZ: number,
  listenerYaw: number,
  soundX: number,
  soundY: number,
  soundZ: number,
  maxDistance = 24
): SpatialSoundParams | null {
  const dx = soundX - listenerX;
  const dy = soundY - listenerY;
  const dz = soundZ - listenerZ;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > maxDistance) return null;
  if (dist < 0.001) return { gain: 1, pan: 0 };
  const gain = Math.pow(clamp(1 - dist / maxDistance, 0, 1), 1.5);
  const rx = Math.cos(listenerYaw);
  const rz = -Math.sin(listenerYaw);
  const pan = clamp((dx * rx + dz * rz) / dist, -1, 1);
  return { gain, pan };
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private musicTimer: number | null = null;
  private listenerX = 0;
  private listenerY = 0;
  private listenerZ = 0;
  private listenerYaw = 0;
  private hasListener = false;

  masterVolume = 0.7;
  sfxVolume = 0.8;
  musicVolume = 0.35;

  setListener(x: number, y: number, z: number, yaw: number): void {
    this.listenerX = x;
    this.listenerY = y;
    this.listenerZ = z;
    this.listenerYaw = yaw;
    this.hasListener = true;
  }

  private createSfxDestination(
    x?: number,
    y?: number,
    z?: number,
    maxDistance = 24
  ): AudioNode | null {
    if (!this.ctx || !this.sfxGain) return null;
    if (
      !this.hasListener ||
      x === undefined ||
      y === undefined ||
      z === undefined
    ) {
      return this.sfxGain;
    }
    const spatial = computeSpatialSound(
      this.listenerX,
      this.listenerY,
      this.listenerZ,
      this.listenerYaw,
      x,
      y,
      z,
      maxDistance
    );
    if (!spatial || spatial.gain <= 0.005) return null;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(spatial.gain, this.ctx.currentTime);
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(spatial.pan, this.ctx.currentTime);
      g.connect(panner);
      panner.connect(this.sfxGain);
    } else {
      g.connect(this.sfxGain);
    }
    return g;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyVolumes();

      // Create 2s white noise buffer (looped when playing long sounds)
      const sr = this.ctx.sampleRate;
      const len = sr * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const ch = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;

      this.startAmbientMusicLoop();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.setValueAtTime(this.masterVolume, t);
    this.sfxGain.gain.setValueAtTime(this.sfxVolume, t);
    this.musicGain.gain.setValueAtTime(this.musicVolume, t);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    dest: 'sfx' | 'music' | AudioNode = 'sfx',
    delay = 0
  ): void {
    if (!this.ctx || !this.sfxGain || !this.musicGain) return;
    const target = dest === 'music' ? this.musicGain : dest === 'sfx' ? this.sfxGain : dest;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + Math.min(0.012, duration * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(g);
    g.connect(target);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private playNoise(
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    duration: number,
    gainVal: number,
    delay = 0,
    dest?: AudioNode
  ): void {
    if (!this.ctx || !this.noiseBuffer || !this.sfxGain) return;
    const target = dest ?? this.sfxGain;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.setValueAtTime(q, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(target);
    src.start(t, Math.random() * 1.0, duration + 0.02);
  }

  playMaterial(
    mat: MaterialSound,
    action: 'break' | 'place' | 'step',
    x?: number,
    y?: number,
    z?: number
  ): void {
    if (!this.ctx) return;
    const dest = this.createSfxDestination(x, y, z, 20);
    if (!dest) return;
    const jitter = 0.88 + Math.random() * 0.24;
    const vol = action === 'step' ? 0.14 : 0.28;

    switch (mat) {
      case 'stone':
      case 'netherrack':
        this.playNoise('bandpass', 1400 * jitter, 2.5, 0.07, vol, 0, dest);
        this.playTone(210 * jitter, 90 * jitter, 0.06, 'triangle', vol * 0.6, dest);
        break;
      case 'metal':
        this.playTone(620 * jitter, 420 * jitter, 0.09, 'sine', vol * 0.6, dest);
        this.playNoise('highpass', 2200 * jitter, 3, 0.06, vol * 0.7, 0, dest);
        break;
      case 'wood':
        this.playTone(170 * jitter, 75 * jitter, 0.09, 'triangle', vol * 0.85, dest);
        this.playNoise('bandpass', 720 * jitter, 1.8, 0.07, vol * 0.7, 0, dest);
        break;
      case 'grass':
      case 'leaves':
        this.playNoise('bandpass', 2100 * jitter, 1.4, 0.09, vol * 0.8, 0, dest);
        break;
      case 'dirt':
      case 'gravel':
        this.playNoise('lowpass', 950 * jitter, 1.0, 0.1, vol, 0, dest);
        break;
      case 'sand':
      case 'snow':
      case 'wool':
        this.playNoise('bandpass', 1100 * jitter, 0.8, 0.09, vol * 0.75, 0, dest);
        break;
      case 'water':
        this.playNoise('bandpass', 620 * jitter, 1.4, 0.16, vol * 0.85, 0, dest);
        this.playTone(300 * jitter, 520 * jitter, 0.11, 'sine', vol * 0.35, dest);
        break;
      case 'lava':
        this.playNoise('lowpass', 360 * jitter, 0.9, 0.22, vol * 0.85, 0, dest);
        this.playTone(95 * jitter, 60 * jitter, 0.16, 'triangle', vol * 0.4, dest);
        break;
      case 'glass':
        if (action === 'break') {
          this.playTone(2400 * jitter, 1800, 0.12, 'sine', vol * 0.5, dest);
          this.playTone(3600 * jitter, 2700, 0.1, 'sine', vol * 0.4, dest, 0.02);
          this.playNoise('highpass', 3200, 1.2, 0.15, vol * 0.9, 0, dest);
        } else {
          this.playTone(1400 * jitter, 1100, 0.05, 'sine', vol * 0.35, dest);
        }
        break;
      default:
        this.playNoise('bandpass', 1200 * jitter, 1.5, 0.07, vol, 0, dest);
    }
  }

  playNamed(name: string, x?: number, y?: number, z?: number): void {
    if (!this.ctx) return;
    const maxDist = name === 'thunder' ? 128 : name === 'explode' ? 48 : 24;
    const dest = this.createSfxDestination(x, y, z, maxDist);
    if (!dest) return;
    switch (name) {
      case 'click':
        this.playTone(880, 720, 0.035, 'square', 0.08, dest);
        break;
      case 'pop':
        this.playTone(580, 1180, 0.065, 'sine', 0.18, dest);
        break;
      case 'hurt':
        this.playTone(150, 65, 0.14, 'sawtooth', 0.25, dest);
        this.playNoise('lowpass', 700, 1, 0.12, 0.22, 0, dest);
        break;
      case 'mob_hurt':
        this.playTone(280, 150, 0.11, 'triangle', 0.16, dest);
        this.playNoise('bandpass', 1050, 1.2, 0.08, 0.12, 0, dest);
        break;
      case 'splash':
        this.playNoise('bandpass', 650, 1.2, 0.28, 0.28, 0, dest);
        this.playTone(260, 520, 0.16, 'sine', 0.12, dest);
        break;
      case 'bow':
        this.playTone(380, 140, 0.14, 'triangle', 0.22, dest);
        this.playNoise('highpass', 1800, 1.5, 0.08, 0.14, 0, dest);
        break;
      case 'arrow_hit':
        this.playTone(620, 320, 0.07, 'triangle', 0.18, dest);
        break;
      case 'explode':
        this.playTone(95, 28, 0.65, 'sawtooth', 0.45, dest);
        this.playNoise('lowpass', 420, 0.7, 0.85, 0.5, 0, dest);
        break;
      case 'thunder':
        this.playNoise('lowpass', 240, 0.8, 1.6, 0.45, 0, dest);
        this.playTone(72, 30, 1.2, 'triangle', 0.25, dest);
        break;
      case 'fuse':
      case 'creeper_fuse':
        this.playNoise('highpass', 2800, 1.5, 0.8, 0.22, 0, dest);
        break;
      case 'eat':
        this.playNoise('bandpass', 1100, 2, 0.07, 0.16, 0, dest);
        break;
      case 'burp':
        this.playTone(130, 85, 0.22, 'sawtooth', 0.18, dest);
        break;
      case 'levelup':
        this.playTone(587, 587, 0.12, 'triangle', 0.2, dest, 0);
        this.playTone(880, 880, 0.22, 'triangle', 0.24, dest, 0.1);
        break;
      case 'door':
        this.playTone(220, 160, 0.08, 'triangle', 0.18, dest);
        break;
      case 'chest_open':
        this.playTone(150, 210, 0.14, 'triangle', 0.16, dest);
        this.playNoise('lowpass', 600, 1, 0.12, 0.12, 0, dest);
        break;
      case 'chest_close':
        this.playTone(190, 120, 0.14, 'triangle', 0.16, dest);
        this.playNoise('lowpass', 500, 1, 0.1, 0.1, 0, dest);
        break;
      case 'portal':
        this.playTone(190, 310, 0.6, 'sine', 0.18, dest);
        this.playTone(285, 160, 0.6, 'triangle', 0.12, dest, 0.05);
        break;
      case 'pig_ambient':
        this.playTone(260, 190, 0.09, 'sawtooth', 0.1, dest);
        this.playTone(240, 175, 0.1, 'sawtooth', 0.1, dest, 0.11);
        break;
      case 'cow_ambient':
        this.playTone(115, 88, 0.5, 'sawtooth', 0.12, dest);
        break;
      case 'sheep_ambient':
        this.playTone(235, 210, 0.32, 'triangle', 0.11, dest);
        break;
      case 'chicken_ambient':
        this.playTone(540, 720, 0.07, 'triangle', 0.09, dest);
        break;
      case 'zombie_ambient':
        this.playTone(95, 68, 0.45, 'sawtooth', 0.12, dest);
        break;
      case 'skeleton_ambient':
        this.playNoise('bandpass', 2400, 4, 0.04, 0.12, 0, dest);
        this.playNoise('bandpass', 2100, 4, 0.04, 0.12, 0.07, dest);
        break;
      case 'spider_ambient':
        this.playNoise('highpass', 3200, 3, 0.1, 0.1, 0, dest);
        break;
    }
  }

  private startAmbientMusicLoop(): void {
    // Calm Minecraft-inspired C Major pentatonic soft piano notes
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
    const scheduleNext = () => {
      if (this.ctx && this.musicVolume > 0.01 && this.masterVolume > 0.01) {
        const note = scale[Math.floor(Math.random() * scale.length)];
        const fifth = note * 1.5;
        this.playTone(note, note * 0.998, 3.2, 'sine', 0.12, 'music', 0);
        this.playTone(note * 0.5, note * 0.5, 4.0, 'triangle', 0.05, 'music', 0.02);
        if (Math.random() < 0.6) {
          this.playTone(fifth, fifth * 0.998, 2.8, 'sine', 0.07, 'music', 0.85);
        }
      }
      this.musicTimer = window.setTimeout(scheduleNext, 3500 + Math.random() * 5500);
    };
    this.musicTimer = window.setTimeout(scheduleNext, 2500);
  }

  dispose(): void {
    if (this.musicTimer !== null) clearTimeout(this.musicTimer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
