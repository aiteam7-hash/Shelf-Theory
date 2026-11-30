import { defineConfig, type Plugin } from 'vitest/config'
import { loadEnv } from 'vite'
import { runAi } from './server/ai'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import path from 'node:path'

// Lightweight shared persistence: one JSON file that every workspace reads and writes.
function persist(): Plugin {
  const file = path.resolve('data/db.json')
  const handler = (req: any, res: any, next: () => void) => {
    if (!req.url || !req.url.startsWith('/api/state')) return next()
    if (req.method === 'GET') {
      if (!fs.existsSync(file)) {
        res.statusCode = 404
        return res.end('{}')
      }
      res.setHeader('Content-Type', 'application/json')
      return res.end(fs.readFileSync(file))
    }
    if (req.method === 'PUT') {
      const chunks: Buffer[] = []
      req.on('data', (c: Buffer) => chunks.push(c))
      req.on('end', () => {
        try {
          const body = Buffer.concat(chunks).toString('utf8')
          JSON.parse(body)
          fs.mkdirSync(path.dirname(file), { recursive: true })
          fs.writeFileSync(file, body)
          res.statusCode = 204
          res.end()
        } catch {
          res.statusCode = 400
          res.end('bad json')
        }
      })
      return
    }
    if (req.method === 'DELETE') {
      if (fs.existsSync(file)) fs.unlinkSync(file)
      res.statusCode = 204
      return res.end()
    }
    next()
  }
  return {
    name: 'shelftheory-persist',
    configureServer(s) {
      s.middlewares.use(handler)
    },
    configurePreviewServer(s) {
      s.middlewares.use(handler)
    },
  }
}

// POST /api/ai in dev and preview, the same handler the Vercel function uses (api/ai.ts)
function ai(): Plugin {
  const handler = (req: any, res: any, next: () => void) => {
    if (req.url !== '/api/ai') return next()
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify({ ready: !!process.env.GEMINI_API_KEY }))
    }
    if (req.method !== 'POST') return next()
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', async () => {
      let body: unknown = null
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch {}
      const r = await runAi(body)
      res.statusCode = r.status
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(r.body))
    })
  }
  return { name: 'shelftheory-ai', configureServer: (s) => void s.middlewares.use(handler), configurePreviewServer: (s) => void s.middlewares.use(handler) }
}

export default defineConfig(({ mode }) => {
  // GEMINI_API_KEY (no VITE_ prefix) stays on the server: it is read here, never bundled
  const env = loadEnv(mode, process.cwd(), '')
  if (env.GEMINI_API_KEY) process.env.GEMINI_API_KEY = env.GEMINI_API_KEY
  if (env.GEMINI_MODEL) process.env.GEMINI_MODEL = env.GEMINI_MODEL
  return {
  plugins: [react(), tailwindcss(), persist(), ai()],
  resolve: { alias: { '@': path.resolve('src') } },
  // the design checks keep Chrome profiles in .taste-skill; their locked files would crash the watcher
  server: { watch: { ignored: ['**/.taste-skill/**'] } },
  test: { environment: 'node' },
  }
})
