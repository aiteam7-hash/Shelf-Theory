// Bakes a depth map for every hero-able photograph: public/photos/<key>-depth.webp, grayscale, near = white,
// ~1024 px wide at the photo's aspect ratio. Run: node scripts/bake-depth.mjs  (downloads a small Depth Anything model once)
import { readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { pipeline, RawImage } from '@huggingface/transformers'

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'photos')
const force = process.argv.includes('--force')
const keys = readdirSync(dir)
  .filter((f) => f.endsWith('.webp') && !/-(1024|depth)\.webp$/.test(f))
  .map((f) => f.slice(0, -5))

let estimate
for (const model of ['onnx-community/depth-anything-v2-small', 'Xenova/depth-anything-small-hf']) {
  try {
    estimate = await pipeline('depth-estimation', model, { dtype: 'fp32' })
    console.log('model', model)
    break
  } catch (e) {
    console.warn(`could not load ${model}: ${e.message}`)
  }
}
if (!estimate) throw new Error('no depth model could be loaded')

for (const key of keys) {
  const out = join(dir, `${key}-depth.webp`)
  if (existsSync(out) && !force) {
    console.log('skip', key)
    continue
  }
  const { depth } = await estimate(await RawImage.read(join(dir, `${key}.webp`)))
  // depth is a 1-channel RawImage normalised 0..255 with near = bright (Depth Anything predicts inverse depth)
  const { width, height, data, channels } = depth
  await sharp(Buffer.from(data), { raw: { width, height, channels } })
    .resize({ width: Math.min(1024, width) })
    .toColourspace('b-w')
    .webp({ quality: 80 })
    .toFile(out)
  console.log('baked', key, `${width}x${height}`)
}
