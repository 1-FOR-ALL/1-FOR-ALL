import { describe, expect, it } from 'vitest'
import { mockUsers } from '../../../mocks/users'
import { createDemoItems } from './demoData'
import { canUseProjectArea, demoProjectMemberIds, fileProjects } from './projects'

/** 檔案管理的 6 個示範專案（示範檔案掛在這些 id 底下）；清單和名稱來自專案管理，用管理員身分才看得到全部 */
const DEMO_PROJECT_IDS = ['q4-campaign', 'eip-revamp', 'budget-2027', 'alpha-launch', 'cs-system', 'office-move']
const demoProjects = fileProjects(mockUsers.find((candidate) => candidate.role === 'admin')!).filter((project) =>
  DEMO_PROJECT_IDS.includes(project.id),
)

const items = createDemoItems()

describe('demo data', () => {
  it('every user has at least 12 personal items', () => {
    for (const user of mockUsers) {
      const own = items.filter((item) => item.area.type === 'personal' && item.area.ownerId === user.id)
      expect(own.length).toBeGreaterThanOrEqual(12)
    }
  })

  it('every department has at least 12 items including a confidential one', () => {
    for (const department of ['hr', 'finance', 'sales', 'marketing', 'it'] as const) {
      const dept = items.filter((item) => item.area.type === 'department' && item.area.department === department)
      expect(dept.length).toBeGreaterThanOrEqual(12)
      expect(dept.some((item) => item.confidential)).toBe(true)
    }
  })

  it('has six projects with files and unique ids', () => {
    expect(demoProjects.map((project) => project.id)).toEqual(DEMO_PROJECT_IDS)
    for (const project of demoProjects) {
      expect(items.some((item) => item.area.type === 'project' && item.area.projectId === project.id)).toBe(true)
    }
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length)
  })

  it('the 業務部 confidential budget is uploaded by the department manager 陳志豪', () => {
    const budget = items.find((item) => item.id === 'demo-sales-3')!
    expect(budget.name + budget.ext).toBe('2027_人事預算.xlsx')
    expect(budget.confidential).toBe(true)
    expect(budget.uploaderId).toBe(8)
  })

  it('every project demo file is uploaded by a member of that project', () => {
    for (const project of demoProjects) {
      const area = { type: 'project' as const, projectId: project.id }
      const uploaders = items
        .filter((item) => item.area.type === 'project' && item.area.projectId === project.id)
        .map((item) => item.uploaderId)
      const outsiders = uploaders.filter((id) => {
        const uploader = mockUsers.find((candidate) => candidate.id === id)
        return !uploader || uploader.role === 'admin' || !canUseProjectArea(uploader, area)
      })
      expect(outsiders, project.name).toEqual([])
      // 每位成員（含擁有者）都分配得到
      expect([...new Set(uploaders)].sort(), project.name).toEqual([...demoProjectMemberIds(project.id)].sort())
    }
  })

  it('demo items have no stored content', () => {
    expect(items.every((item) => item.blobKey === undefined)).toBe(true)
  })
})
