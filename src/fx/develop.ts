/// <reference types="@webgpu/types" />
// The hero's one effect: the shelf photograph develops like the store's daily photo, out of focus and
// underexposed at first, sharpening and taking its colour along the shelf from left to right.
// Loaded on demand by HeroPhoto, so a browser without WebGPU never downloads it.
import { effect, frameLoop, init, sampler, surface, texture, type FrameLoopHandle } from 'vgpu'
// shortcut: the shader is prepared at runtime (prepareShader bundles the WGSL parser into this lazy chunk), since
// vite.config.ts has no wgslVitePlugin; move WGSL into develop.wgsl once the plugin is back.
import { prepareShader } from '@vgpu/wgsl/prepare'

const WGSL = /* wgsl */ `
struct Params { view: vec2f, img: vec2f, focus: vec2f, t: f32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var photo: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // object-fit: cover, at the same object-position as the <img> underneath
  let s = max(params.view.x / params.img.x, params.view.y / params.img.y);
  let drawn = params.img * s;
  let base = (uv * params.view - (params.view - drawn) * params.focus) / drawn;

  // the develop front runs along the shelf, left to right
  let k = clamp(params.t * 1.55 - uv.x * 0.55, 0.0, 1.0);
  let d = k * k * (3.0 - 2.0 * k);

  // focus pull: a 12-tap disc whose radius closes to nothing
  let rad = vec2f((1.0 - d) * 20.0) / drawn;
  var acc = vec3f(0.0);
  for (var i = 0; i < 12; i++) {
    let fi = f32(i);
    let a = fi * 2.39996;
    let r = sqrt((fi + 0.5) / 12.0);
    acc += textureSampleLevel(photo, samp, base + vec2f(cos(a), sin(a)) * r * rad, 0.0).rgb;
  }
  var c = acc / 12.0;

  // exposure and colour come up with the focus; at d = 1 this is the photograph exactly
  let grey = vec3f(dot(c, vec3f(0.299, 0.587, 0.114)));
  c = mix(grey, c, mix(0.18, 1.0, d));
  c = c * mix(0.58, 1.0, d);
  return vec4f(c, 1.0);
}
`

export interface Develop {
  /** Draw while the hero is on screen, stop drawing while it is not. */
  setActive(on: boolean): void
  dispose(): void
}

interface Opts {
  focus: [number, number]
  /** 0 to 1 along the entrance, null before it starts. */
  progress: () => number | null
  onFirstFrame: () => void
  onDone: () => void
}

/** Resolves to null when WebGPU cannot run here; the caller keeps the plain photograph. */
export async function startDevelop(canvas: HTMLCanvasElement, img: HTMLImageElement, opts: Opts, cancelled: () => boolean): Promise<Develop | null> {
  let gpu: Awaited<ReturnType<typeof init>> | null = null
  try {
    gpu = await init({ powerPreference: 'low-power' })
    if (cancelled()) return gpu.dispose(), null
    await img.decode()
    const bmp = await createImageBitmap(img)
    if (cancelled()) return bmp.close(), gpu.dispose(), null
    const size: [number, number] = [bmp.width, bmp.height]
    const tex = texture(gpu, { kind: '2d', size, format: 'rgba8unorm', usage: ['copy_dst', 'texture_binding', 'render_attachment'], label: 'hero-photo' })
    gpu.gpu.queue.copyExternalImageToTexture({ source: bmp }, { texture: tex.gpu }, size)
    bmp.close()
    const target = surface(gpu, canvas, { dpr: [1, 2], alphaMode: 'opaque' })
    const params = (t: number) => ({ view: [canvas.clientWidth || 1, canvas.clientHeight || 1], img: size, focus: opts.focus, t })
    const fx = effect(gpu, prepareShader(WGSL), { label: 'develop', set: { params: params(0), photo: tex, samp: sampler(gpu, { magFilter: 'linear', minFilter: 'linear' }) } })
    await fx.compile(target)
    if (cancelled()) return gpu.dispose(), null

    const g = gpu
    let loop: FrameLoopHandle | null = null
    let first = true
    let finished = false
    const tick = () =>
      frameLoop(g, (f) => {
        if (finished) {
          // the t = 1 frame is on screen: rest
          loop?.stop()
          loop = null
          // outside the frame callback: onDone disposes the device
          requestAnimationFrame(opts.onDone)
          return
        }
        const t = Math.min(1, Math.max(0, opts.progress() ?? 0))
        fx.set({ params: params(t) })
        f.pass(target, fx)
        if (first) {
          first = false
          requestAnimationFrame(opts.onFirstFrame)
        }
        if (t >= 1) finished = true
      })
    loop = tick()
    return {
      setActive(on) {
        if (on && !loop && !finished) loop = tick()
        if (!on && loop) {
          loop.stop()
          loop = null
        }
      },
      dispose() {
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
