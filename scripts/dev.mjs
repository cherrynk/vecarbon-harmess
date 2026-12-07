import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')
const electronCli = path.join(root, 'node_modules', 'electron', 'cli.js')

const children = []
let stopping = false

function start(args, env) {
  const child = spawn(process.execPath, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  })
  children.push(child)
  return child
}

function stopTree(child) {
  if (!child?.pid || child.exitCode != null) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
    return
  }
  child.kill('SIGTERM')
}

function stop(code) {
  if (stopping) return
  stopping = true
  for (const child of children) stopTree(child)
  setTimeout(() => process.exit(code ?? 0), 200)
}

async function waitForVite() {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    if (vite.exitCode != null) throw new Error('Vite 已退出')
    try {
      const response = await fetch('http://127.0.0.1:5173')
      if (response.status > 0) return
    } catch {
      // the dev server is still binding the port
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('Vite 没有在 5173 端口起来')
}

const vite = start([viteBin, '--host', '127.0.0.1', '--port', '5173', '--strictPort'])
vite.on('exit', (code) => {
  if (!stopping) stop(code ?? 1)
})

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

try {
  await waitForVite()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  stop(1)
}

if (!stopping) {
  const electron = start([electronCli, '.'], { ELECTRON_DEV: '1' })
  electron.on('exit', (code) => stop(code ?? 0))
}
