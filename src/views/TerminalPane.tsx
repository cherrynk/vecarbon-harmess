import { useEffect, useRef, useState } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import type { TerminalDataEvent, TerminalExitEvent, TerminalSessionInfo } from '../vite-env'
import { publishTerminal } from '../terminalCite'
import { Icon } from '../icons'
import { useStore } from '../store'

type Info = { cwd: string; fallback: boolean; requested: string }

export type TerminalLaunch = { id: number; cwd: string; command: string; fresh?: boolean }

function sameDir(left: string, right: string) {
  const norm = (value: string) => value.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase()
  return Boolean(left) && norm(left) === norm(right)
}

function shellPrompt(term: Terminal) {
  const text = logicalText(term).replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
  const line = (text.split('\n').pop() || '').trim()
  if (!line || line.length > 300) return false
  if (/^PS\s+.*>$/.test(line) || /^[A-Za-z]:\\[^>]*>$/.test(line)) return true
  if (/>$/.test(line) && /PS\s+[A-Za-z]:\\/.test(text.slice(-500))) return true
  if (/[#$]$/.test(line)) return true
  return /(?:^|\s)[%❯]$/.test(line) || /➜\s+\S+$/.test(line)
}

function logicalText(term: Terminal) {
  const buffer = term.buffer.active
  const lines: string[] = []
  let acc = ''
  let has = false
  for (let i = 0; i < buffer.length; i += 1) {
    const line = buffer.getLine(i)
    if (!line) continue
    const text = line.translateToString(true)
    if (line.isWrapped && has) {
      acc += text
      continue
    }
    if (has) lines.push(acc)
    acc = text
    has = true
  }
  if (has) lines.push(acc)
  return lines.join('\n').replace(/\n+$/, '')
}

function terminalText(term: Terminal) {
  const selected = term.getSelection()
  if (selected.trim()) return selected
  return logicalText(term)
}

function themeColors() {
  const style = getComputedStyle(document.documentElement)
  const pick = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  const dark = document.documentElement.dataset.theme === 'dark'
  return {
    background: pick('--surface', dark ? '#1c1f28' : '#ffffff'),
    foreground: pick('--text', dark ? '#f3f4f8' : '#1b2130'),
    cursor: pick('--accent', '#5b5cf6'),
    cursorAccent: pick('--surface', '#ffffff'),
    selectionBackground: dark ? 'rgba(124, 126, 255, 0.35)' : 'rgba(91, 92, 246, 0.22)',
  }
}

export function TerminalPane({ active, cwd, launch, onLaunchDone }: { active: boolean; cwd: string; launch?: TerminalLaunch | null; onLaunchDone?: (id: number) => void }) {
  const desktop = Boolean(window.vecarbon?.terminalAttach)
  const [armed, setArmed] = useState(active)
  const [info, setInfo] = useState<Info | null>(null)
  const [exited, setExited] = useState(false)
  const [copied, setCopied] = useState(false)
  const hostRef = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const fitRef = useRef<FitAddon | null>(null)
  const idRef = useRef<number | null>(null)
  const seenRef = useRef(0)
  const readyRef = useRef(false)
  const hintRef = useRef(false)
  const cwdRef = useRef(cwd)
  const queueRef = useRef<TerminalDataEvent[]>([])
  const exitRef = useRef<TerminalExitEvent | null>(null)
  const activeRef = useRef(active)
  const launchRef = useRef(launch)
  const doneRef = useRef(onLaunchDone)
  const sentRef = useRef(0)
  const flyingRef = useRef(0)
  const [sessionId, setSessionId] = useState<number | null>(null)
  const [sessionCwd, setSessionCwd] = useState('')
  const [pane, setPane] = useState<'problems' | 'output' | 'debug' | 'term' | 'ports'>('term')
  const [menu, setMenu] = useState<'shell' | 'more' | null>(null)
  const [output, setOutput] = useState('')
  const store = useStore()
  const windows = window.vecarbon?.platform === 'win32'
  const shellName = windows ? 'powershell' : 'shell'
  cwdRef.current = cwd
  activeRef.current = active
  launchRef.current = launch
  doneRef.current = onLaunchDone

  if (active && !armed) setArmed(true)

  useEffect(() => {
    if (!armed || !desktop || !hostRef.current) return
    const api = window.vecarbon
    if (!api?.terminalAttach) return
    const host = hostRef.current
    const term = new Terminal({
      cursorBlink: true,
      fontFamily: '"SF Mono", ui-monospace, Menlo, "PingFang SC", monospace',
      fontSize: 13,
      lineHeight: 1.2,
      scrollback: 3000,
      theme: themeColors(),
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host)
    termRef.current = term
    fitRef.current = fit

    let cancelled = false
    readyRef.current = false
    queueRef.current = []
    exitRef.current = null
    let logTimer = 0
    const snapshot = () => {
      const id = idRef.current
      if (id == null) return
      publishTerminal(String(id), cwdRef.current, logicalText(term))
    }
    const scheduleLog = () => {
      window.clearTimeout(logTimer)
      logTimer = window.setTimeout(snapshot, 200)
    }

    const writeEvent = (event: TerminalDataEvent) => {
      if (event.id !== idRef.current || event.n <= seenRef.current) return
      seenRef.current = event.n
      if (hintRef.current) {
        hintRef.current = false
        term.write('\r\x1b[0m\x1b[2K')
      }
      term.write(event.data)
      scheduleLog()
    }

    const adopt = (session: TerminalSessionInfo) => {
      idRef.current = session.id
      seenRef.current = session.n
      term.reset()
      hintRef.current = session.replay.length === 0 && !session.exited
      if (session.replay) term.write(session.replay)
      else if (!session.exited) term.write('\x1b[90m正在连接本机 shell…\x1b[0m')
      setInfo({ cwd: session.cwd, fallback: session.fallback, requested: session.requested })
      setSessionId(session.id)
      setSessionCwd(session.cwd)
      const pendingExit = exitRef.current
      exitRef.current = null
      setExited(session.exited || pendingExit?.id === session.id)
      readyRef.current = true
      const pending = queueRef.current.splice(0)
      for (const event of pending) writeEvent(event)
      term.scrollToBottom()
      scheduleLog()
    }

    const dataId = api.onTerminalData((event) => {
      if (!readyRef.current) {
        queueRef.current.push(event)
        return
      }
      writeEvent(event)
    })
    const exitId = api.onTerminalExit((event) => {
      if (!readyRef.current || idRef.current == null) {
        exitRef.current = event
        return
      }
      if (event.id === idRef.current) setExited(true)
    })

    term.onData((data) => {
      const id = idRef.current
      if (id == null) return
      api.terminalWrite(id, data)
    })

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true
      const key = event.key.toLowerCase()
      const windows = window.vecarbon?.platform === 'win32'
      const paste = windows ? event.ctrlKey && event.shiftKey && key === 'v' : event.metaKey && key === 'v'
      const copySelection = event.ctrlKey && !event.shiftKey && !event.altKey && key === 'c' && term.hasSelection()
      const copyAll = (windows && event.ctrlKey && event.shiftKey && key === 'c') || (!windows && event.metaKey && key === 'c')
      if (copySelection || copyAll) {
        const text = copySelection || term.hasSelection() ? term.getSelection() : terminalText(term)
        if (text.trim()) {
          snapshot()
          void api.clipboardWrite(text)
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1500)
        }
        if (copySelection) term.clearSelection()
        return false
      }
      if (paste) {
        void api.clipboardRead().then((text) => {
          if (!cancelled && text) term.paste(text)
        })
        return false
      }
      return true
    })

    let fitted = ''
    const applySize = () => {
      if (cancelled || host.offsetWidth < 40 || host.offsetHeight < 40) return
      const box = `${host.clientWidth}x${host.clientHeight}`
      if (box === fitted) return
      fitted = box
      fit.fit()
      const id = idRef.current
      if (id != null) api.terminalResize(id, term.cols, term.rows)
    }

    const frame = requestAnimationFrame(() => {
      fit.fit()
      void api.terminalAttach({ cwd: cwdRef.current, cols: term.cols, rows: term.rows }).then((session) => {
        if (cancelled) return
        adopt(session)
        applySize()
        if (activeRef.current) term.focus()
      }).catch(() => {
        if (cancelled) return
        term.write('\r\n无法连接本机 shell。\r\n')
      })
    })

    const observer = new ResizeObserver(() => applySize())
    observer.observe(host)
    const themeObserver = new MutationObserver(() => {
      term.options.theme = themeColors()
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    void document.fonts?.ready.then(() => applySize())

    const onContext = (event: MouseEvent) => {
      event.preventDefault()
      if (term.hasSelection()) {
        const text = term.getSelection()
        if (text.trim()) {
          snapshot()
          void api.clipboardWrite(text)
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1500)
        }
        term.clearSelection()
        return
      }
      void api.clipboardRead().then((text) => {
        if (!cancelled && text) term.paste(text)
      })
    }
    host.addEventListener('contextmenu', onContext)

    return () => {
      cancelled = true
      window.clearTimeout(logTimer)
      cancelAnimationFrame(frame)
      api.offTerminalData(dataId)
      api.offTerminalExit(exitId)
      observer.disconnect()
      themeObserver.disconnect()
      host.removeEventListener('contextmenu', onContext)
      term.dispose()
      termRef.current = null
      fitRef.current = null
      readyRef.current = false
    }
  }, [armed, desktop])

  useEffect(() => {
    if (!active) return
    const term = termRef.current
    const fit = fitRef.current
    if (!term || !fit) return
    const frame = requestAnimationFrame(() => {
      const host = hostRef.current
      if (host && host.offsetWidth > 40) fit.fit()
      const id = idRef.current
      if (id != null && host && host.offsetWidth > 40) window.vecarbon?.terminalResize(id, term.cols, term.rows)
      term.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [active])

  const restart = async (command = '') => {
    const term = termRef.current
    const fit = fitRef.current
    const api = window.vecarbon
    if (!term || !fit || !api?.terminalRestart) return
    readyRef.current = false
    if (hostRef.current && hostRef.current.offsetWidth > 40) fit.fit()
    const session = await api.terminalRestart({ cwd: cwdRef.current, cols: term.cols, rows: term.rows, command })
    idRef.current = session.id
    seenRef.current = session.n
    term.reset()
    hintRef.current = session.replay.length === 0 && !session.exited
    if (session.replay) term.write(session.replay)
    else if (!session.exited) term.write('\x1b[90m正在连接本机 shell…\x1b[0m')
    setInfo({ cwd: session.cwd, fallback: session.fallback, requested: session.requested })
    setSessionId(session.id)
    setSessionCwd(session.cwd)
    setExited(session.exited)
    readyRef.current = true
    const pending = queueRef.current.splice(0)
    for (const event of pending) {
      if (event.id !== session.id || event.n <= seenRef.current) continue
      seenRef.current = event.n
      if (hintRef.current) {
        hintRef.current = false
        term.write('\r\x1b[0m\x1b[2K')
      }
      term.write(event.data)
    }
    term.focus()
  }

  const waitForPrompt = (timeoutMs: number) => new Promise<boolean>((resolve) => {
    const started = Date.now()
    const tick = () => {
      const term = termRef.current
      if (term && shellPrompt(term)) {
        resolve(true)
        return
      }
      if (Date.now() - started >= timeoutMs) {
        resolve(false)
        return
      }
      window.setTimeout(tick, 200)
    }
    tick()
  })

  const deliver = async (job: TerminalLaunch) => {
    const api = window.vecarbon
    const term = termRef.current
    if (!api?.terminalWrite || !term) return
    let fresh = false
    const windows = api.platform === 'win32'
    if (job.fresh || !sameDir(sessionCwd, job.cwd)) {
      cwdRef.current = job.cwd
      await restart(windows && job.fresh ? job.command : '')
      fresh = true
      if (windows && job.fresh && job.command) {
        sentRef.current = job.id
        doneRef.current?.(job.id)
        return
      }
    } else if (!shellPrompt(term) && !(await waitForPrompt(2500))) {
      const id = idRef.current
      if (id != null) api.terminalWrite(id, '\x03')
      if (!(await waitForPrompt(4000))) {
        cwdRef.current = job.cwd
        await restart()
        fresh = true
      }
    }
    if (!(await waitForPrompt(fresh ? 8000 : 1500)) && !fresh) return
    if (sentRef.current === job.id || idRef.current == null) return
    if (job.command) api.terminalWrite(idRef.current, `${job.command}\r`)
    sentRef.current = job.id
    doneRef.current?.(job.id)
  }

  useEffect(() => {
    const job = launch
    if (!job || job.id === sentRef.current || job.id === flyingRef.current || sessionId == null) return
    flyingRef.current = job.id
    void deliver(job).finally(() => {
      if (flyingRef.current === job.id) flyingRef.current = 0
    })
  }, [launch, sessionId, sessionCwd])

  if (!desktop) {
    if (!active) return null
    return <div className="empty-pane">打开桌面应用后，这里会连上你本机的 shell。</div>
  }
  if (!armed) return null

  const copyOutput = () => {
    const term = termRef.current
    const write = window.vecarbon?.clipboardWrite
    if (!term || !write) return
    const text = terminalText(term)
    if (!text.trim()) return
    if (sessionId != null) publishTerminal(String(sessionId), info?.cwd || cwd, logicalText(term))
    void write(text).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }

  const openOutput = () => {
    const term = termRef.current
    setOutput(term ? logicalText(term).trim() : '')
    setPane('output')
    setMenu(null)
  }

  return (
    <div className={active ? 'term-wrap' : 'term-wrap off'}>
      <div className="term-bar">
        <div className="term-tabs" role="tablist">
          <button className={pane === 'problems' ? 'term-tab on' : 'term-tab'} type="button" role="tab" aria-selected={pane === 'problems'} onClick={() => { setPane('problems'); setMenu(null) }}>Problems</button>
          <button className={pane === 'output' ? 'term-tab on' : 'term-tab'} type="button" role="tab" aria-selected={pane === 'output'} onClick={openOutput}>Output</button>
          <button className={pane === 'debug' ? 'term-tab on' : 'term-tab'} type="button" role="tab" aria-selected={pane === 'debug'} onClick={() => { setPane('debug'); setMenu(null) }}>Debug Console</button>
          <button className={pane === 'term' ? 'term-tab on' : 'term-tab'} type="button" role="tab" aria-selected={pane === 'term'} onClick={() => { setPane('term'); setMenu(null) }}>Terminal</button>
          <button className={pane === 'ports' ? 'term-tab on' : 'term-tab'} type="button" role="tab" aria-selected={pane === 'ports'} onClick={() => { setPane('ports'); setMenu(null) }}>Ports</button>
        </div>
        <div className="term-tools">
          <button className="term-icon" type="button" aria-label="新终端" title="新终端" onClick={() => { setMenu(null); void restart() }}>
            <Icon name="plus" size={14} />
          </button>
          <button className="term-shell" type="button" aria-label={shellName} title={info?.cwd || shellName} onClick={() => setMenu(menu === 'shell' ? null : 'shell')}>
            <span className={exited ? 'term-dot idle' : 'term-dot'} />
            {shellName}
            <Icon name="chevron" size={12} />
          </button>
          <button className="term-icon" type="button" aria-label="更多" title="更多" onClick={() => setMenu(menu === 'more' ? null : 'more')}>
            <Icon name="more" size={14} />
          </button>
          {menu && (
            <div className="term-menu">
              <button type="button" onClick={() => { setMenu(null); copyOutput() }}>{copied ? '已复制' : '复制输出'}</button>
              <button type="button" onClick={() => { setMenu(null); void restart() }}>{exited ? '重新连接' : '重新启动'}</button>
            </div>
          )}
        </div>
      </div>
      <div className="term-stage">
        <div className={pane === 'term' ? 'term-host' : 'term-host back'} ref={hostRef} />
        {pane === 'problems' && <div className="term-blank">No problems have been detected.</div>}
        {pane === 'debug' && <div className="term-blank">No active debug session.</div>}
        {pane === 'ports' && (
          store.livePreview
            ? <div className="term-blank">{store.livePreview.title} · {store.livePreview.url}</div>
            : <div className="term-blank">No forwarded ports.</div>
        )}
        {pane === 'output' && (
          output
            ? <pre className="term-output">{output}</pre>
            : <div className="term-blank">No output.</div>
        )}
      </div>
      {info?.fallback && <p className="term-note">设置中的目录不存在，已改用用户目录</p>}
    </div>
  )
}
