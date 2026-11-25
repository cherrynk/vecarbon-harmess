import { createRequire } from 'node:module'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const require = createRequire(import.meta.url)
const { listDirectory, readText, writeText } = require('./electron/files.cjs')

function devFiles() {
  return {
    name: 'vecarbon-dev-files',
    configureServer(server: { middlewares: { use: (path: string, handler: (req: NodeJS.ReadableStream & { url?: string; method?: string }, res: NodeJS.WritableStream & { statusCode: number; setHeader: (name: string, value: string) => void; end: (body: string) => void }, next: () => void) => void) => void } }) {
      server.middlewares.use('/__vecarbon', (req, res, next) => {
        const url = new URL(req.url || '/', 'http://127.0.0.1')
        const send = (body: unknown) => {
          res.statusCode = 200
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(body))
        }
        if (req.method === 'GET' && url.pathname === '/root') {
          send({ path: process.cwd() })
          return
        }
        if (req.method === 'GET' && url.pathname === '/list') {
          send(listDirectory(url.searchParams.get('root'), url.searchParams.get('dir')))
          return
        }
        if (req.method === 'GET' && url.pathname === '/read') {
          send(readText(url.searchParams.get('root'), url.searchParams.get('file')))
          return
        }
        if (req.method === 'POST' && url.pathname === '/write') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { root?: string; file?: string; content?: string }
              send(writeText(body.root, body.file, body.content ?? ''))
            } catch {
              send({ ok: false, error: '没有写进去' })
            }
          })
          return
        }
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), devFiles()],
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
})
