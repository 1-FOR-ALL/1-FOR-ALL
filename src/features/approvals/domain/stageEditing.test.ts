import { describe, expect, it } from 'vitest'
import { addStageError, insertStage, renumberHint, stageNameError } from './stageEditing'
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

describe('Request fields and validation: stage limits', () => {
  const many = (count: number): Stage[] =>
    Array.from({ length: count }, (_, index) => ({ id: `s${index}`, name: `第 ${index + 1} 關`, approverId: 8 }))

  // spectra-scenario: approval-workflow / Field limits / limit boundaries
  it('a stage can be added up to 10 stages; the 11th is refused with 最多 10 個簽核關卡', () => {
    expect(addStageError(many(9))).toBeNull()
    expect(addStageError(many(10))).toBe('最多 10 個簽核關卡')
  })

  // spectra-scenario: approval-workflow / Field limits / limit boundaries
  it('a stage name of 50 characters is accepted, 51 is refused; surrounding spaces are not counted', () => {
    expect(stageNameError('關'.repeat(50))).toBeNull()
    expect(stageNameError(`  ${'關'.repeat(50)}  `)).toBeNull()
    expect(stageNameError('關'.repeat(51))).toBe('關卡名稱最多 50 字')
    expect(stageNameError('   ')).toBe('請填寫關卡名稱')
  })
})
