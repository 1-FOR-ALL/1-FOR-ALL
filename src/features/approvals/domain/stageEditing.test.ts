import { describe, expect, it } from 'vitest'
import { insertStage, renumberHint } from './stageEditing'
import type { Stage } from './types'

const stages: Stage[] = [
  { id: 's1', name: '部門主管', approverId: 8 },
  { id: 's2', name: '財務審核', approverId: 5 },
]
const legal: Stage = { id: 's3', name: '法務審核', approverId: 1 }

describe('Add stage dialog: insert in the middle', () => {
  it('shows the renumbering hint for inserting after stage 1', () => {
    expect(renumberHint(stages, 1, '法務審核')).toBe('新關卡將成為第 2 關，原「財務審核」順延為第 3 關')
  })

  it('inserts the new stage between 部門主管 and 財務審核', () => {
    expect(insertStage(stages, legal, 1).map((stage) => stage.name)).toEqual(['部門主管', '法務審核', '財務審核'])
    expect(stages).toHaveLength(2) // 不改動原陣列
  })

  it('describes the last position without renumbering', () => {
    expect(renumberHint(stages, 2, '法務審核')).toBe('「法務審核」將成為第 3 關（最後一關）')
    expect(renumberHint(stages, 2, '  ')).toBe('「新關卡」將成為第 3 關（最後一關）')
  })

  it('describes inserting before the first stage', () => {
    expect(renumberHint(stages, 0, '法務審核')).toBe('新關卡將成為第 1 關，原「部門主管」順延為第 2 關')
    expect(insertStage(stages, legal, 0).map((stage) => stage.name)).toEqual(['法務審核', '部門主管', '財務審核'])
  })
})
