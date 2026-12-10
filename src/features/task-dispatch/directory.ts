import { mockUsers } from '../../mocks/users.ts'
import type { Department } from '../../types.ts'

interface DemoProject {
  id: string
  name: string
  department: Department
}

const projects: DemoProject[] = [
  { id: 'website-refresh', name: '官網改版', department: 'sales' },
  { id: 'sales-materials', name: '銷售資料整理', department: 'sales' },
  { id: 'onboarding', name: '新人到職流程', department: 'hr' },
  { id: 'year-end', name: '年度結算準備', department: 'finance' },
  { id: 'campaign', name: '品牌活動', department: 'marketing' },
  { id: 'system-upgrade', name: '系統升級', department: 'it' },
]

export function findTaskUser(id: number | null) {
  return mockUsers.find((user) => user.id === id)
}

export function departmentEmployees(department: Department) {
  return mockUsers.filter((user) => user.role === 'employee' && user.department === department)
}

export function departmentProjects(department: Department) {
  return projects.filter((project) => project.department === department)
}

export function projectName(projectId: string | null) {
  return projects.find((project) => project.id === projectId)?.name
}
