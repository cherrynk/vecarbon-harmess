import dataSkill from './skills/data.md?raw'
import docsSkill from './skills/docs.md?raw'
import explainSkill from './skills/explain.md?raw'
import frontendSkill from './skills/frontend.md?raw'
import reviewSkill from './skills/review.md?raw'
import testSkill from './skills/test.md?raw'
import type { Skill } from './data'
import { parseSkillMarkdown } from './skillFiles'

const bundled = [
  ['frontend', frontendSkill],
  ['docs', docsSkill],
  ['data', dataSkill],
  ['review', reviewSkill],
  ['explain', explainSkill],
  ['test', testSkill],
] as const

export function bundledSkills(): Skill[] {
  return bundled.flatMap(([id, text]) => {
    const skill = parseSkillMarkdown(text, id, 'app')
    return skill ? [skill] : []
  })
}
