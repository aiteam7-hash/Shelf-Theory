/// <reference types="@webgpu/types" />
// The hero's one effect: the shelf photograph develops like the store's daily photo, out of focus and
// underexposed at first, sharpening and taking its colour along the shelf from left to right. Once developed,
// and when the photo has a baked depth map (scripts/bake-depth.mjs), the canvas stays and the photograph gains a
// slight 2.5D parallax toward the pointer (or the phone's tilt), drawn only while it is moving.
// Loaded on demand by HeroPhoto, so a browser without WebGPU never downloads it.
import { effect, frameLoop, init, sampler, surface, texture, type FrameLoopHandle } from 'vgpu'
// shortcut: the shader is prepared at runtime (prepareShader bundles the WGSL parser into this lazy chunk), since
// vite.config.ts has no wgslVitePlugin; move WGSL into develop.wgsl once the plugin is back.
import { prepareShader } from '@vgpu/wgsl/prepare'
import { DRIFT_FOR_MS, DRIFT_IDLE_MS, MAX_SHIFT, OVERSCAN, driftAim, pointerTarget, springStep, tiltMoved, tiltTarget, type Spring } from './depth-math'

const WGSL = /* wgsl */ `
struct Params { view: vec2f, img: vec2f, focus: vec2f, shift: vec2f, t: f32, zoom: f32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var photo: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // object-fit: cover, at the same object-position as the <img> underneath (zoom > 1 only while the depth view is on)
  let s = max(params.view.x / params.img.x, params.view.y / params.img.y) * params.zoom;
  let drawn = params.img * s;
  let p = uv * params.view - (params.view - drawn) * params.focus;

  // parallax: near pixels (white in the depth map) shift by up to params.shift. The nearest depth along the shift
  // decides, so a foreground edge grows over the background behind it instead of tearing.
  var d = 0.0;
  for (var i = 0; i < 6; i++) {
    d = max(d, textureSampleLevel(depth, samp, (p + params.shift * (f32(i) / 5.0)) / drawn, 0.0).r);
  }
  let base = (p + params.shift * d) / drawn;

  // the develop front runs along the shelf, left to right
  let k = clamp(params.t * 1.55 - uv.x * 0.55, 0.0, 1.0);
  let dv = k * k * (3.0 - 2.0 * k);

  // focus pull: a 12-tap disc whose radius closes to nothing
  let rad = vec2f((1.0 - dv) * 20.0) / drawn;
  var c = vec3f(0.0);
  if (params.t >= 1.0) {
    // developed: one tap, not twelve on the same texel (the depth view keeps drawing this frame)
    c = textureSampleLevel(photo, samp, base, 0.0).rgb;
  } else {
    for (var i = 0; i < 12; i++) {
      let fi = f32(i);
      let a = fi * 2.39996;
      let r = sqrt((fi + 0.5) / 12.0);
      c += textureSampleLevel(photo, samp, base + vec2f(cos(a), sin(a)) * r * rad, 0.0).rgb;
    }
    c = c / 12.0;
  }

  // exposure and colour come up with the focus; at dv = 1 this is the photograph exactly
  let grey = vec3f(dot(c, vec3f(0.299, 0.587, 0.114)));
  c = mix(grey, c, mix(0.18, 1.0, dv));
  c = c * mix(0.58, 1.0, dv);
  return vec4f(c, 1.0);
}
`

/** How quickly the view follows the pointer (critically damped, rad/s): about 0.45 s to settle. */
const FOLLOW = 9
// the drift is already smooth; a softer spring keeps it from ever looking mechanical
const DRIFT_FOLLOW = 2.2

export interface Develop {
  /** Draw while the hero is on screen, stop drawing while it is not. */
  setActive(on: boolean): void
  dispose(): void
}

interface Opts {
  focus: [number, number]
  /** The photo's baked depth map; when it cannot load, the develop hands back to the plain photograph as before. */
  depthSrc: string
  /** 0 to 1 along the entrance, null before it starts. */
  progress: () => number | null
  onFirstFrame: () => void
  /** The develop is over and the canvas is no longer needed (no depth map). */
  onDone: () => void
}

async function loadBitmap(src: string): Promise<ImageBitmap> {
  const res = await fetch(src)
  if (!res.ok) throw new Error(`${src}: ${res.status}`)
  return createImageBitmap(await res.blob())
}

/** Resolves to null when WebGPU cannot run here; the caller keeps the plain photograph. */
export async function startDevelop(canvas: HTMLCanvasElement, img: HTMLImageElement, opts: Opts, cancelled: () => boolean): Promise<Develop | null> {
  let gpu: Awaited<ReturnType<typeof init>> | null = null
  const depthP = loadBitmap(opts.depthSrc).catch(() => null)
  try {
    gpu = await init({ powerPreference: 'low-power' })
    if (cancelled()) return gpu.dispose(), null
    await img.decode()
    const bmp = await createImageBitmap(img)
    const dbmp = await depthP
    if (cancelled()) return bmp.close(), dbmp?.close(), gpu.dispose(), null
    const q = gpu.gpu.queue
    const size: [number, number] = [bmp.width, bmp.height]
    const tex = texture(gpu, { kind: '2d', size, format: 'rgba8unorm', usage: ['copy_dst', 'texture_binding', 'render_attachment'], label: 'hero-photo' })
    q.copyExternalImageToTexture({ source: bmp }, { texture: tex.gpu }, size)
    bmp.close()
    const hasDepth = !!dbmp
    const dsize: [number, number] = dbmp ? [dbmp.width, dbmp.height] : [1, 1]
    const dtex = texture(gpu, { kind: '2d', size: dsize, format: 'rgba8unorm', usage: ['copy_dst', 'texture_binding', 'render_attachment'], label: 'hero-depth' })
    if (dbmp) {
      q.copyExternalImageToTexture({ source: dbmp }, { texture: dtex.gpu }, dsize)
      dbmp.close()
    } else q.writeTexture({ texture: dtex.gpu }, new Uint8Array([0, 0, 0, 255]), { bytesPerRow: 4 }, [1, 1])

    const target = surface(gpu, canvas, { dpr: [1, 1.5], alphaMode: 'opaque' })
    const sx: Spring = { x: 0, v: 0 }
    const sy: Spring = { x: 0, v: 0 }
    const params = (t: number) => {
      const w = canvas.clientWidth || 1
      // pointer right/down shifts near pixels by up to MAX_SHIFT of the width, the far wall stays put
      const amp = 2 * MAX_SHIFT * w
      return { view: [w, canvas.clientHeight || 1], img: size, focus: opts.focus, shift: [sx.x * amp, sy.x * amp], t, zoom: hasDepth ? OVERSCAN : 1 }
    }
    const fx = effect(gpu, prepareShader(WGSL), {
      label: 'develop',
      set: { params: params(0), photo: tex, depth: dtex, samp: sampler(gpu, { magFilter: 'linear', minFilter: 'linear' }) },
    })
    await fx.compile(target)
    if (cancelled()) return gpu.dispose(), null

    const g = gpu
    let loop: FrameLoopHandle | null = null
    let active = false
    let first = true
    let developed = false
    let rest = false
    let last = performance.now()
    const aim: [number, number] = [0, 0]
    // the last pointer or tilt input; until there is one (and a while after the last) the view drifts by itself
    let lastInput = -Infinity
    let idleTimer = 0
    // the drift is bounded: it looks around for DRIFT_FOR_MS after the develop or the last input, then settles and rests
    let driftUntil = Infinity
    let lastDraw = 0
    const tick = () => {
      rest = false
      last = performance.now()
      return frameLoop(g, (f) => {
        if (rest || (developed && !hasDepth)) {
          // the last frame is on screen: rest until the pointer moves
          loop?.stop()
          loop = null
          // outside the frame callback: onDone disposes the device
          if (!hasDepth) requestAnimationFrame(opts.onDone)
          return
        }
        const now = performance.now()
        const idle = now - lastInput > DRIFT_IDLE_MS
        const drift = developed && idle && now < driftUntil
        // a slow sine reads the same at 30 fps: half the full-screen passes while drifting
        if (drift && now - lastDraw < 33) return
        lastDraw = now
        const dt = Math.min(0.1, (now - last) / 1000)
        last = now
        let settled = true
        if (developed && idle) [aim[0], aim[1]] = drift ? driftAim(now / 1000) : [0, 0]
        if (developed) {
          const w = idle ? DRIFT_FOLLOW : FOLLOW
          const a = springStep(sx, aim[0], w, dt)
          const b = springStep(sy, aim[1], w, dt)
          settled = a && b
        }
        const t = developed ? 1 : Math.min(1, Math.max(0, opts.progress() ?? 0))
        fx.set({ params: params(t) })
        f.pass(target, fx)
        if (first) {
          first = false
          requestAnimationFrame(opts.onFirstFrame)
        }
        if (t >= 1) {
          if (developed && settled && !drift) rest = true
          if (!developed) driftUntil = now + DRIFT_FOR_MS
          developed = true
        }
      })
    }
    const wake = () => {
      if (active && !loop && hasDepth && developed) loop = tick()
    }
    // input resets the idle clock; once it runs out the loop wakes again to drift
    const touched = () => {
      lastInput = performance.now()
      driftUntil = lastInput + DRIFT_IDLE_MS + DRIFT_FOR_MS
      window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(wake, DRIFT_IDLE_MS + 50)
    }

    // the pointer leads on desktop; phones use tilt where the browser gives it without asking (not iOS)
    const box = canvas.parentElement ?? canvas
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      ;[aim[0], aim[1]] = pointerTarget(e.clientX, e.clientY, box.getBoundingClientRect())
      touched()
      wake()
    }
    const centre = () => {
      aim[0] = aim[1] = 0
      // pointer gone: go back to drifting straight away, for another bounded spell
      lastInput = -Infinity
      driftUntil = performance.now() + DRIFT_FOR_MS
      wake()
    }
    const onLeave = (e: PointerEvent) => !e.relatedTarget && centre()
    let beta0: number | null = null
    // shortcut: tilt reads portrait axes only; swap gamma/beta by screen.orientation.angle if landscape phones matter
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return
      beta0 ??= e.beta
      const next = tiltTarget(e.gamma, e.beta, beta0)
      // sensor jitter alone would keep the spring from ever settling, so the full-screen pass would never rest
      if (!tiltMoved(aim, next)) return
      ;[aim[0], aim[1]] = next
      touched()
      wake()
    }
    const DOE = (window as { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent
    const tilt = hasDepth && !!DOE && typeof DOE.requestPermission !== 'function'
    const ro = new ResizeObserver(() => wake())
    if (hasDepth) {
      window.addEventListener('pointermove', onMove, { passive: true })
      document.documentElement.addEventListener('pointerout', onLeave)
      window.addEventListener('blur', centre)
      if (tilt) window.addEventListener('deviceorientation', onTilt)
      ro.observe(canvas)
    }

    return {
      setActive(on) {
        active = on
        // a develop hidden at its last frame still runs one tick to hand back (no depth) or settle
        if (on && !loop && (!developed || !hasDepth)) loop = tick()
        else if (on) wake()
        if (!on && loop) {
          loop.stop()
          loop = null
        }
      },
      dispose() {
        window.clearTimeout(idleTimer)
        window.removeEventListener('pointermove', onMove)
        document.documentElement.removeEventListener('pointerout', onLeave)
        window.removeEventListener('blur', centre)
        window.removeEventListener('deviceorientation', onTilt)
        ro.disconnect()
        active = false
        loop?.stop()
        loop = null
        g.dispose()
      },
    }
  } catch {
    gpu?.dispose()
    void depthP.then((b) => b?.close())
    return null
  }
}
