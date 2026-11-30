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
// shelf boards (top surface y), pack rest positions
const SHELF_Y = [-0.95, -0.15, 0.65]
const PACKS = [
  // x, shelf, half w, half h, type (0 pouch, 1 box, 2 packet), body, accent, ink, label ids
  { x: 0.0, s: 1, hw: 0.17, hh: 0.25, type: 2, body: [0.184, 0.49, 0.227], acc: [0.95, 0.76, 0.19], ink: [0.98, 0.96, 0.88], name: 3, sub: 4, order: 1 },
  { x: -0.62, s: 1, hw: 0.18, hh: 0.24, type: 0, body: [0.227, 0.137, 0.094], acc: [0.79, 0.59, 0.31], ink: [0.96, 0.9, 0.8], name: 5, sub: 6, order: 0 },
  { x: 0.62, s: 1, hw: 0.18, hh: 0.24, type: 0, body: [0.66, 0.133, 0.2], acc: [0.95, 0.82, 0.75], ink: [1.0, 0.95, 0.9], name: 7, sub: 8, order: 2 },
  { x: -0.62, s: 0, hw: 0.2, hh: 0.21, type: 1, body: [0.95, 0.71, 0.13], acc: [0.72, 0.22, 0.12], ink: [0.25, 0.12, 0.05], name: 9, sub: 10, order: 3 },
  { x: 0.0, s: 0, hw: 0.17, hh: 0.25, type: 2, body: [0.96, 0.94, 0.9], acc: [0.88, 0.4, 0.17], ink: [0.42, 0.13, 0.06], name: 11, sub: 12, order: 4 },
  { x: 0.62, s: 0, hw: 0.18, hh: 0.24, type: 0, body: [0.12, 0.435, 0.42], acc: [0.91, 0.77, 0.41], ink: [0.97, 0.95, 0.88], name: 13, sub: 14, order: 5 },
]
const PACK0_Y = SHELF_Y[1] + PACKS[0].hh
const KT = [0, 3.0, 6.0, 7.3, 8.0, 10.7, 12.0]
const camZ = monotone(KT, [0.95, 1.1, 1.28, 4.4, 5.0, 0.6, 0.585].map(Math.log))
const camX = monotone(KT, [0, 0, 0, 0.03, 0.04, 0, 0])
const camY = monotone(KT, [0.12, 0.06, 0.02, PACK0_Y + 0.04, PACK0_Y + 0.03, 0.33, 0.34])

function state(t) {
  const packs = PACKS.map((p) => {
    const start = 3.2 + p.order * 0.42
    const u = clamp((t - start) / 0.95)
    const v = easeOut(clamp(u / 0.75))
    const b = clamp((u - 0.75) / 0.25)
    const side = p.x <= 0 ? -1 : 1
    const rx = p.x, ry = SHELF_Y[p.s] + p.hh
    const sx = rx + side * 1.4, sy = ry + 2.6
    const x = sx + (rx - sx) * v
    // one soft bounce as it lands, exactly at rest when u = 1
    const y = sy + (ry - sy) * v + 0.035 * Math.sin(b * Math.PI) * (1 - b)
    const rot = side * 0.45 * (1 - v) * (1 - v) + side * 0.03 * Math.sin(b * Math.PI) * (1 - b)
    return [x, y, rot, clamp(u / 0.12)]
  })
  return {
    cam: [camX(t), camY(t), Math.exp(camZ(t))],
    draw: smooth(0.25, 2.3, t),
    shelves: [0, 1, 2].map((i) => easeOut(clamp((t - 1.45 - i * 0.22) / 0.75))),
    sign: smooth(2.55, 3.25, t),
    store: smooth(7.9, 10.2, t),
    sweep: clamp((t - 6.2) / 1.8),
    dof: smooth(5.9, 6.8, t) * (1 - smooth(8.1, 9.2, t)),
    glint: clamp((t - 3.25) / 0.8),
    packs,
  }
}

/* ---------- shaders ---------- */
const COMMON = /* wgsl */ `
struct P {
  a: vec4f,      // res.x, res.y, time, frame
  cam: vec4f,    // cx, cy, zoom, unused
  ph: vec4f,     // frame draw, shelf0, shelf1, shelf2
  ph2: vec4f,    // sign, store reveal, macro sweep, dof
  ph3: vec4f,    // sign glint, unused...
  packs: array<vec4f, 6>,   // x, y, rot, alpha
  pc0: array<vec4f, 6>,     // body rgb, type
  pc1: array<vec4f, 6>,     // accent rgb, half w
  pc2: array<vec4f, 6>,     // ink rgb, half h
  pl: array<vec4f, 6>,      // name id, sub id, rest x, shelf y
  rects: array<vec4f, 24>,  // atlas x, y, w, h (16 texts, then 6 photos)
  aspects: array<vec4f, 6>, // text aspect ratios, 4 per vec4
}
@group(0) @binding(0) var<uniform> p: P;
`

const SCENE = COMMON + /* wgsl */ `
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var smp: sampler;

const IVORY = vec3f(0.973, 0.961, 0.937);
const ESPRESSO = vec3f(0.122, 0.106, 0.094);
const OXBLOOD = vec3f(0.722, 0.22, 0.122);
const BRASS = vec3f(0.788, 0.592, 0.306);
const BRASS_HI = vec3f(0.953, 0.851, 0.643);
const PI = 3.14159265;

fn hash21(q: vec2f) -> f32 { let h = dot(q, vec2f(127.1, 311.7)); return fract(sin(h) * 43758.5453); }
fn noise(q: vec2f) -> f32 {
  let i = floor(q); let f = fract(q); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2f(1.0, 0.0)), u.x), mix(hash21(i + vec2f(0.0, 1.0)), hash21(i + vec2f(1.0, 1.0)), u.x), u.y);
}
fn fbm(q: vec2f) -> f32 { var s = 0.0; var a = 0.5; var x = q; for (var i = 0; i < 4; i++) { s += a * noise(x); x = x * 2.03 + 7.1; a *= 0.5; } return s; }
fn sdBox(q: vec2f, b: vec2f) -> f32 { let d = abs(q) - b; return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0); }
fn sdRound(q: vec2f, b: vec2f, r: f32) -> f32 { return sdBox(q, b - vec2f(r)) - r; }
fn sdSeg(q: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = q - a; let ba = b - a; let h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
fn aspectOf(i: i32) -> f32 { return p.aspects[i / 4][i % 4]; }

// coverage of a filled shape from its distance, antialiased over one pixel (pw = world size of a pixel)
fn fill(d: f32, pw: f32) -> f32 { return clamp(0.5 - d / pw, 0.0, 1.0); }

// text from the atlas: centre c, height h (world); mipmapped through explicit gradients, so it never shimmers
fn text(i: i32, w: vec2f, c: vec2f, hMax: f32, maxW: f32, pw: f32) -> f32 {
  let wd = min(hMax * aspectOf(i), maxW);
  let h = wd / aspectOf(i);
  let luv = vec2f((w.x - c.x) / wd + 0.5, 0.5 - (w.y - c.y) / h);
  if (luv.x < 0.0 || luv.x > 1.0 || luv.y < 0.0 || luv.y > 1.0) { return 0.0; }
  let r = p.rects[i];
  return textureSampleGrad(atlas, smp, r.xy + luv * r.zw, vec2f(pw / wd * r.z, 0.0), vec2f(0.0, pw / h * r.w)).a;
}

fn rot2(q: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * q.x + s * q.y, -s * q.x + c * q.y); }

// wood: warm grain along x with fine streaks
fn wood(w: vec2f, base: vec3f) -> vec3f {
  let g = fbm(vec2f(w.x * 3.0, w.y * 60.0)) * 0.6 + noise(vec2f(w.x * 40.0, w.y * 240.0)) * 0.15;
  return base * (0.75 + 0.5 * g);
}

struct Hit { c: vec3f, a: f32 }

// one product pack in its own frame; returns colour and coverage
fn pack(i: i32, w: vec2f, pw: f32) -> Hit {
  let st = p.packs[i];
  var out: Hit; out.c = vec3f(0.0); out.a = 0.0;
  if (st.w <= 0.0) { return out; }
  let hw = p.pc1[i].w; let hh = p.pc2[i].w;
  let q = rot2(w - st.xy, st.z);
  if (abs(q.x) > hw + 0.08 || abs(q.y) > hh + 0.08) { return out; }
  let ty = i32(p.pc0[i].w);
  let body = p.pc0[i].xyz; let acc = p.pc1[i].xyz; 
  var d: f32;
  var shade = 1.0;
  if (ty == 1) {
    // box: front face plus a darker side face on the right
    d = sdBox(q, vec2f(hw, hh));
    let side = sdBox(q - vec2f(hw + 0.025, 0.012), vec2f(0.025, hh - 0.012));
    if (side < 0.0 && d > 0.0) {
      out.c = body * 0.55; out.a = fill(side, pw) * st.w; return out;
    }
  } else {
    // pouch and packet: soft rounded body; crimped seal bands with teeth
    d = sdRound(q, vec2f(hw, hh), 0.035);
    let teeth = abs(fract(q.x / 0.022) - 0.5) * 0.010;
    if (q.y > hh - 0.045) { d = max(d, q.y - (hh - teeth)); }
    if (ty == 2 && q.y < -hh + 0.045) { d = max(d, -q.y - (hh - teeth)); }
    // pillow shading: darker toward the edges, so it reads as filled, without bending the outline
    let nx = q.x / hw;
    shade = 0.9 + 0.1 * (1.0 - nx * nx);
  }
  let cov = fill(d, pw) * st.w;
  if (cov <= 0.0) { return out; }
  var c = body * shade * (0.92 + 0.12 * (q.y / hh));
  // seal bands
  if (ty != 1 && abs(q.y) > hh - 0.05 && (q.y > 0.0 || ty == 2)) { c = mix(c, acc, 0.55) * 0.9; }
  // accent band behind the name, a little illustration, and the two text lines
  let band = sdBox(q - vec2f(0.0, hh * 0.18), vec2f(hw * 0.92, hh * 0.2));
  c = mix(c, acc * shade, fill(band, pw) * 0.92);
  let lum = vec3f(0.3, 0.59, 0.11);
  let dark = vec3f(0.16, 0.10, 0.07);
  let cream = vec3f(1.0, 0.96, 0.88);
  let nameCol = select(cream, dark, dot(acc, lum) > 0.55);
  let subCol = select(cream, dark, dot(body, lum) > 0.55);
  let nameA = text(i32(p.pl[i].x), q, vec2f(0.0, hh * 0.2), hh * 0.2, hw * 1.7, pw);
  c = mix(c, nameCol, nameA);
  let subA = text(i32(p.pl[i].y), q, vec2f(0.0, -hh * 0.12), hh * 0.075, hw * 1.6, pw);
  c = mix(c, subCol, subA * 0.95);
  // a window of real product photography, as real snack packs print it
  let winC = vec2f(0.0, -hh * 0.5);
  let winH = vec2f(hw * 0.8, hh * 0.33);
  let winD = sdRound(q - winC, winH, 0.025);
  if (winD < pw * 2.0) {
    let r = p.rects[i32(p.pl[i].z)];
    let ph = vec2f((q.x - winC.x) / (2.0 * winH.x) + 0.5, 0.5 - (q.y - winC.y) / (2.0 * winH.x));
    let pix = textureSampleGrad(atlas, smp, r.xy + clamp(ph, vec2f(0.0), vec2f(1.0)) * r.zw, vec2f(pw / (2.0 * winH.x) * r.z, 0.0), vec2f(0.0, pw / (2.0 * winH.x) * r.w)).rgb;
    c = mix(c, mix(acc, vec3f(1.0), 0.3), fill(winD - 0.006, pw));
    c = mix(c, pix * 1.05, fill(winD, pw));
  }
  // material: wrinkled film on pouches and packets, matte card on the box, lit from the upper left
  let k = select(vec2f(6.5, 3.8), vec2f(3.0, 3.0), ty == 1);
  let e = 0.004;
  let hgt = fbm(q * k + f32(i) * 13.0);
  let hx = fbm((q + vec2f(e, 0.0)) * k + f32(i) * 13.0) - hgt;
  let hy = fbm((q + vec2f(0.0, e)) * k + f32(i) * 13.0) - hgt;
  let amp = select(0.05, 0.012, ty == 1);
  // crinkles bunch up next to the heat seals
  let sealNear = smoothstep(hh * 0.62, hh * 0.95, abs(q.y)) * f32(ty != 1);
  let crink = (noise(vec2f(q.x * 140.0, q.y * 18.0)) - 0.5) * sealNear * 0.9;
  var nrm = normalize(vec3f(-hx / e * amp + crink - select(0.0, (q.x / hw) * 0.55, ty != 1), -hy / e * amp, 1.0));
  let L = normalize(vec3f(-0.45, 0.65, 0.75));
  let diff = 0.72 + 0.4 * max(dot(nrm, L), 0.0);
  let H = normalize(L + vec3f(0.0, 0.0, 1.0));
  let specPow = select(42.0, 12.0, ty == 1);
  let spec = pow(max(dot(nrm, H), 0.0), specPow) * select(0.34, 0.05, ty == 1);
  c = c * diff + vec3f(1.0, 0.95, 0.86) * spec;
  // soft ambient occlusion toward the bottom and the edges
  c *= 0.82 + 0.18 * smoothstep(-hh, -hh * 0.6, q.y);
  // foil sheen: a fixed diagonal highlight, plus the macro light sweep on the hero pack
  let diag = q.x * 0.6 + q.y;
  if (i == 0) {
    let sweepPos = mix(-hh * 1.6, hh * 1.6, p.ph2.z);
    c += vec3f(1.0, 0.9, 0.7) * 0.85 * smoothstep(0.09, 0.0, abs(diag - sweepPos)) * step(0.001, p.ph2.z) * step(p.ph2.z, 0.999);
  }
  out.c = c; out.a = cov; return out;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let res = p.a.xy; let t = p.a.z;
  let aspect = res.x / res.y;
  let viewH = 3.0 / p.cam.z;
  let pw = viewH / res.y;
  let w = p.cam.xy + vec2f((uv.x - 0.5) * aspect, 0.5 - uv.y) * viewH;
  let storeA = p.ph2.y;
  var coc = 0.0;          // how out of focus this pixel is (post pass blurs by it)
  let dof = p.ph2.w;

  // ---------- night: void, haze, the shop around the shelf ----------
  var col = ESPRESSO * 0.32 * (1.0 - 0.35 * length(uv - vec2f(0.5, 0.45)));
  // haze breathing in the void
  col += vec3f(0.30, 0.18, 0.10) * 0.10 * fbm(w * 0.9 + vec2f(t * 0.05, 0.0));

  // the shop: facade, opening, sign board, side shelves, bulbs, street
  let facadeD = sdBox(w - vec2f(0.0, 0.62), vec2f(2.45, 2.35));
  let openD = sdBox(w - vec2f(0.0, 0.12), vec2f(1.72, 1.62));
  if (storeA > 0.0) {
    var s = vec3f(0.0);
    // neighbouring buildings, darker, a lit window or two
    if (abs(w.x) > 2.45 && w.y > -1.72) {
      s = vec3f(0.07, 0.055, 0.045) * (0.8 + 0.3 * noise(w * 2.0));
      let win = sdBox(vec2f(abs(w.x) - 3.25, w.y - 1.25), vec2f(0.22, 0.3));
      let glow = vec3f(0.95, 0.62, 0.3) * 0.16 * (0.7 + 0.3 * fbm(w * 6.0));
      s = mix(s, glow, fill(win, pw) * step(0.0, w.x));
      s = mix(s, vec3f(0.03), fill(abs(win) - 0.012, pw) * step(0.0, w.x));
    }
    // plaster facade, lit from the shop
    if (facadeD < 0.0) { s = vec3f(0.36, 0.27, 0.21) * (0.55 + 0.45 * fbm(w * 1.6)) * (0.55 + 0.6 * smoothstep(2.8, 0.2, abs(w.x))); }
    // inside: warm back wall and the store's other shelves, dimmer than ours
    if (openD < 0.0) {
      s = vec3f(0.24, 0.16, 0.11) * (0.7 + 0.3 * fbm(w * 3.0));
      if (abs(w.x) > 1.22) {
        let row = fract((w.y + 1.6) / 0.62);
        let board = smoothstep(0.06, 0.04, abs(row - 0.08));
        let cell = floor(vec2f(w.x / 0.16, (w.y + 1.6) / 0.62));
        let boxCol = mix(vec3f(0.55, 0.28, 0.16), vec3f(0.85, 0.7, 0.35), hash21(cell)) * (0.35 + 0.25 * hash21(cell + 3.0));
        let isBox = step(0.12, row) * step(row, 0.62 + 0.3 * hash21(cell + 9.0)) * step(0.15, fract(w.x / 0.16));
        s = mix(s, boxCol, isBox * 0.9);
        s = mix(s, vec3f(0.30, 0.19, 0.12), board);
      }
    }
    // rolled-up shutter over the opening
    let shut = sdBox(w - vec2f(0.0, 1.86), vec2f(1.78, 0.12));
    s = mix(s, vec3f(0.30, 0.29, 0.27) * (0.7 + 0.3 * step(0.5, fract(w.y * 40.0))), fill(shut, pw));
    // sign board: oxblood with a brass rule, cream letters
    let boardD = sdRound(w - vec2f(0.0, 2.38), vec2f(2.05, 0.42), 0.03);
    s = mix(s, vec3f(0.98, 0.78, 0.4) * 0.9, fill(abs(boardD) - 0.018, pw));
    s = mix(s, OXBLOOD * 0.62 * (0.85 + 0.25 * fbm(w * 4.0)), fill(boardD + 0.03, pw));
    s = mix(s, IVORY * 1.15, text(1, w, vec2f(0.0, 2.46), 0.34, 3.6, pw));
    s = mix(s, BRASS_HI, text(2, w, vec2f(0.0, 2.13), 0.085, 2.6, pw));
    s = mix(s, BRASS_HI * 0.9, text(15, w, vec2f(1.72, 2.66), 0.05, 0.4, pw));
    // street: wet asphalt with long reflections of the bulbs and the sign
    if (w.y < -1.72) {
      let depth = clamp((-1.72 - w.y) / 1.6, 0.0, 1.0);
      s = vec3f(0.05, 0.042, 0.038) * (0.8 + 0.4 * fbm(vec2f(w.x * 3.0, w.y * 9.0)));
      let ripple = 0.035 * (noise(vec2f(w.x * 14.0, w.y * 3.0 + t * 0.6)) - 0.5);
      for (var b = 0; b < 3; b++) {
        let bx = (f32(b) - 1.0) * 1.15;
        s += vec3f(1.0, 0.72, 0.38) * 0.55 * exp(-abs(w.x + ripple - bx) * 9.0) * (1.0 - depth * 0.6);
      }
      s += OXBLOOD * 0.45 * exp(-abs(w.x + ripple) * 1.2) * smoothstep(1.0, 0.0, depth) * 0.6;
      // puddle edges
      s *= 0.85 + 0.3 * smoothstep(0.45, 0.55, fbm(w * 1.3));
    }
    if (w.y < -1.62 && w.y > -1.72) { s = vec3f(0.22, 0.18, 0.15); }  // step
    // bulbs hanging inside the opening, with wires
    for (var b = 0; b < 3; b++) {
      let bp = vec2f((f32(b) - 1.0) * 1.15, 1.45);
      s = mix(s, vec3f(0.08), fill(sdSeg(w, bp, bp + vec2f(0.0, 0.3)) - 0.006, pw));
      let r = length(w - bp);
      s += vec3f(1.0, 0.78, 0.45) * (6.0 * smoothstep(0.045, 0.02, r) + 0.6 * exp(-r * 6.0));
    }
    // haze under the bulbs and over the wet street
    s += vec3f(0.45, 0.28, 0.15) * 0.10 * smoothstep(-2.6, -1.5, w.y) * smoothstep(1.0, -1.7, w.y) * (0.7 + 0.6 * fbm(w * 0.8 + t * 0.1));
    col = mix(col, s, storeA);
    // the shop is behind our shelf: it goes soft while the camera is in close
    coc = max(coc, dof * 0.85);
  }

  // ---------- floating brass light lines (the void before the shelf exists) ----------
  let lines = (1.0 - storeA);
  for (var k = 0; k < 4; k++) {
    let fk = f32(k);
    let a = vec2f(-4.0, -1.6 + fk * 1.1 + sin(t * 0.3 + fk) * 0.2);
    let b = vec2f(4.0, -0.6 + fk * 0.9 + cos(t * 0.25 + fk) * 0.2);
    let dl = sdSeg(w, a, b);
    col += BRASS_HI * 0.35 * exp(-dl / (pw * 1.8)) * lines * (0.4 + 0.6 * smoothstep(0.0, 1.0, p.ph.x));
  }

  // ---------- volumetric beams from above the shelf ----------
  let src = vec2f(-0.35, 2.1);
  let dir = normalize(w - src);
  let cone = smoothstep(0.86, 0.99, dot(dir, normalize(vec2f(0.22, -1.0))));
  let beam = cone * (0.55 + 0.45 * fbm(vec2f(atan2(dir.x, -dir.y) * 18.0, t * 0.15))) * smoothstep(5.0, 0.5, length(w - src));
  col += vec3f(1.0, 0.8, 0.5) * 0.16 * beam;

  // ---------- the shelf unit ----------
  let frameOuter = vec2f(1.1, 1.22);
  let fc = vec2f(0.0, 0.0);
  let inside = sdBox(w - fc, frameOuter);
  // back panel, appears with the frame
  if (inside < 0.02) { coc = 0.0; }
  if (inside < 0.0) {
    let panel = wood(w * vec2f(0.4, 1.0), vec3f(0.17, 0.12, 0.09)) * (0.55 + 0.5 * smoothstep(-1.2, 1.2, w.y));
    col = mix(col, panel + vec3f(1.0, 0.8, 0.5) * 0.12 * beam, smoothstep(0.55, 1.0, p.ph.x));
  }
  // brass outline drawn as light: the path runs up the left post, across the top, down the right, along the base
  let per = 2.0 * (frameOuter.x * 2.0 + frameOuter.y * 2.0);
  let q = w - fc;
  var along = 0.0;
  if (abs(q.x + frameOuter.x) < 0.03 && abs(q.y) <= frameOuter.y) { along = (q.y + frameOuter.y); }
  else if (abs(q.y - frameOuter.y) < 0.03) { along = 2.0 * frameOuter.y + (q.x + frameOuter.x); }
  else if (abs(q.x - frameOuter.x) < 0.03) { along = 2.0 * frameOuter.y + 2.0 * frameOuter.x + (frameOuter.y - q.y); }
  else { along = 4.0 * frameOuter.y + 2.0 * frameOuter.x + (frameOuter.x - q.x); }
  let drawn = step(along / per, p.ph.x);
  let edge = abs(inside);
  let lineCore = fill(edge - 0.008, pw);
  let tip = exp(-abs(along / per - p.ph.x) * 60.0) * step(p.ph.x, 0.999);
  col = mix(col, BRASS * 1.1, lineCore * drawn);
  col += BRASS_HI * (0.5 * exp(-edge / 0.02) * drawn + 3.0 * tip * exp(-edge / 0.03));

  // three wooden boards slide in from alternate sides and lock
  for (var s = 0; s < 3; s++) {
    let k = p.ph[s + 1];
    let fromSide = select(-1.0, 1.0, s % 2 == 0);
    let off = (1.0 - k) * 3.2 * fromSide;
    let by = select(select(${SHELF_Y[0]}, ${SHELF_Y[1]}, s == 1), ${SHELF_Y[2]}, s == 2);
    let bq = w - vec2f(off, by - 0.035);
    let bd = sdBox(bq, vec2f(1.06, 0.035));
    if (k > 0.0) {
      let woodC = wood(w - vec2f(off, 0.0), vec3f(0.36, 0.22, 0.12));
      var bc = woodC * (0.7 + 0.45 * smoothstep(-0.035, 0.035, bq.y));
      // varnish: a broad soft highlight along the board and a bright chamfer on the front edge
      bc += vec3f(1.0, 0.85, 0.6) * 0.10 * smoothstep(0.6, 0.0, abs(w.x - off + 0.3));
      bc += vec3f(1.0, 0.86, 0.62) * 0.55 * smoothstep(0.005, 0.0, abs(bq.y - 0.032));
      bc *= 0.94 + 0.06 * step(0.985, noise(vec2f((w.x - off) * 90.0, w.y * 4.0)));  // fine scratches
      col = mix(col, bc, fill(bd, pw));
      col = mix(col, vec3f(0.0), 0.35 * fill(sdBox(bq + vec2f(0.0, 0.055), vec2f(1.0, 0.02)), pw * 6.0)); // shadow under
    }
  }

  // brass sign standing on the top board
  let sa = p.ph2.x;
  if (sa > 0.0) {
    let sc = vec2f(0.0, ${SHELF_Y[2]} + 0.17 - (1.0 - sa) * 0.12);
    let sd = sdRound(w - sc, vec2f(0.52, 0.15), 0.02);
    let brushed = 0.85 + 0.15 * noise(vec2f(w.x * 300.0, w.y * 6.0));
    var plate = mix(BRASS * 0.9, BRASS_HI, smoothstep(sc.y - 0.15, sc.y + 0.15, w.y)) * brushed;
    // glint runs across once the sign is up
    plate += vec3f(1.0, 0.95, 0.8) * 0.9 * smoothstep(0.05, 0.0, abs((w.x - sc.x) * 0.5 + (w.y - sc.y) - mix(-0.6, 0.6, p.ph3.x))) * step(0.001, p.ph3.x) * step(p.ph3.x, 0.999);
    let letters = text(0, w, sc + vec2f(0.0, 0.004), 0.15, 0.86, pw);
    plate = mix(plate, ESPRESSO * 0.9, letters);
    col = mix(col, vec3f(0.0), 0.4 * sa * fill(sd - 0.02, pw * 8.0));
    col = mix(col, plate, fill(sd, pw) * sa);
  }

  // packs cast a soft shadow on the panel behind them
  for (var i = 0; i < 6; i++) {
    let st = p.packs[i];
    if (st.w > 0.0) {
      let sq = rot2(w - st.xy - vec2f(0.045, -0.03), st.z);
      let sdS = sdRound(sq, vec2f(p.pc1[i].w, p.pc2[i].w), 0.04);
      col *= 1.0 - 0.38 * smoothstep(0.07, -0.03, sdS) * st.w;
    }
  }
  // and a contact shadow on their board
  for (var i = 0; i < 6; i++) {
    let st = p.packs[i];
    if (st.w > 0.0) {
      let sy = p.pl[i].w;
      let near = smoothstep(0.6, 0.0, st.y - p.pc2[i].w - sy);
      let sh = length((w - vec2f(st.x, sy + 0.004)) / vec2f(p.pc1[i].w * 1.1, 0.025));
      col *= 1.0 - 0.45 * near * smoothstep(1.0, 0.2, sh) * st.w;
    }
  }
  for (var i = 0; i < 6; i++) {
    let h = pack(i, w, pw);
    col = mix(col, h.c, h.a);
  }

  // ---------- dust in the light, three depths ----------
  for (var l = 0; l < 3; l++) {
    let fl = f32(l);
    let scale = 7.0 + fl * 5.0;
    let drift = vec2f(t * (0.035 + fl * 0.02), sin(t * 0.2 + fl) * 0.05);
    let g = (w - p.cam.xy * (0.2 * fl)) * scale + drift * scale;
    let cell = floor(g);
    let f = fract(g) - 0.5;
    let rnd = hash21(cell + fl * 17.0);
    let o = vec2f(hash21(cell + 3.1), hash21(cell + 7.7)) - 0.5;
    let r = length(f - o * 0.7);
    let size = 0.025 + 0.03 * fl;
    let mote = smoothstep(size, 0.0, r) * step(0.82, rnd);
    col += vec3f(1.0, 0.86, 0.6) * mote * (0.25 + 1.2 * beam) * (0.6 + 0.4 * sin(t * 2.0 + rnd * 40.0));
    if (mote > 0.05 && l == 2) { coc = max(coc, 0.55); }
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
  let rad = c0.a * 0.0065 * res.y;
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
    cam: [...s.cam, 0],
    ph: [s.draw, ...s.shelves],
    ph2: [s.sign, s.store, s.sweep, s.dof],
    ph3: [s.glint, 0, 0, 0],
    packs: s.packs,
    pc0: PACKS.map((p) => [...p.body, p.type]),
    pc1: PACKS.map((p) => [...p.acc, p.hw]),
    pc2: PACKS.map((p) => [...p.ink, p.hh]),
    pl: PACKS.map((p, i) => [p.name, p.sub, TEXTS.length + i, SHELF_Y[p.s]]),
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
