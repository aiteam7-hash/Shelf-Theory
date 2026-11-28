/// <reference types="@webgpu/types" />
// The receipt's foil: a warm pearlescent sweep, fine diffraction grooves and the Shelf Theory mark engraved
// into the laminate, lit from wherever the pointer (or the phone's tilt) puts the light. Restyled from vgpu's
// verified 'holographic-card' example for an ivory paper ticket: no graphite card, no rainbow.
// Loaded on demand by HoloCard, so a browser without WebGPU never downloads it.
import { effect, frameLoop, init, surface, type FrameLoopHandle } from 'vgpu'
// shortcut: the shader is prepared at runtime (same as develop.ts), since vite.config.ts has no wgslVitePlugin.
import { prepareShader } from '@vgpu/wgsl/prepare'

const WGSL = /* wgsl */ `
struct Params { view: vec2f, light: vec2f, hover: f32, pad: f32 }
@group(0) @binding(0) var<uniform> params: Params;

fn stroke(d: f32, w: f32, aa: f32) -> f32 { return 1.0 - smoothstep(w, w + aa, abs(d)); }

fn roundedBox(p: vec2f, half: vec2f, r: f32) -> f32 {
  let q = abs(p) - half + r;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Champagne, brass and a breath of tomato: the site's warm palette instead of a full spectrum.
fn pearl(phase: f32) -> vec3f {
  return vec3f(0.80, 0.66, 0.50) + vec3f(0.15, 0.14, 0.16) * cos(6.2831853 * (phase + vec3f(0.0, 0.10, 0.27)));
}

fn wavelengthColor(w: f32) -> vec3f {
  let r = (vec3f(w) - vec3f(0.610, 0.545, 0.460)) / vec3f(0.045, 0.038, 0.032);
  return exp(-0.5 * r * r) * smoothstep(0.380, 0.410, w) * (1.0 - smoothstep(0.700, 0.780, w));
}

// Reflection grating (GPU Gems ch. 8, Stam), as in the example; desaturated and warmed afterwards.
fn diffraction(across: vec2f, lv: vec2f, spacing: f32) -> vec3f {
  let path = spacing * abs(dot(lv, across));
  let along = dot(lv, vec2f(-across.y, across.x));
  var c = vec3f(0.0);
  for (var m = 1; m <= 3; m++) { let fm = f32(m); c += wavelengthColor(path / fm) / (fm * fm); }
  return c * exp(-along * along / 0.36);
}

fn grain(p: vec2f) -> f32 {
  let u = vec2u(abs(p) * 2400.0);
  var n = (u.x * 1597334677u) ^ (u.y * 3812015801u);
  n = (n ^ (n >> 16u)) * 2246822519u;
  return f32(n & 1023u) / 1023.0 - 0.5;
}

fn contourPhase(p: vec2f) -> f32 {
  let warp = vec2f(sin(p.y * 7.0 + sin(p.x * 4.0)) * 0.085, sin(p.x * 6.0 - p.y * 3.0) * 0.07);
  let q = p + warp - vec2f(0.2, 0.9);
  let r = length(q * vec2f(1.0, 0.76));
  return r * 120.0 + sin(atan2(q.y, q.x) * 3.0 + r * 8.0) * 1.7;
}

// The mark from favicon.svg: three shelves on a 24-unit grid.
fn markDistance(q: vec2f) -> f32 {
  let a = roundedBox(q - vec2f(12.0, 5.25), vec2f(10.0, 2.75), 2.75);
  let b = roundedBox(q - vec2f(9.0, 12.0), vec2f(7.0, 2.75), 2.75);
  let c = roundedBox(q - vec2f(6.0, 18.75), vec2f(4.0, 2.75), 2.75);
  return min(a, min(b, c));
}

fn over(acc: vec4f, c: vec3f, a: f32) -> vec4f {
  let k = clamp(a, 0.0, 1.0);
  return vec4f(acc.rgb * (1.0 - k) + c * k, acc.a * (1.0 - k) + k);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let view = max(params.view, vec2f(1.0));
  let aspect = view.x / view.y;
  // card plane in card heights, y down
  let p = uv * vec2f(aspect, 1.0);
  let lp = params.light * vec2f(aspect, 1.0);
  let hover = clamp(params.hover, 0.0, 1.0);
  let aa = max(length(fwidth(p)), 0.0004);

  // light and eye above the card, as a vector sum for the grating
  let hit = vec3f(p, 0.0);
  let lv3 = normalize(vec3f(lp, 0.9) - hit) + normalize(vec3f(aspect * 0.5, 0.5, 3.0) - hit);
  let lv = lv3.xy;

  let d = p - lp;
  let sweep = d.x * 0.72 + d.y * 0.52 + sin(p.y * 4.0 + p.x * 3.0) * 0.05;
  // squares written out: WGSL pow() is undefined for a negative base
  let bs = sweep / 0.34;
  let band = exp(-bs * bs);
  let gs = sweep / 0.07;
  let glint = exp(-gs * gs);
  let spot = exp(-dot(d * vec2f(0.9, 1.2), d * vec2f(0.9, 1.2)) * 2.2);
  let light = band * spot * hover;
  let reveal = hover * (0.02 + 0.22 * spot + light * 1.1);
  let noise = grain(p + vec2f(2.0));

  let contour = contourPhase(p);
  let g = vec2f(dpdx(contour), dpdy(contour));
  let across = g / max(length(g), 1e-8);
  let spectral = diffraction(across, lv, 1.65);
  let warm = mix(vec3f(dot(spectral, vec3f(0.33))), spectral, 0.35) * vec3f(1.0, 0.9, 0.72);
  let tone = pearl(dot(lv, vec2f(0.48, -0.32)) + p.y * 0.32 + contour * 0.003);

  var acc = vec4f(0.0);
  // pearlescent wash and laminate grain
  acc = over(acc, tone, light * 0.34 + max(noise, 0.0) * light * 0.12);
  // fine diffraction grooves
  let lines = stroke(sin(contour), 0.07, min(fwidth(contour), 1.0));
  acc = over(acc, tone * 0.82 + warm * 0.25, lines * reveal * 0.24);

  // the mark, engraved on the right of the ticket
  let ms = 0.4;
  let q = (p - vec2f(aspect - 0.3, 0.68)) / ms * 24.0 + vec2f(12.0);
  let md = markDistance(q);
  let qaa = aa / ms * 24.0;
  let inside = 1.0 - smoothstep(-qaa, qaa, md);
  let engrave = stroke(sin(md * 2.4), 0.18, min(fwidth(md * 2.4), 1.0)) * inside;
  let outline = stroke(md, 0.12, qaa);
  acc = over(acc, vec3f(0.56, 0.40, 0.22), (engrave * 0.8 + outline) * reveal * 0.42);

  // a narrow champagne flash travelling inside the wash, with a few sparks
  let spark = pow(max(noise + 0.5, 0.0), 24.0);
  acc = over(acc, vec3f(0.91, 0.76, 0.52), glint * spot * hover * (0.16 + spark * 0.3));
  return acc;
}
`

/** Exponential approach towards a target, frame-rate independent; dt in seconds. */
export function follow(current: number, target: number, dt: number, rate = 9): number {
  return current + (target - current) * (1 - Math.exp(-rate * Math.min(Math.max(dt, 0), 0.1)))
}

export interface Holo {
  /** Where the light sits on the card (0 to 1, top-left origin) and how strongly the foil shows. */
  set(x: number, y: number, hover: number): void
  /** Draw while the card is on screen, stop drawing while it is not. */
  setActive(on: boolean): void
  dispose(): void
}

/** Resolves to null when WebGPU cannot run here; the caller keeps the CSS foil. */
export async function startHolo(canvas: HTMLCanvasElement, onFirstFrame: () => void, cancelled: () => boolean): Promise<Holo | null> {
  let gpu: Awaited<ReturnType<typeof init>> | null = null
  try {
    gpu = await init({ powerPreference: 'low-power' })
    if (cancelled()) return gpu.dispose(), null
    const target = surface(gpu, canvas, { dpr: [1, 2], alphaMode: 'premultiplied', clearColor: [0, 0, 0, 0] })
    const view = (): [number, number] => [canvas.clientWidth || 1, canvas.clientHeight || 1]
    const fx = effect(gpu, prepareShader(WGSL), { label: 'holo-foil', set: { params: { view: view(), light: [0.7, 0.2], hover: 0, pad: 0 } } })
    await fx.compile(target)
    if (cancelled()) return gpu.dispose(), null

    const g = gpu
    const want = { x: 0.7, y: 0.2, h: 0 }
    const cur = { ...want }
    let loop: FrameLoopHandle | null = null
    let active = false
    let dirty = true
    let first = true
    let last = 0
    // render on demand: the loop runs while the light eases, then stops until the next change
    const tick = () =>
      frameLoop(g, (f) => {
        const now = performance.now()
        const dt = last ? (now - last) / 1000 : 1 / 60
        last = now
        cur.x = follow(cur.x, want.x, dt)
        cur.y = follow(cur.y, want.y, dt)
        cur.h = follow(cur.h, want.h, dt, 6)
        const settled = Math.abs(cur.x - want.x) + Math.abs(cur.y - want.y) + Math.abs(cur.h - want.h) < 1e-3
        if (settled) Object.assign(cur, want)
        fx.set({ params: { view: view(), light: [cur.x, cur.y], hover: cur.h, pad: 0 } })
        f.pass(target, fx)
        if (first) {
          first = false
          requestAnimationFrame(onFirstFrame)
        }
        dirty = false
        if (settled) {
          loop?.stop()
          loop = null
          last = 0
        }
      })
    const kick = () => {
      dirty = true
      if (active && !loop) loop = tick()
    }
    // the surface only resizes inside a frame, so a resize must ask for one
    const ro = new ResizeObserver(kick)
    ro.observe(canvas)
    return {
      set(x, y, h) {
        want.x = x
        want.y = y
        want.h = h
        kick()
      },
      setActive(on) {
        active = on
        if (on && dirty && !loop) loop = tick()
        if (!on && loop) {
          loop.stop()
          loop = null
          last = 0
          dirty = true
        }
      },
      dispose() {
        ro.disconnect()
        loop?.stop()
        loop = null
        g.dispose()
      },
    }
  } catch {
    gpu?.dispose()
    return null
  }
}
