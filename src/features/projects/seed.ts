import { mockUsers } from '../../mocks/users.ts'
import type { Department } from '../../types.ts'
import type { Project, ProjectMember } from './types.ts'

/**
 * 示範專案。前 6 個 id 和部門沿用任務派發（#17 directory.ts），接著 6 個 id 沿用檔案管理（#19 demoProjects，部門為暫定，見 issue #29），
 * 讓兩個模組改讀 api.ts 時示範資料對得起來；最後是已結束和已封存的示範專案。
 * 進行中的專案結束日都放在 2027 年中以後、已結束的放在明顯的過去，示範和驗收時不會剛好跨過結束日。
 */

type Seed = [
  id: string,
  name: string,
  department: Department,
  description: string,
  startDate: string,
  endDate: string,
  /** 最後更新日，YYYY-MM-DD */
  updated: string,
  /** 擁有者（該部門主管）以外的成員 */
  memberIds: number[],
]

const seeds: Seed[] = [
  ['website-refresh', '官網改版', 'sales', '重新設計公司官網首頁與產品頁', '2026-11-01', '2027-06-30', '2026-12-08', [9, 10, 12]],
  ['sales-materials', '銷售資料整理', 'sales', '整理各產品線的銷售簡報與報價範本', '2026-10-15', '2027-07-31', '2026-12-03', [9, 10]],
  ['onboarding', '新人到職流程', 'hr', '重新整理新進同仁到職第一週的流程與文件', '2026-11-10', '2027-08-31', '2026-12-05', [3, 4]],
  ['year-end', '年度結算準備', 'finance', '準備年度結算所需的報表與憑證', '2026-12-01', '2027-06-30', '2026-12-07', [6, 7]],
  ['campaign', '品牌活動', 'marketing', '規劃明年第一季的品牌曝光活動', '2026-11-20', '2027-09-15', '2026-12-02', [12, 13]],
  ['system-upgrade', '系統升級', 'it', '升級內部系統主機與資料庫版本', '2026-12-01', '2027-07-15', '2026-12-06', [15, 16]],
  [
    'q4-campaign',
    'Q4 行銷活動',
    'marketing',
    '年度行銷檔期活動的企劃、素材與成效追蹤',
    '2026-10-01',
    '2027-06-30',
    '2026-11-24',
    [12, 13, 10],
  ],
  ['eip-revamp', 'EIP 入口網站改版', 'it', '重新設計員工入口網站的導覽與首頁', '2026-09-15', '2027-09-30', '2026-11-23', [15, 16]],
  ['budget-2027', '2027 年度預算規劃', 'finance', '彙整各部門 2027 年度預算需求', '2026-10-20', '2027-07-10', '2026-11-20', [6]],
  ['alpha-launch', '新產品上市 Alpha', 'marketing', '新產品 Alpha 的上市時程與宣傳規劃', '2026-11-01', '2027-10-31', '2026-11-18', [13, 9]],
  ['cs-system', '客服系統導入', 'it', '評估並導入新的客服工單系統', '2026-11-05', '2027-08-15', '2026-11-10', [16]],
  ['office-move', '辦公室搬遷', 'hr', '規劃新辦公室的座位配置與搬遷時程', '2026-10-10', '2027-07-31', '2026-10-30', [3, 4]],
  ['staff-trip', '員工旅遊規劃', 'hr', '2026 年度員工旅遊的行程與報名', '2026-07-01', '2026-09-30', '2026-09-30', [3, 4]],
  ['q3-report', 'Q3 財報整理', 'finance', '整理第三季財務報表', '2026-07-01', '2026-10-15', '2026-10-15', [6, 7]],
  ['old-website', '舊官網維護', 'sales', '舊版官網下線前的內容維護', '2026-01-05', '2026-08-31', '2026-08-31', [9]],
]

/** 已封存的示範專案：封存日（YYYY-MM-DD） */
const archivedOn: Record<string, string> = {
  'q3-report': '2026-10-20',
  'old-website': '2026-09-05',
}

function managerOf(department: Department): number {
  return mockUsers.find((user) => user.role === 'manager' && user.department === department)!.id
}

const at = (date: string) => `${date}T01:00:00.000Z`

/** 建立全部示範專案（每次呼叫回傳新陣列） */
export function createSeedProjects(): Project[] {
  return seeds.map(([id, name, department, description, startDate, endDate, updated, memberIds]) => {
    const ownerId = managerOf(department)
    const members: ProjectMember[] = [
      { userId: ownerId, role: 'owner' },
      ...memberIds.map((userId) => ({ userId, role: 'member' as const })),
    ]
    const archived = archivedOn[id]
    return {
      id,
      name,
      department,
      description,
      startDate,
      endDate,
      members,
      createdBy: ownerId,
      createdAt: at(startDate),
      updatedAt: at(updated),
      archivedAt: archived ? at(archived) : null,
      archivedBy: archived ? ownerId : null,
    }
  })
}
