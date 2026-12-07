import { useStore } from '../store'
import { Modal } from '../ui'
import { ProjectSetup } from './ProjectSetup'

export function NewTask() {
  const store = useStore()
  return (
    <Modal title="新建任务" onClose={() => store.setNewTaskOpen(false)}>
      <p className="lede">先选定这次任务使用的项目。</p>
      <ProjectSetup />
    </Modal>
  )
}
