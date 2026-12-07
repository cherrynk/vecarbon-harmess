import { createRequire } from 'node:module'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const require = createRequire(import.meta.url)
const { listDirectory, readText, writeText, fileAction } = require('./electron/files.cjs')
const { gitChanges } = require('./extension/gitstatus.cjs')
const { makeDirectory } = require('./electron/projects.cjs')
const { completeChat, probeProvider } = require('./electron/chat.cjs')
const { appendSession, bindProjectSession, latestProjectSession, sessionMemory } = require('./electron/session.cjs')
const { handleExtensionHttp } = require('./electron/extensions.cjs')
const { saveTerminalLog, readTerminalLog } = require('./electron/terminal.cjs')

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
        if (req.method === 'GET' && url.pathname === '/git') {
          send(gitChanges(url.searchParams.get('root')))
          return
        }
        if (url.pathname.startsWith('/extensions')) {
          void handleExtensionHttp(req, res, url)
          return
        }
        if (req.method === 'GET' && url.pathname === '/read') {
          send(readText(url.searchParams.get('root'), url.searchParams.get('file')))
          return
        }
        if (req.method === 'POST' && url.pathname === '/mkdir') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { parent?: string; name?: string }
              send(makeDirectory(body.parent, body.name))
            } catch {
              send({ ok: false, error: '没能创建文件夹' })
            }
          })
          return
        }
        if (req.method === 'POST' && url.pathname === '/session/memory') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { id?: string; query?: string; messages?: { role: 'user' | 'assistant'; text: string }[] }
              send(sessionMemory(body.id, body.messages, body.query))
            } catch {
              send({ ok: false, error: '没有读到这次任务的日志。' })
            }
          })
          return
        }
        if (req.method === 'POST' && url.pathname === '/session/bind') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { dir?: string; id?: string; title?: string }
              send(bindProjectSession(body.dir, body.id, body.title))
            } catch {
              send({ ok: false, error: '没有按项目记下这次对话。' })
            }
          })
          return
        }
        if (req.method === 'GET' && url.pathname === '/session/latest') {
          send(latestProjectSession(url.searchParams.get('dir') || ''))
          return
        }
        if (req.method === 'POST' && url.pathname === '/session/append') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { id?: string; event?: { t: 'user' | 'assistant'; text: string; file?: string; wrote?: boolean } }
              send(appendSession(body.id, body.event))
            } catch {
              send({ ok: false, error: '没有把这轮写进任务日志。' })
            }
          })
          return
        }
        if (req.method === 'POST' && url.pathname === '/probe') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            void (async () => {
              try {
                const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { base?: string; secret?: string; local?: boolean }
                send(await probeProvider(body))
              } catch {
                send({ ok: false, error: '没有把这次请求发出去。' })
              }
            })()
          })
          return
        }
        if (req.method === 'POST' && url.pathname === '/chat') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            void (async () => {
              try {
                const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { base?: string; secret?: string; model?: string; messages?: { role: 'system' | 'user'; content: string }[] }
                send(await completeChat(body))
              } catch {
                send({ ok: false, error: '没有把这次请求发给模型。' })
              }
            })()
          })
          return
        }
        if (req.method === 'POST' && url.pathname === '/file-op') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            void (async () => {
              try {
                const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
                send(await fileAction(body))
              } catch {
                send({ ok: false, error: '没有完成这项操作' })
              }
            })()
          })
          return
        }
        if (req.method === 'GET' && url.pathname === '/terminal-log') {
          send(readTerminalLog(url.searchParams.get('file'), url.searchParams.get('start'), url.searchParams.get('end')))
          return
        }
        if (req.method === 'POST' && url.pathname === '/terminal-log') {
          const chunks: Buffer[] = []
          req.on('data', (chunk: Buffer) => chunks.push(chunk))
          req.on('end', () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { id?: string; content?: string }
              send(saveTerminalLog(body.id, '', body.content ?? ''))
            } catch {
              send({ ok: false, error: '没有写下终端记录' })
            }
          })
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
