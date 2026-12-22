import { Chunk, DimensionId, SubChunk } from '../world/Chunk';
import { WorldType } from '../world/WorldGen';
import type { GenerateChunkErrorResponse, GenerateChunkRequest, GenerateChunkResponse } from './worldWorker';

type WorkerResponse = GenerateChunkResponse | GenerateChunkErrorResponse;

function defaultWorkerCount(): number {
  const hardwareConcurrency = typeof navigator === 'undefined' ? 4 : navigator.hardwareConcurrency || 4;
  return Math.min(4, Math.max(2, hardwareConcurrency - 1));
}

export class WorkerPool {
  private readonly workers: Worker[] = [];
  private readonly pending = new Map<
    number,
    { resolve: (chunk: Chunk) => void; reject: (err: unknown) => void; worker: Worker }
  >();
  private nextJobId = 1;
  private rr = 0;
  private disposed = false;

  constructor(count = defaultWorkerCount()) {
    for (let i = 0; i < Math.max(1, Math.floor(count)); i++) {
      this.workers.push(this.createWorker());
    }
  }

  private createWorker(): Worker {
    const worker = new Worker(new URL('./worldWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const resp = ev.data;
      const job = this.pending.get(resp.jobId);
      if (!job) return;
      this.pending.delete(resp.jobId);
      if (resp.type === 'error') {
        job.reject(new Error(resp.message));
        return;
      }

      try {
        const chunk = new Chunk(
          resp.cx,
          resp.cz,
          new Uint8Array(resp.biomes),
          new Uint16Array(resp.heightMap),
          resp.dimension
        );
        for (const sec of resp.sections) {
          const sc = new SubChunk(
            0,
            new Uint16Array(sec.blocks),
            new Uint8Array(sec.meta),
            new Uint8Array(sec.light)
          );
          sc.nonAirCount = sec.nonAirCount;
          chunk.subChunks[sec.sy] = sc;
        }
        for (const be of resp.blockEntities) {
          chunk.blockEntities.set(be.key, be.data);
        }
        chunk.populated = true;
        chunk.lit = true;
        chunk.markAllDirty();
        job.resolve(chunk);
      } catch (error) {
        job.reject(error);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      this.failWorker(worker, new Error(event.message || 'World worker failed.'));
    };
    worker.onmessageerror = () => {
      this.failWorker(worker, new Error('World worker returned an unreadable message.'));
    };
    return worker;
  }

  private failWorker(worker: Worker, error: Error): void {
    const workerIndex = this.workers.indexOf(worker);
    for (const [jobId, job] of this.pending) {
      if (job.worker === worker) {
        this.pending.delete(jobId);
        job.reject(error);
      }
    }

    worker.terminate();
    if (workerIndex >= 0) {
      if (this.disposed) {
        this.workers.splice(workerIndex, 1);
      } else {
        try {
          this.workers[workerIndex] = this.createWorker();
        } catch {
          this.workers.splice(workerIndex, 1);
        }
      }
    }
  }

  generateChunk(
    cx: number,
    cz: number,
    seed: string | number,
    worldType: WorldType,
    dimension: DimensionId
  ): Promise<Chunk> {
    if (this.disposed || this.workers.length === 0) {
      return Promise.reject(new Error('World worker pool is not available.'));
    }
    const jobId = this.nextJobId++;
    const worker = this.workers[this.rr++ % this.workers.length];
    return new Promise<Chunk>((resolve, reject) => {
      this.pending.set(jobId, { resolve, reject, worker });
      const req: GenerateChunkRequest = {
        type: 'generate',
        jobId,
        cx,
        cz,
        seed,
        worldType,
        dimension,
      };
      try {
        worker.postMessage(req);
      } catch (error) {
        this.pending.delete(jobId);
        reject(error);
      }
    });
  }

  get inFlightCount(): number {
    return this.pending.size;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const error = new Error('World worker pool disposed before chunk generation completed.');
    for (const job of this.pending.values()) job.reject(error);
    this.pending.clear();
    for (const w of this.workers) {
      w.terminate();
    }
    this.workers.length = 0;
  }
}
