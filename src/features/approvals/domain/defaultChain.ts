import type { User } from '../../../types'
import { financeFormTypes, type FormType, type Stage } from './types'

function managerOf(department: User['department'], users: readonly User[]): User | undefined {
  if (!department) return undefined
  return users.find((user) => user.role === 'manager' && user.department === department)
}

/**
 * 依申請人與表單類型產生預設簽核關卡：
 * 1. 部門主管：申請人所屬部門的主管（管理員沒有部門，不產生）
 * 2. 財務審核：採購、請款、出差申請才加上財務部主管
 * 申請人就是該關簽核人時跳過；同一位簽核人出現兩次只保留第一關。
 */
export function buildDefaultStages(
  applicant: User,
  formType: FormType,
  users: readonly User[],
  makeId: () => string = () => crypto.randomUUID(),
): Stage[] {
  const candidates: { name: string; approver: User | undefined }[] = [
    { name: '部門主管', approver: managerOf(applicant.department, users) },
  ]
  if (financeFormTypes.includes(formType)) {
    candidates.push({ name: '財務審核', approver: managerOf('finance', users) })
  }

  const stages: Stage[] = []
  for (const { name, approver } of candidates) {
    if (!approver || approver.id === applicant.id) continue
    if (stages.some((stage) => stage.approverId === approver.id)) continue
    stages.push({ id: makeId(), name, approverId: approver.id })
  }
  return stages
}
