// Shelf Theory intro: 12 s, 30 fps, rendered headless with vgpu (WebGPU via Dawn) and piped to ffmpeg.
//   node video/render.mjs                      -> 4K frames piped to ffmpeg (video/out/intro-4k.mp4)
//   node video/render.mjs --w 1280 --h 720 --png 0,90,200,359   -> test stills in video/out/check
//   node video/render.mjs --frames-dir 1600     -> 1600-wide WebP frame sequence for the site's scroll scrub
// Time comes only from the frame number (t = frame / fps), so every render of a frame is identical.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { init, target, effect, frame, sampler, texture } from 'vgpu/node'
import { prepareShader } from '@vgpu/wgsl/prepare'

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`)
  return i >= 0 ? process.argv[i + 1] : d
}
const FPS = 30
const DUR = 12
const N = FPS * DUR
const W = Number(arg('w', 3840))
const H = Number(arg('h', 2160))
const PNG = arg('png', '')
const FRAMES_DIR = arg('frames-dir', '')
const OUT = path.resolve('video/out')
fs.mkdirSync(OUT, { recursive: true })

/* ---------- palette (from src/styles.css) ---------- */
// ivory #F8F5EF, espresso/ink #1F1B18, oxblood #B8381F, brass #C9974E / #E3A857

/* ---------- text atlas: real fonts via sharp/pango ---------- */
const DISPLAY = 'video/fonts/FunnelDisplay-Medium.ttf'
const SANS = 'video/fonts/FunnelSans-Medium.ttf'
const TEXTS = [
  ['Shelf Theory', 'Funnel Display Medium 120', DISPLAY], // 0 brass sign
  ['Sri Lakshmi Provisions', 'Funnel Display Medium 110', DISPLAY], // 1 shop sign
  ['PROVISIONS · SNACKS · DAIRY', 'Funnel Sans Medium 44', SANS], // 2 shop sign small line
  ['Malabar Crisp', 'Funnel Display Medium 96', DISPLAY], // 3
  ['BANANA CHIPS', 'Funnel Sans Medium 52', SANS], // 4
  ['Cocoa Crumb', 'Funnel Display Medium 96', DISPLAY], // 5
  ['DARK CHOCOLATE', 'Funnel Sans Medium 52', SANS], // 6
  ['Crumbly', 'Funnel Display Medium 96', DISPLAY], // 7
  ['RED VELVET COOKIES', 'Funnel Sans Medium 52', SANS], // 8
  ['Sunny Bite', 'Funnel Display Medium 96', DISPLAY], // 9
  ['MASALA PUFFS', 'Funnel Sans Medium 52', SANS], // 10
  ['Spice Route', 'Funnel Display Medium 96', DISPLAY], // 11
  ['CHILLI MIX', 'Funnel Sans Medium 52', SANS], // 12
  ['Teal Leaf', 'Funnel Display Medium 96', DISPLAY], // 13
  ['TAPIOCA CHIPS', 'Funnel Sans Medium 52', SANS], // 14
  ['EST. 1987', 'Funnel Sans Medium 40', SANS], // 15 shop sign corner
]
const AW = 4096
const AH = 4096
// real photographs printed in each pack's window (the site's photo set, public/photos)
const PHOTO_KEYS = ['banana-chips', 'cookie-tray', 'bakery-tray', 'namkeen-bowls', 'namkeen-scoop', 'chips-bowl']
async function buildAtlas() {
  const pieces = []
  for (const [t, font, file] of TEXTS) {
    const { data, info } = await sharp({ text: { text: `<span foreground="#FFFFFF">${t}</span>`, font, fontfile: file, rgba: true, dpi: 150 } }).raw().toBuffer({ resolveWithObject: true })
    pieces.push({ data, w: info.width, h: info.height })
  }
  for (const k of PHOTO_KEYS) {
    const { data, info } = await sharp(`public/photos/${k}.webp`).resize(720, 720, { fit: 'cover', position: 'attention' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    pieces.push({ data, w: info.width, h: info.height })
  }
  // shelf-pack into rows, 24 px gutters so mips never bleed between entries
  const G = 24
  let x = G, y = G, row = 0
  const rects = []
  const comps = []
  for (const p of pieces) {
    if (x + p.w + G > AW) (x = G), (y += row + G), (row = 0)
    comps.push({ input: p.data, raw: { width: p.w, height: p.h, channels: 4 }, left: x, top: y })
    rects.push([x / AW, y / AH, p.w / AW, p.h / AH, p.w / p.h])
    x += p.w + G
    row = Math.max(row, p.h)
  }
  if (y + row > AH) throw new Error('atlas overflow')
  const base = await sharp({ create: { width: AW, height: AH, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } }).composite(comps).raw().toBuffer()
  return { base, rects }
}

/* ---------- timeline ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const easeOut = (u) => 1 - Math.pow(1 - u, 3)
const smooth = (a, b, v) => {
  const u = clamp((v - a) / (b - a))
  return u * u * (3 - 2 * u)
}
// monotone cubic (Fritsch-Carlson): passes through every key with no overshoot, velocity continuous
function monotone(ts, vs) {
  const n = ts.length
  const d = [], m = new Array(n)
  for (let i = 0; i < n - 1; i++) d.push((vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]))
  m[0] = d[0]
  m[n - 1] = d[n - 2]
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (3 * (ts[i + 1] - ts[i - 1])) / ((2 * ts[i + 1] - ts[i] - ts[i - 1]) / d[i - 1] + (ts[i + 1] + ts[i] - 2 * ts[i - 1]) / d[i])
  return (t) => {
    if (t <= ts[0]) return vs[0]
    if (t >= ts[n - 1]) return vs[n - 1]
    let i = 0
    while (t > ts[i + 1]) i++
    const h = ts[i + 1] - ts[i]
    const s = (t - ts[i]) / h
    const s2 = s * s, s3 = s2 * s
    return (2 * s3 - 3 * s2 + 1) * vs[i] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * vs[i + 1] + (s3 - s2) * h * m[i + 1]
  }
}
// A real room: a wooden table against a plaster wall, late sun through leaves. World units are metres-ish:
// the table top is y = 0, the wall is z = WALLZ, the camera looks along +z.
const WALLZ = 2.6
const PACKS = [
  // x, z (depth on the table), half w, half h, type (0 pouch, 1 box, 2 packet), body, accent, ink, label ids, photo, drop order
  { x: -0.3, z: 0.95, hw: 0.1, hh: 0.155, type: 2, body: [0.184, 0.49, 0.227], acc: [0.95, 0.76, 0.19], ink: [0.98, 0.96, 0.88], name: 3, sub: 4, photo: 0, order: 0 },
  { x: -0.6, z: 1.05, hw: 0.105, hh: 0.15, type: 0, body: [0.227, 0.137, 0.094], acc: [0.79, 0.59, 0.31], ink: [0.96, 0.9, 0.8], name: 5, sub: 6, photo: 1, order: 1 },
  { x: 0.0, z: 1.0, hw: 0.12, hh: 0.13, type: 1, body: [0.95, 0.71, 0.13], acc: [0.72, 0.22, 0.12], ink: [0.25, 0.12, 0.05], name: 9, sub: 10, photo: 3, order: 2 },
  { x: 0.31, z: 0.93, hw: 0.105, hh: 0.15, type: 0, body: [0.66, 0.133, 0.2], acc: [0.95, 0.82, 0.75], ink: [1.0, 0.95, 0.9], name: 7, sub: 8, photo: 2, order: 3 },
  { x: 0.61, z: 1.06, hw: 0.105, hh: 0.15, type: 0, body: [0.12, 0.435, 0.42], acc: [0.91, 0.77, 0.41], ink: [0.97, 0.95, 0.88], name: 13, sub: 14, photo: 5, order: 4 },
  { x: 9.0, z: 1.0, hw: 0.1, hh: 0.15, type: 2, body: [0.96, 0.94, 0.9], acc: [0.88, 0.4, 0.17], ink: [0.42, 0.13, 0.06], name: 11, sub: 12, photo: 4, order: 99 }, // spare slot, off stage
]
const KT = [0, 4.0, 8.0, 12.0]
const camDist = monotone(KT, [2.05, 1.85, 1.6, 1.5])
const camX = monotone(KT, [0.12, 0.06, -0.02, -0.03])
const camH = monotone(KT, [0.42, 0.39, 0.36, 0.35])
const camPitch = monotone(KT, [0.03, 0.04, 0.055, 0.06])

function state(t) {
  const packs = PACKS.map((p) => {
    const start = 3.1 + p.order * 0.5
    const u = clamp((t - start) / 0.85)
    const v = easeOut(clamp(u / 0.7))
    const b = clamp((u - 0.7) / 0.3)
    // lowered into place from above the frame, one small settle as it lands
    const lift = 1.2 * (1 - v) + 0.018 * Math.sin(b * Math.PI) * (1 - b)
    const rot = (p.order % 2 ? 1 : -1) * (0.22 * (1 - v) * (1 - v) + 0.02 * Math.sin(b * Math.PI) * (1 - b))
    return [p.x, lift, rot, p.order > 50 ? 0 : clamp(u / 0.1)]
  })
  return {
    cam: [camX(t), camH(t), camDist(t), camPitch(t)],
    light: 0.22 + 0.78 * smooth(0.0, 2.2, t),
    focus: camDist(t) + 1.0,
    packs,
  }
}

/* ---------- shaders ---------- */
const COMMON = /* wgsl */ `
struct P {
  a: vec4f,      // res.x, res.y, time, frame
  cam: vec4f,    // x, height, distance from z = 0, pitch
  ph: vec4f,     // light, focus distance, unused, unused
  ph2: vec4f,    // unused
  ph3: vec4f,    // unused
  packs: array<vec4f, 6>,   // x, lift above the table, rot, alpha
  pc0: array<vec4f, 6>,     // body rgb, type
  pc1: array<vec4f, 6>,     // accent rgb, half w
  pc2: array<vec4f, 6>,     // ink rgb, half h
  pl: array<vec4f, 6>,      // name id, sub id, photo id, z
  rects: array<vec4f, 24>,  // atlas x, y, w, h (16 texts, then 6 photos)
  aspects: array<vec4f, 6>, // text aspect ratios, 4 per vec4
}
@group(0) @binding(0) var<uniform> p: P;
`

const SCENE = COMMON + /* wgsl */ `
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;

const WALLZ = ${WALLZ};
const F = 1.7;
const SUN = vec3f(1.0, 0.74, 0.46);

fn hash21(q: vec2f) -> f32 { let h = dot(q, vec2f(127.1, 311.7)); return fract(sin(h) * 43758.5453); }
fn noise(q: vec2f) -> f32 {
  let i = floor(q); let f = fract(q); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), u.x), mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn fbm(q: vec2f) -> f32 { var s = 0.0; var a = 0.5; var x = q; for (var i = 0; i < 5; i++) { s += a * noise(x); x = x * 2.03 + 7.1; a *= 0.5; } return s; }
fn sdBox(q: vec2f, b: vec2f) -> f32 { let d = abs(q) - b; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0); }
fn sdRound(q: vec2f, b: vec2f, r: f32) -> f32 { return sdBox(q, b - vec2f(r)) - r; }
fn aspectOf(i: i32) -> f32 { return p.aspects[i / 4][i % 4]; }
fn fill(d: f32, pw: f32) -> f32 { return clamp(0.5 - d / pw, 0.0, 1.0); }
fn rot2(q: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * q.x + s * q.y, -s * q.x + c * q.y); }

fn text(i: i32, w: vec2f, c: vec2f, hMax: f32, maxW: f32, pw: f32) -> f32 {
  let wd = min(hMax * aspectOf(i), maxW);
  let h = wd / aspectOf(i);
  let luv = vec2f((w.x - c.x) / wd + 0.5, 0.5 - (w.y - c.y) / h);
  if (luv.x < 0.0 || luv.x > 1.0 || luv.y < 0.0 || luv.y > 1.0) { return 0.0; }
  let r = p.rects[i];
  return textureSampleGrad(atlas, smp, r.xy + luv * r.zw, vec2f(pw / wd * r.z, 0.0), vec2f(0.0, pw / h * r.w)).a;
}

fn lightDir() -> vec3f { return normalize(vec3f(-0.62, 0.5, -0.6)); }

// leaf shadows: soft elongated leaves scattered on a jittered grid (two sizes), swaying a little
fn leafLayer(u: vec2f, scale: f32, seed: f32, t: f32) -> f32 {
  let g = u * scale;
  let cell = floor(g);
  var occ = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let cc = cell + vec2f(f32(i), f32(j));
      let r = hash21(cc + seed);
      if (r < 0.45) { continue; }
      let c = cc + vec2f(hash21(cc + seed + 1.3), hash21(cc + seed + 2.7));
      let ang = hash21(cc + seed + 5.1) * 3.14159 + sin(t * 0.6 + r * 9.0) * 0.08;
      let q = rot2(g - c, ang);
      let len = 0.45 + 0.35 * hash21(cc + seed + 8.2);
      let d = length(q / vec2f(len, len * 0.38)) - 1.0;
      occ = max(occ, smoothstep(0.6, -0.35, d));
    }
  }
  return occ;
}

// Sun at a world point: a broad diagonal shaft through a window, broken by the shadows of leaves. 1 = full sun.
fn sunAt(P: vec3f, t: f32) -> f32 {
  let L = lightDir();
  let a = normalize(cross(L, vec3f(0.0, 1.0, 0.0)));
  let b = cross(a, L);
  let u = vec2f(dot(P, a), dot(P, b));
  let T = vec3f(0.15, 0.55, 1.6);
  let c = vec2f(dot(T, a), dot(T, b));
  let du = u - c;
  let shaft = smoothstep(1.3, 0.25, abs(du.x + du.y * 0.35)) * smoothstep(-2.2, -0.6, du.y) * smoothstep(2.2, 0.8, du.y);
  let sway = vec2f(sin(t * 0.7) * 0.05 + sin(t * 1.9) * 0.012, cos(t * 0.55) * 0.03);
  let cluster = smoothstep(0.38, 0.62, fbm(u * 0.7 + vec2f(4.0, 2.0)));
  let leaves = max(leafLayer(u + sway, 1.6, 1.0, t) * 0.8, leafLayer(u + sway * 1.6, 3.6, 7.0, t) * 0.55) * cluster;
  return shaft * (1.0 - leaves);
}

struct Hit { c: vec3f, a: f32 }

// one product pack, q in its own frame (y up, centre at 0)
fn pack(i: i32, q: vec2f, pw: f32, L: vec3f, sun: f32) -> Hit {
  var out: Hit; out.c = vec3f(0.0); out.a = 0.0;
  let hw = p.pc1[i].w; let hh = p.pc2[i].w;
  let ty = i32(p.pc0[i].w);
  let body = p.pc0[i].xyz; let acc = p.pc1[i].xyz;
  var d: f32;
  var shade = 1.0;
  if (ty == 1) {
    d = sdBox(q, vec2f(hw, hh));
  } else {
    d = sdRound(q, vec2f(hw, hh), 0.018);
    let teeth = abs(fract(q.x / 0.012) - 0.5) * 0.006;
    if (q.y > hh - 0.025) { d = max(d, q.y - (hh - teeth)); }
    if (ty == 2 && q.y < -hh + 0.025) { d = max(d, -q.y - (hh - teeth)); }
    let nx = q.x / hw;
    shade = 0.82 + 0.18 * (1.0 - nx * nx);
  }
  let cov = fill(d, pw);
  if (cov <= 0.0) { return out; }
  var c = body * shade;
  if (ty != 1 && abs(q.y) > hh - 0.028 && (q.y > 0.0 || ty == 2)) { c = mix(c, acc, 0.5) * 0.88; }
  let band = sdBox(q - vec2f(0.0, hh * 0.18), vec2f(hw * 0.92, hh * 0.2));
  c = mix(c, acc * shade, fill(band, pw) * 0.92);
  let lum = vec3f(0.3, 0.59, 0.11);
  let nameCol = select(vec3f(1.0, 0.96, 0.88), vec3f(0.16, 0.10, 0.07), dot(acc, lum) > 0.55);
  let subCol = select(vec3f(1.0, 0.96, 0.88), vec3f(0.16, 0.10, 0.07), dot(body, lum) > 0.55);
  c = mix(c, nameCol, text(i32(p.pl[i].x), q, vec2f(0.0, hh * 0.2), hh * 0.2, hw * 1.7, pw));
  c = mix(c, subCol, text(i32(p.pl[i].y), q, vec2f(0.0, -hh * 0.12), hh * 0.075, hw * 1.6, pw) * 0.95);
  let winC = vec2f(0.0, -hh * 0.52);
  let winH = vec2f(hw * 0.8, hh * 0.32);
  let winD = sdRound(q - winC, winH, 0.012);
  if (winD < pw * 2.0) {
    let r = p.rects[i32(p.pl[i].z)];
    let ph = vec2f((q.x - winC.x) / (2.0 * winH.x) + 0.5, 0.5 - (q.y - winC.y) / (2.0 * winH.x));
    let pix = textureSampleGrad(atlas, smp, r.xy + clamp(ph, vec2f(0.0), vec2f(1.0)) * r.zw, vec2f(pw / (2.0 * winH.x) * r.z, 0.0), vec2f(0.0, pw / (2.0 * winH.x) * r.w)).rgb;
    c = mix(c, pix, fill(winD, pw));
  }
  // film: crinkles near the seals and a pillowed body; card on the box
  let k = select(vec2f(14.0, 8.0), vec2f(6.0, 6.0), ty == 1);
  let e = 0.002;
  let hgt = fbm(q * k + f32(i) * 13.0);
  let hx = fbm((q + vec2f(e, 0.0)) * k + f32(i) * 13.0) - hgt;
  let hy = fbm((q + vec2f(0.0, e)) * k + f32(i) * 13.0) - hgt;
  let amp = select(0.03, 0.006, ty == 1);
  let sealNear = smoothstep(hh * 0.62, hh * 0.95, abs(q.y)) * f32(ty != 1);
  let crink = (noise(vec2f(q.x * 260.0, q.y * 30.0)) - 0.5) * sealNear * 0.9;
  let nrm = normalize(vec3f(-hx / e * amp + crink - select(0.0, (q.x / hw) * 0.6, ty != 1), -hy / e * amp, -1.0));
  let diffuse = max(dot(nrm, L), 0.0);
  let V = vec3f(0.0, 0.0, -1.0);
  let H = normalize(L + V);
  let spec = pow(max(dot(nrm, H), 0.0), select(60.0, 14.0, ty == 1)) * select(0.9, 0.08, ty == 1);
  let ambient = vec3f(0.2, 0.16, 0.13);
  c = c * (ambient + SUN * 2.3 * diffuse * sun) + SUN * spec * sun;
  // the bottom of the pack sits in the table's shadow
  c *= 0.55 + 0.45 * smoothstep(-hh, -hh * 0.55, q.y);
  out.c = c; out.a = cov; return out;
}

// how much the packs block the sun at a table or wall point
fn packShadow(P: vec3f, L: vec3f) -> f32 {
  var s = 1.0;
  for (var i = 0; i < 6; i++) {
    let st = p.packs[i];
    if (st.w <= 0.0) { continue; }
    let zp = p.pl[i].w;
    if (P.z <= zp + 0.001) { continue; }
    let k = (zp - P.z) / L.z;
    let S = P + L * k;
    let hw = p.pc1[i].w; let hh = p.pc2[i].w;
    let q = rot2(S.xy - vec2f(st.x, st.y + hh), st.z);
    // the further the shadow falls, the softer it is
    let soft = 0.01 + 0.05 * k;
    let d = sdRound(q, vec2f(hw, hh), 0.02);
    s *= 1.0 - 0.92 * smoothstep(soft, -soft, d) * st.w;
  }
  return s;
}

fn woodTop(P: vec3f) -> vec3f {
  // planks running left to right, with seams every 0.22 in depth
  let plank = floor(P.z / 0.22);
  let tone = 0.85 + 0.3 * hash21(vec2f(plank, 2.0));
  let g = fbm(vec2f(P.x * 0.9 + plank * 7.0, P.z * 26.0)) * 0.65 + noise(vec2f(P.x * 6.0, P.z * 120.0)) * 0.2;
  let c = vec3f(0.33, 0.19, 0.1) * tone * (0.62 + 0.55 * g);
  let seam = smoothstep(0.004, 0.0, abs(fract(P.z / 0.22) - 0.5) - 0.497);
  return c * (1.0 - 0.5 * seam);
}

fn plaster(P: vec3f) -> vec3f {
  let g = fbm(P.xy * 3.0) * 0.6 + fbm(P.xy * 22.0) * 0.25;
  return vec3f(0.36, 0.3, 0.25) * (0.75 + 0.35 * g);
}

// the foreground plant, in screen space (close enough to the lens to be a soft dark shape)
fn plant(s: vec2f, t: f32) -> vec4f {
  var a = 0.0;
  var rim = 0.0;
  let sw = sin(t * 0.8) * 0.01;
  for (var i = 0; i < 9; i++) {
    let fi = f32(i);
    let base = vec2f(-0.98 + 0.05 * sin(fi * 2.3), -0.5 + fi * 0.085);
    let ang = -0.9 + 0.35 * sin(fi * 1.7) + sw * (1.0 + fi * 0.2);
    let len = 0.17 + 0.05 * hash21(vec2f(fi, 3.0));
    let c = base + vec2f(cos(ang), sin(ang)) * len * 0.6;
    let q = rot2(s - c, ang);
    let d = length(q / vec2f(len * 0.62, len * 0.24)) - 1.0;
    let leaf = smoothstep(0.12, -0.05, d);
    a = max(a, leaf);
    rim = max(rim, leaf * smoothstep(0.0, 0.08, q.y) * 0.6);
  }
  let pot = sdRound(s - vec2f(-0.98, -0.62), vec2f(0.12, 0.16), 0.03);
  let potA = smoothstep(0.03, -0.02, pot);
  let col = mix(vec3f(0.012, 0.016, 0.01), vec3f(0.22, 0.2, 0.08), rim * 0.6);
  let potC = vec3f(0.16, 0.08, 0.05);
  return vec4f(mix(col, potC, potA * (1.0 - a)), max(a, potA));
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let res = p.a.xy; let t = p.a.z;
  let aspect = res.x / res.y;
  let s = vec2f((uv.x - 0.5) * aspect, 0.5 - uv.y);
  let ro = vec3f(p.cam.x, p.cam.y, -p.cam.z);
  let pitch = p.cam.w;
  let fw = vec3f(0.0, -sin(pitch), cos(pitch));
  let up = vec3f(0.0, cos(pitch), sin(pitch));
  let rd = normalize(fw * F + vec3f(1.0, 0.0, 0.0) * s.x + up * s.y);
  let L = lightDir();
  let lightOn = p.ph.x;

  // ---------- table and wall ----------
  var tHit = 1e9;
  var col = vec3f(0.02, 0.016, 0.014);
  if (rd.y < 0.0) {
    let tt = -ro.y / rd.y;
    let P = ro + rd * tt;
    if (P.z < WALLZ) {
      tHit = tt;
      let alb = woodTop(P);
      let sun = sunAt(P, t) * packShadow(P, L) * lightOn;
      let V = -rd;
      let H = normalize(L + V);
      // varnished top: a broad sheen plus the dappled sun
      let spec = pow(max(H.y, 0.0), 90.0) * 0.8 + pow(max(H.y, 0.0), 12.0) * 0.06;
      col = alb * (vec3f(0.1, 0.075, 0.06) + SUN * 3.2 * sun * L.y) + SUN * spec * sun * 2.0;
      col *= 0.7 + 0.3 * smoothstep(WALLZ, 0.0, P.z);
      // contact shadows right under each pack
      for (var i = 0; i < 6; i++) {
        let st = p.packs[i];
        if (st.w <= 0.0) { continue; }
        let dz = (P.z - p.pl[i].w) / 0.05;
        let dx = (P.x - st.x) / (p.pc1[i].w * 1.15);
        let ao = exp(-(dx * dx * dx * dx + dz * dz)) * smoothstep(0.12, 0.0, st.y);
        col *= 1.0 - 0.75 * ao * st.w;
      }
    }
  }
  if (rd.z > 0.0) {
    let tw = (WALLZ - ro.z) / rd.z;
    let P = ro + rd * tw;
    if (tw < tHit && P.y >= 0.0) {
      tHit = tw;
      let sun = sunAt(P, t) * packShadow(P, L) * lightOn;
      col = plaster(P) * (vec3f(0.07, 0.055, 0.045) + SUN * 2.0 * sun * (-L.z));
      col *= 0.55 + 0.45 * smoothstep(0.0, 0.35, P.y);
    }
  }
  var coc = clamp(abs(tHit - p.ph.y) * 0.18, 0.0, 0.5);

  // ---------- packs ----------
  for (var i = 0; i < 6; i++) {
    let st = p.packs[i];
    if (st.w <= 0.0) { continue; }
    let zp = p.pl[i].w;
    let tp = (zp - ro.z) / rd.z;
    if (tp <= 0.0 || tp >= tHit) { continue; }
    let P = ro + rd * tp;
    let hh = p.pc2[i].w;
    let q = rot2(P.xy - vec2f(st.x, st.y + hh), st.z);
    if (abs(q.x) > p.pc1[i].w + 0.03 || abs(q.y) > hh + 0.03) { continue; }
    let pw = tp / (F * res.y);
    let sun = sunAt(P, t) * lightOn;
    let h = pack(i, q, pw, L, sun);
    col = mix(col, h.c, h.a * st.w);
    if (h.a > 0.5) { coc = clamp(abs(tp - p.ph.y) * 0.18, 0.0, 0.5); }
  }

  // ---------- light in the air: the shaft, and dust that only shows inside it ----------
  var air = 0.0;
  let far = min(tHit, 6.0);
  for (var k = 0; k < 14; k++) {
    let fk = (f32(k) + hash21(uv * res + f32(k))) / 14.0;
    let S = ro + rd * fk * far;
    air += sunAt(S, t) * packShadow(S, L);
  }
  air = air / 14.0 * far;
  col += SUN * 0.055 * air * lightOn;
  for (var l = 0; l < 3; l++) {
    let fl = f32(l);
    let depth = 1.2 + fl * 0.9;
    let scale = 30.0 - fl * 8.0;
    let drift = vec2f(t * (0.012 + fl * 0.006), -t * (0.02 + fl * 0.01) + sin(t * 0.4 + fl) * 0.02);
    let g = s * scale + drift * scale;
    let cell = floor(g);
    let f = fract(g) - 0.5;
    let rnd = hash21(cell + fl * 17.0);
    let o = vec2f(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5;
    let r = length(f - o * 0.7);
    let mote = smoothstep(0.035 + fl * 0.02, 0.0, r) * step(0.955, rnd);
    let lit = sunAt(ro + rd * depth, t);
    col += SUN * mote * lit * 1.6 * lightOn * (0.6 + 0.4 * sin(t * 1.3 + rnd * 40.0));
  }

  // ---------- foreground plant, out of focus ----------
  let pl = plant(s, t);
  if (pl.a > 0.0) {
    col = mix(col, pl.rgb * (0.4 + 0.6 * lightOn), pl.a);
    coc = max(coc, pl.a);
  }

  return vec4f(col, coc);
}
`

const POST = COMMON + /* wgsl */ `
@group(0) @binding(1) var scene: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;

fn hash(q: vec2f) -> f32 { return fract(sin(dot(q, vec2f(12.9898, 78.233))) * 43758.5453); }
fn aces(x: vec3f) -> vec3f { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); }

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let res = p.a.xy;
  let px = 1.0 / res;
  let c0 = textureSampleLevel(scene, smp, uv, 0.0);
  // depth of field: golden-angle disc sized by this pixel's blur amount
  let rad = c0.a * c0.a * 0.022 * res.y;
  var acc = c0.rgb;
  var n = 1.0;
  if (rad > 0.6) {
    for (var i = 1; i < 24; i++) {
      let fi = f32(i);
      let r = sqrt(fi / 24.0) * rad;
      let a = fi * 2.39996;
      let s = textureSampleLevel(scene, smp, uv + vec2f(cos(a), sin(a)) * r * px, 0.0);
      let wgt = clamp(s.a * 1.5 + 0.2, 0.0, 1.0);
      acc += s.rgb * wgt;
      n += wgt;
    }
  }
  var col = acc / n;
  // soft bloom: wide taps of what is brighter than paper white
  var bloom = vec3f(0.0);
  let spin = hash(uv * res) * 6.2831;
  for (var i = 0; i < 40; i++) {
    let fi = f32(i) + 0.5;
    let r = (0.002 + (fi / 40.0) * (fi / 40.0) * 0.04) * res.y;
    let a = fi * 2.39996 + spin;
    let s = textureSampleLevel(scene, smp, uv + vec2f(cos(a), sin(a)) * r * px, 0.0).rgb;
    bloom += max(s - vec3f(0.85), vec3f(0.0)) * (1.0 - fi / 48.0);
  }
  col += bloom / 40.0 * 1.4;
  // warm grade in the site palette: lifted espresso shadows, brass-leaning highlights
  col = aces(col * 1.05);
  col = col * vec3f(1.04, 1.0, 0.9) + vec3f(0.03, 0.02, 0.012) * (1.0 - col);
  // gentle vignette and fine film grain (frame-seeded, so renders repeat exactly)
  let v = smoothstep(1.1, 0.25, length((uv - 0.5) * vec2f(1.0, 0.85)));
  col *= mix(0.62, 1.0, v);
  col += (hash(uv * res + vec2f(p.a.w * 1.31, p.a.w * 2.17)) - 0.5) * 0.028;
  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
`

/* ---------- render ---------- */
const gpu = await init()
const { base, rects } = await buildAtlas()
const LEVELS = 7
const atlasTex = texture(gpu, { kind: '2d', size: [AW, AH], format: 'rgba8unorm', usage: ['copy_dst', 'texture_binding'], mipLevelCount: LEVELS, label: 'atlas' })
for (let l = 0; l < LEVELS; l++) {
  const w = AW >> l, h = AH >> l
  const data = l === 0 ? base : await sharp(base, { raw: { width: AW, height: AH, channels: 4 } }).resize(w, h, { kernel: 'lanczos3' }).raw().toBuffer()
  gpu.gpu.queue.writeTexture({ texture: atlasTex.gpu, mipLevel: l }, data, { bytesPerRow: w * 4 }, [w, h])
}
const smpTrilinear = sampler(gpu, { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' })
const sceneT = target(gpu, { size: [W, H], format: 'rgba16float' })
const outT = target(gpu, { size: [W, H], format: 'rgba8unorm' })

const aspects = rects.map((r) => r[4])
while (aspects.length < 24) aspects.push(1)
const uniformsAt = (i) => {
  const t = i / FPS
  const s = state(t)
  return {
    a: [W, H, t, i],
    cam: s.cam,
    ph: [s.light, s.focus, 0, 0],
    ph2: [0, 0, 0, 0],
    ph3: [0, 0, 0, 0],
    packs: s.packs,
    pc0: PACKS.map((p) => [...p.body, p.type]),
    pc1: PACKS.map((p) => [...p.acc, p.hw]),
    pc2: PACKS.map((p) => [...p.ink, p.hh]),
    pl: PACKS.map((p) => [p.name, p.sub, TEXTS.length + p.photo, p.z]),
    rects: [...rects.map((r) => r.slice(0, 4)), ...Array.from({ length: 24 - rects.length }, () => [0, 0, 0, 0])],
    aspects: [0, 1, 2, 3, 4, 5].map((k) => aspects.slice(k * 4, k * 4 + 4)),
  }
}
const sceneFx = effect(gpu, prepareShader(SCENE), { label: 'scene', set: { p: uniformsAt(0), atlas: atlasTex, smp: smpTrilinear } })
const postFx = effect(gpu, prepareShader(POST), { label: 'post', set: { p: uniformsAt(0), scene: sceneT.color, smp: sampler(gpu, { magFilter: 'linear', minFilter: 'linear' }) } })
await sceneFx.compile(sceneT)
await postFx.compile(outT)

async function renderFrame(i) {
  const u = uniformsAt(i)
  sceneFx.set({ p: u })
  postFx.set({ p: u })
  frame(gpu, (f) => {
    f.pass(sceneT, sceneFx)
    f.pass(outT, postFx)
  })
  const px = await outT.color.read({ mipLevel: 0, region: 'all' })
  return Buffer.from(px.buffer, px.byteOffset, px.byteLength)
}

const t0 = Date.now()
if (PNG) {
  const dir = path.join(OUT, 'check')
  fs.mkdirSync(dir, { recursive: true })
  for (const f of PNG.split(',').map(Number)) {
    const buf = await renderFrame(f)
    await sharp(buf, { raw: { width: W, height: H, channels: 4 } }).png().toFile(path.join(dir, `f${String(f).padStart(3, '0')}.png`))
    console.log('frame', f)
  }
} else if (FRAMES_DIR) {
  // the site's scroll scrub: every frame, as WebP, at the given width
  const fw = Number(FRAMES_DIR)
  const dir = path.resolve('public/intro', String(fw))
  fs.mkdirSync(dir, { recursive: true })
  for (let i = 0; i < N; i++) {
    const buf = await renderFrame(i)
    await sharp(buf, { raw: { width: W, height: H, channels: 4 } }).resize(fw).webp({ quality: 72, effort: 4 }).toFile(path.join(dir, `${String(i).padStart(3, '0')}.webp`))
    if (i % 30 === 0) console.log(`frame ${i}/${N}`)
  }
} else {
  const ff = spawn('ffmpeg', ['-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', path.join(OUT, 'intro-4k.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] })
  let last
  for (let i = 0; i < N; i++) {
    last = await renderFrame(i)
    if (!ff.stdin.write(last)) await new Promise((r) => ff.stdin.once('drain', r))
    if (i % 30 === 0) console.log(`frame ${i}/${N}  ${((Date.now() - t0) / 1000).toFixed(0)} s`)
  }
  ff.stdin.end()
  await new Promise((r) => ff.on('close', r))
  await sharp(last, { raw: { width: W, height: H, channels: 4 } }).jpeg({ quality: 90, mozjpeg: true }).toFile(path.join(OUT, 'intro-poster.jpg'))
}
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
gpu.dispose()
