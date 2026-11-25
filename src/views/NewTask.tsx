import { useState } from 'react'
import { Icon } from '../icons'
import { useStore } from '../store'
import { Modal } from '../ui'

type Step = 'choose' | 'clone' | 'create'

function folderName(dir: string) {
  const parts = dir.split(/[/\\]/).filter(Boolean)
  return parts[parts.length - 1] || dir
}

export function NewTask() {
  const store = useStore()
  const [step, setStep] = useState<Step>('choose')
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const close = () => {
    if (busy) return
    store.setNewTaskOpen(false)
  }

  const openLocal = async () => {
    if (!window.vecarbon?.pickDirectory) {
      store.notify('在桌面应用里可以选择本机文件夹')
      return
    }
    const dir = await window.vecarbon.pickDirectory()
    if (!dir) return
    store.startInProject({
      name: folderName(dir),
      desc: dir,
      path: dir,
      tags: ['本地'],
    })
  }

  const clone = async () => {
    const remote = url.trim()
    if (!remote) {
      setError('先填上仓库地址')
      return
    }
    setError('')
    if (!window.vecarbon?.cloneRepository) {
      store.notify('在桌面应用里可以克隆仓库')
      return
    }
    setBusy(true)
    setError('')
    const result = await window.vecarbon.cloneRepository(remote, store.settings.workspaceDir)
    setBusy(false)
    if (!result.ok || !result.path || !result.name) {
      setError(result.error || '克隆没有完成')
      return
    }
    store.startInProject({
      name: result.name,
      desc: remote.replace(/:\/\/[^@\s/]+@/g, '://'),
      path: result.path,
      tags: ['Git'],
    })
  }

  const create = async () => {
    const label = name.trim()
    if (!label) {
      setError('先写上项目名称')
      return
    }
    setBusy(true)
    setError('')
    const result = window.vecarbon?.createDirectory
      ? await window.vecarbon.createDirectory(store.settings.workspaceDir, label)
      : { ok: true, name: label }
    setBusy(false)
    if (!result.ok) {
      setError(result.error || '没能创建文件夹')
      return
    }
    store.startInProject({
      name: result.name || label,
      desc: desc.trim() || '新建的本地项目',
      path: result.path,
      tags: ['本地'],
    })
  }

  return (
    <Modal title="新建任务" onClose={close}>
      {step === 'choose' && (
        <>
          <p className="lede">先选定这次任务使用的项目。</p>
          <div className="choices">
            <button className="choice" type="button" onClick={() => void openLocal()}>
              <span className="ico"><Icon name="folder" size={16} /></span>
              <span><b>打开本地项目</b><small>选择本机上已有的文件夹</small></span>
              <Icon name="right" size={14} className="go" />
            </button>
            <button className="choice" type="button" onClick={() => { setError(''); setStep('clone') }}>
              <span className="ico"><Icon name="globe" size={16} /></span>
              <span><b>Clone 仓库</b><small>从 Git 地址克隆到本机工作区</small></span>
              <Icon name="right" size={14} className="go" />
            </button>
            <button className="choice" type="button" onClick={() => { setError(''); setStep('create') }}>
              <span className="ico"><Icon name="plus" size={16} /></span>
              <span><b>新建项目</b><small>在工作区里创建一个空项目</small></span>
              <Icon name="right" size={14} className="go" />
            </button>
          </div>
        </>
      )}
      {step === 'clone' && (
        <form onSubmit={(event) => { event.preventDefault(); void clone() }}>
          <label className="field">仓库地址
            <input value={url} placeholder="https://github.com/org/repo.git" onChange={(event) => setUrl(event.target.value)} />
          </label>
          {error && <p className="field-error">{error}</p>}
          <div className="actions">
            <button className="btn" type="button" disabled={busy} onClick={() => { setError(''); setStep('choose') }}>返回</button>
            <button className="btn primary" type="submit" disabled={busy}>{busy ? '正在克隆…' : '克隆'}</button>
          </div>
        </form>
      )}
      {step === 'create' && (
        <form onSubmit={(event) => { event.preventDefault(); void create() }}>
          <label className="field">名称
            <input value={name} placeholder="例如 notes-app" onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="field">说明
            <textarea value={desc} placeholder="这个项目用来做什么" onChange={(event) => setDesc(event.target.value)} />
          </label>
          {error && <p className="field-error">{error}</p>}
          <div className="actions">
            <button className="btn" type="button" disabled={busy} onClick={() => { setError(''); setStep('choose') }}>返回</button>
            <button className="btn primary" type="submit" disabled={busy}>{busy ? '正在创建…' : '创建并开始'}</button>
          </div>
        </form>
      )}
    </Modal>
  )
}
