import { TexId } from '../textures/TexIds';

export const TERRAIN_VERT = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in uint a_data0;
layout(location = 1) in uint a_data1;
layout(location = 2) in uint a_data2;

uniform mat4 u_viewProj;
uniform vec3 u_chunkOffset;
uniform vec3 u_cameraPos;
uniform float u_time;
uniform float u_fancyGraphics;
uniform float u_smoothLighting;

out vec2 v_uv;
out float v_texLayer;
out vec3 v_tint;
out float v_skyLight;
out float v_blockLight;
out float v_aoShade;
out float v_dirShade;
out float v_grassSide;
out float v_viewDist;
out vec3 v_worldPos;

const float DIR_SHADE[6] = float[6](1.0, 0.52, 0.80, 0.80, 0.64, 0.64);
const float AO_CURVE[4] = float[4](0.52, 0.70, 0.85, 1.0);

void main() {
  float lx = float(a_data0 & 0x1FFu) * (1.0 / 16.0);
  float ly = float((a_data0 >> 9u) & 0x1FFu) * (1.0 / 16.0);
  float lz = float((a_data0 >> 18u) & 0x1FFu) * (1.0 / 16.0);
  uint face = (a_data0 >> 27u) & 7u;
  uint ao = (a_data0 >> 30u) & 3u;

  float u = float(a_data1 & 0x1FFu) * (1.0 / 16.0);
  float v = float((a_data1 >> 9u) & 0x1FFu) * (1.0 / 16.0);
  float texLayer = float((a_data1 >> 18u) & 0x3FFu);
  float skyLight = float((a_data1 >> 28u) & 0xFu) / 15.0;

  float blockLight = float(a_data2 & 0xFu) / 15.0;
  vec3 tint = vec3(
    float((a_data2 >> 4u) & 0xFFu),
    float((a_data2 >> 12u) & 0xFFu),
    float((a_data2 >> 20u) & 0xFFu)
  ) / 255.0;
  uint flags = (a_data2 >> 28u) & 0xFu;

  vec3 pos = u_chunkOffset + vec3(lx, ly, lz);

  if (u_fancyGraphics > 0.5) {
    if ((flags & 2u) != 0u) {
      float anchor = ((flags & 8u) != 0u) ? clamp(1.0 - v, 0.0, 1.0) : 1.0;
      float wave = sin(u_time * 1.8 + pos.x * 0.22 + pos.z * 0.22 + pos.y * 0.15);
      pos.x += wave * 0.022 * anchor;
      pos.z += cos(u_time * 1.5 + pos.z * 0.22 + pos.x * 0.18) * 0.016 * anchor;
    } else if ((flags & 4u) != 0u) {
      float wave = sin(u_time * 2.8 + pos.x * 1.5 + pos.z * 1.5) * 0.04;
      float edgeWeight = (flags & 8u) != 0u ? clamp((1.0 - v) / 0.875, 0.0, 1.0) : 1.0;
      pos.y += wave * edgeWeight;
    }
  }

  v_worldPos = pos;
  vec4 clip = u_viewProj * vec4(pos, 1.0);
  gl_Position = clip;
  v_viewDist = length(pos - u_cameraPos);

  v_uv = vec2(u, v);
  v_texLayer = texLayer;
  v_tint = tint;
  v_skyLight = skyLight;
  v_blockLight = blockLight;
  v_aoShade = mix(1.0, AO_CURVE[ao], u_smoothLighting);
  v_dirShade = ((flags & 8u) != 0u) ? 1.0 : DIR_SHADE[min(face, 5u)];
  v_grassSide = ((flags & 1u) != 0u) ? 1.0 : 0.0;
}
`;

export const TERRAIN_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray u_textures;
uniform float u_alphaCutoff;
uniform float u_skyLightLevel;
uniform vec3 u_skyLightTint;
uniform vec3 u_fogColor;
uniform float u_fogStart;
uniform float u_fogEnd;
uniform float u_ambientFloor;
uniform float u_time;

in vec2 v_uv;
in float v_texLayer;
in vec3 v_tint;
in float v_skyLight;
in float v_blockLight;
in float v_aoShade;
in float v_dirShade;
in float v_grassSide;
in float v_viewDist;
in vec3 v_worldPos;

out vec4 fragColor;

const float TEX_GRASS_OVERLAY = ${TexId.GrassSideOverlay}.0;

void main() {
  vec4 texel = texture(u_textures, vec3(v_uv, v_texLayer));
  if (u_alphaCutoff > 0.0 && texel.a < u_alphaCutoff) {
    discard;
  }

  vec3 albedo = texel.rgb;
  if (v_grassSide > 0.5) {
    vec4 ov = texture(u_textures, vec3(v_uv, TEX_GRASS_OVERLAY));
    albedo = mix(albedo, ov.rgb * v_tint, ov.a);
  } else {
    albedo *= v_tint;
  }

  // Dual-channel Minecraft-style lightmap curve
  float skyCurve = pow(clamp(v_skyLight, 0.0, 1.0), 1.45) * u_skyLightLevel;
  float flicker = 1.0 + 0.025 * sin(u_time * 8.5 + v_worldPos.x * 2.0 + v_worldPos.z * 2.0);
  float blkCurve = pow(clamp(v_blockLight, 0.0, 1.0), 1.55) * flicker;

  vec3 skyCol = skyCurve * u_skyLightTint;
  vec3 blkCol = blkCurve * vec3(1.0, 0.78, 0.48);
  vec3 light = max(skyCol, blkCol) + blkCol * 0.22 * (1.0 - skyCol);
  light = max(light, vec3(u_ambientFloor));
  light = min(light, vec3(1.05));

  vec3 lit = albedo * light * (v_aoShade * v_dirShade);

  float fogFactor = clamp((v_viewDist - u_fogStart) / max(u_fogEnd - u_fogStart, 1.0), 0.0, 1.0);
  fogFactor = fogFactor * fogFactor;
  vec3 finalRgb = mix(lit, u_fogColor, fogFactor);

  fragColor = vec4(finalRgb, texel.a);
}
`;

export const SKY_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
uniform mat4 u_viewProjNoTrans;
out vec3 v_dir;

void main() {
  v_dir = a_pos;
  vec4 p = u_viewProjNoTrans * vec4(a_pos, 1.0);
  gl_Position = p.xyww;
}
`;

export const SKY_FRAG = `#version 300 es
precision highp float;

in vec3 v_dir;
uniform vec3 u_zenithColor;
uniform vec3 u_horizonColor;
uniform vec3 u_sunDir;
uniform float u_sunGlow;
uniform float u_starAlpha;
uniform float u_starAngle;
uniform float u_time;
uniform vec3 u_fogColor;
uniform float u_fogBlend;

out vec4 fragColor;

float hash3(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 d = normalize(v_dir);
  float h = clamp(d.y, -0.2, 1.0);
  float grad = pow(clamp(h, 0.0, 1.0), 0.55);
  vec3 col = mix(u_horizonColor, u_zenithColor, grad);

  // Sunrise / sunset warm horizon glow
  if (u_sunGlow > 0.01) {
    float sunAlign = max(dot(normalize(vec3(d.x, 0.0, d.z) + vec3(1e-4, 0.0, 1e-4)), normalize(vec3(u_sunDir.x, 0.0, u_sunDir.z) + vec3(1e-4, 0.0, 1e-4))), 0.0);
    float band = exp(-abs(d.y) * 6.5) * pow(sunAlign, 2.0);
    col = mix(col, vec3(1.0, 0.45, 0.18), clamp(band * u_sunGlow * 0.85, 0.0, 0.85));
  }

  // Procedural crisp blocky stars rotating with the celestial sphere at night
  if (u_starAlpha > 0.01 && d.y > 0.02) {
    float cs = cos(u_starAngle);
    float sn = sin(u_starAngle);
    vec3 rd = vec3(d.x * cs + d.y * sn, -d.x * sn + d.y * cs, d.z);
    vec3 cell = floor(rd * 110.0);
    float rnd = hash3(cell);
    if (rnd > 0.992) {
      float twinkle = 0.75 + 0.25 * sin(u_time * 3.0 + rnd * 100.0);
      col += vec3(0.92, 0.95, 1.0) * u_starAlpha * twinkle * smoothstep(0.02, 0.2, d.y);
    }
  }

  col = mix(col, u_fogColor, u_fogBlend);
  fragColor = vec4(col, 1.0);
}
`;

export const CELESTIAL_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec2 a_uv;

uniform mat4 u_mvp;
out vec2 v_uv;

void main() {
  v_uv = a_uv;
  gl_Position = u_mvp * vec4(a_pos, 1.0);
}
`;

export const CELESTIAL_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform vec4 u_color;
uniform float u_moonPhase;
uniform float u_isMoon;

out vec4 fragColor;

void main() {
  vec4 c = u_color;
  if (u_isMoon > 0.5) {
    vec2 pixel = floor(v_uv * 8.0) + 0.5;
    vec2 point = (pixel - vec2(4.0)) / 3.5;
    float radius = length(point);
    if (radius > 1.0) discard;
    float phase = mod(floor(u_moonPhase * 8.0 + 0.5), 8.0);
    float halfWidth = sqrt(max(0.0, 1.0 - point.y * point.y));
    bool lit = false;
    if (phase == 0.0) {
      lit = false;
    } else if (phase < 4.0) {
      float threshold = halfWidth * cos(phase * 0.78539816339);
      lit = point.x > threshold;
    } else if (phase == 4.0) {
      lit = true;
    } else {
      float threshold = halfWidth * cos((phase - 4.0) * 0.78539816339);
      lit = point.x < threshold;
    }
    float crater = fract(sin(dot(pixel, vec2(12.9898, 78.233))) * 43758.5453);
    c.rgb *= (lit ? 1.0 : 0.12) * (0.88 + 0.12 * crater);
  }
  fragColor = c;
}
`;

export const CLOUD_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;

uniform mat4 u_viewProj;
uniform vec3 u_offset;
uniform vec3 u_cameraPos;

out float v_shade;
out float v_dist;

void main() {
  vec3 world = a_pos + u_offset;
  vec4 clip = u_viewProj * vec4(world, 1.0);
  gl_Position = clip;
  v_dist = length(world - u_cameraPos);
  v_shade = a_normal.y > 0.5 ? 1.0 : (a_normal.y < -0.5 ? 0.72 : 0.86);
}
`;

export const CLOUD_FRAG = `#version 300 es
precision highp float;
in float v_shade;
in float v_dist;

uniform vec3 u_cloudColor;
uniform vec3 u_fogColor;
uniform float u_fogStart;
uniform float u_fogEnd;

out vec4 fragColor;

void main() {
  vec3 col = u_cloudColor * v_shade;
  float fog = clamp((v_dist - u_fogStart) / max(u_fogEnd - u_fogStart, 1.0), 0.0, 1.0);
  col = mix(col, u_fogColor, fog);
  fragColor = vec4(col, 0.82 * (1.0 - fog * 0.85));
}
`;

export const ENTITY_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;

uniform mat4 u_model;
uniform mat4 u_viewProj;
uniform vec3 u_cameraPos;
out vec3 v_normal;
out vec2 v_uv;
out float v_dist;

void main() {
  vec4 world = u_model * vec4(a_pos, 1.0);
  vec4 clip = u_viewProj * world;
  gl_Position = clip;
  v_normal = mat3(u_model) * a_normal;
  v_uv = a_uv;
  v_dist = length(world.xyz - u_cameraPos);
}
`;

export const ENTITY_FRAG = `#version 300 es
precision highp float;
in vec3 v_normal;
in vec2 v_uv;
in float v_dist;

uniform sampler2D u_tex;
uniform float u_useTex;
uniform vec4 u_tint;
uniform float u_light;
uniform float u_hurtFlash;
uniform vec3 u_fogColor;
uniform float u_fogStart;
uniform float u_fogEnd;

out vec4 fragColor;

void main() {
  vec4 base = u_useTex > 0.5 ? texture(u_tex, v_uv) : vec4(1.0);
  if (base.a < 0.1) discard;
  vec3 n = normalize(v_normal);
  float dir = 0.65 + 0.35 * max(n.y * 0.8 + n.z * 0.25 + n.x * 0.15, -0.3);
  vec3 col = base.rgb * u_tint.rgb * dir * u_light;
  if (u_hurtFlash > 0.01) {
    col = mix(col, vec3(0.95, 0.15, 0.15), u_hurtFlash);
  }
  float fog = clamp((v_dist - u_fogStart) / max(u_fogEnd - u_fogStart, 1.0), 0.0, 1.0);
  col = mix(col, u_fogColor, fog * fog);
  fragColor = vec4(col, base.a * u_tint.a);
}
`;

export const LINE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
uniform mat4 u_mvp;
void main() {
  gl_Position = u_mvp * vec4(a_pos, 1.0);
}
`;

export const LINE_FRAG = `#version 300 es
precision highp float;
uniform vec4 u_color;
out vec4 fragColor;
void main() {
  fragColor = u_color;
}
`;

export const PARTICLE_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_color;
layout(location = 3) in float a_texLayer;

uniform mat4 u_viewProj;
uniform vec3 u_cameraPos;
out vec2 v_uv;
out vec4 v_color;
out float v_texLayer;
out float v_dist;

void main() {
  gl_Position = u_viewProj * vec4(a_pos, 1.0);
  v_uv = a_uv;
  v_color = a_color;
  v_texLayer = a_texLayer;
  v_dist = length(a_pos - u_cameraPos);
}
`;

export const PARTICLE_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;

uniform sampler2DArray u_textures;
uniform vec3 u_fogColor;
uniform float u_fogStart;
uniform float u_fogEnd;
uniform float u_light;
in vec2 v_uv;
in vec4 v_color;
in float v_texLayer;
in float v_dist;
out vec4 fragColor;

void main() {
  vec4 t = texture(u_textures, vec3(v_uv, v_texLayer));
  if (t.a < 0.1) discard;
  vec3 col = t.rgb * v_color.rgb * u_light;
  float fog = clamp((v_dist - u_fogStart) / max(u_fogEnd - u_fogStart, 1.0), 0.0, 1.0);
  col = mix(col, u_fogColor, fog * fog);
  fragColor = vec4(col, t.a * v_color.a);
}
`;
