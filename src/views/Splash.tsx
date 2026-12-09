import { useEffect, useState } from 'react'
import { Icon } from '../icons'
import { Logo } from './Logo'

const steps = ['检查本地配置', '启动安全沙箱', '连接模型服务']

export function Splash({ onDone }: { onDone: () => void }) {
  const [progress, setProgress] = useState(18)
  const [active, setActive] = useState(1)

  useEffect(() => {
    const a = window.setTimeout(() => { setProgress(68); setActive(2) }, 700)
    const b = window.setTimeout(() => { setProgress(100); setActive(3) }, 1450)
    const c = window.setTimeout(onDone, 2100)
    return () => { window.clearTimeout(a); window.clearTimeout(b); window.clearTimeout(c) }
  }, [onDone])

  return (
    <div className="splash">
      <div>
        <div className="mark"><Logo /></div>
        <h2>vecarbon harness</h2>
        <p className="lead">让想法，成为下一步。</p>
        <div className="progress-label">
          <span>正在准备你的工作空间</span>
          <span>{progress}%</span>
        </div>
        <div className="bar"><span style={{ width: `${progress}%` }} /></div>
        <div className="checks">
          <div className="progress-label" style={{ width: 'auto', margin: '8px 0' }}>
            <span>初始化运行环境…</span>
          </div>
          {steps.map((label, index) => {
            const state = index < active ? 'done' : index === active ? 'run' : 'wait'
            const text = state === 'done' ? '已完成' : state === 'run' ? '进行中' : '等待'
            return (
              <div className={`check ${state}`} key={label}>
                {state === 'done' ? <Icon name="check" size={16} /> : <span className="faint">{index + 1}</span>}
                <span>{label}</span>
                <em>{text}</em>
              </div>
            )
          })}
        </div>
        <p className="splash-note">首次启动可能需要一点时间，请保持网络连接。</p>
        <p className="splash-links">本地优先 / 安全执行 / 由你掌控</p>
      </div>
    </div>
  )
}
