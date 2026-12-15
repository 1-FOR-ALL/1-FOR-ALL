import { mockUsers } from '../../../mocks/users'
import type { Department } from '../../../types'
import { utf8Size } from './docs'
import { demoProjectMemberIds } from './projects'
import type { DocContent, FileItem, Project } from './types'

/** 示範 DOCS（設計稿 5、5-2 的「11/18 產品週會會議記錄.docx」）：會議記錄模板，內文 45 行、預覽共 3 頁 */
export const DEMO_MEETING_DOC: DocContent = {
  template: 'meeting',
  title: '11/18 產品週會會議記錄',
  date: '2026-11-18',
  body: [
    '會議時間：2026/11/18（二）14:00–15:30',
    '會議地點：3F 第一會議室',
    '出席人員：陳志豪、王小明、林冠宇、郭俊傑、洪詩涵',
    '記錄人員：王小明',
    '',
    '一、討論事項',
    ...Array.from({ length: 16 }, (_, index) => `${index + 1}. 第 ${index + 1} 項議題：進度說明與後續分工。`),
    '',
    '二、決議事項',
    ...Array.from({ length: 10 }, (_, index) => `${index + 1}. 決議 ${index + 1}：依討論結果執行，下次週會回報。`),
    '',
    '三、待辦事項',
    ...Array.from({ length: 9 }, (_, index) => `${index + 1}. 待辦 ${index + 1}：負責人於 11/25 前完成。`),
  ].join('\n'),
}

/**
 * 示範資料：檔案名稱、分類、版本、大小取自設計稿「檔案管理Wireframe_V2」；
 * 人名改用 src/mocks/users.ts。示範資料沒有 blobKey（沒有實際檔案內容）。
 */

/** 產生示範檔案用的專案 id；專案清單和名稱以專案管理為準（domain/projects.ts），這份不對外提供 */
const demoProjects: Project[] = [
  { id: 'q4-campaign', name: 'Q4 行銷活動' },
  { id: 'eip-revamp', name: 'EIP 入口網站改版' },
  { id: 'budget-2027', name: '2027 年度預算規劃' },
  { id: 'alpha-launch', name: '新產品上市 Alpha' },
  { id: 'cs-system', name: '客服系統導入' },
  { id: 'office-move', name: '辦公室搬遷' },
]

type Seed = [name: string, ext: string, category: string, version: string, date: string, size: number]

/** 個人檔案區（設計稿 1） */
const personalSeeds: Seed[] = [
  ['Q4_行銷企劃_v2', '.pptx', '企劃', 'v2.0', '2026-11-20', 9_017_754],
  ['11/18 產品週會會議記錄', '.docx', '會議記錄', 'v1.0', '2026-11-18', 319_488],
  ['客戶拜訪報告_A公司', '.pdf', '報告', 'v1.1', '2026-11-15', 2_516_582],
  ['年度企劃書_草稿', '.docx', '企劃', 'v0.3', '2026-11-12', 1_153_434],
  ['供應商合約_2026', '.pdf', '合約', 'v1.0', '2026-11-05', 3_355_443],
  ['教育訓練簡報', '.pptx', '簡報', 'v1.2', '2026-10-28', 13_107_200],
  ['團隊預算追蹤', '.xlsx', '報表', 'v3.0', '2026-10-20', 497_664],
  ['專案時程表_Q1', '.xlsx', '報表', 'v1.4', '2026-10-15', 260_096],
  ['產品規格書_v3', '.docx', '規格', 'v3.0', '2026-10-08', 2_097_152],
  ['新進人員訓練手冊', '.pdf', '手冊', 'v2.1', '2026-09-30', 5_976_884],
  ['客戶滿意度調查', '.xlsx', '報表', 'v1.0', '2026-09-22', 202_752],
  ['春季活動企劃_v2', '.docx', '企劃', 'v2.0', '2026-09-15', 884_736],
  ['展覽企劃_台北國際展', '.pptx', '企劃', 'v1.1', '2026-09-08', 10_276_045],
  ['社群行銷企劃_Q4', '.xlsx', '企劃', 'v1.3', '2026-09-01', 350_208],
]

/** 個人檔案區「會議資料」資料夾內的檔案 */
const meetingSeeds: Seed[] = [
  ['10/28 部門例會紀錄', '.docx', '會議記錄', 'v1.0', '2026-10-28', 145_408],
  ['11/04 部門例會紀錄', '.docx', '會議記錄', 'v1.0', '2026-11-04', 152_576],
]

/** 部門檔案區（設計稿 1-b）；uploader：0 = 主管，1、2 = 兩位員工 */
const departmentSeeds: [...Seed, uploader: 0 | 1 | 2, confidential: boolean][] = [
  ['系統維運手冊', '.pdf', '手冊', 'v4.0', '2026-11-22', 6_606_028, 1, false],
  ['2026_資安政策', '.pdf', '規章', 'v2.1', '2026-11-10', 1_887_437, 0, false],
  ['2027_人事預算', '.xlsx', '報表', 'v1.0', '2026-11-08', 438_272, 0, true],
  ['設備採購清單', '.xlsx', '報表', 'v1.3', '2026-11-01', 171_008, 1, false],
  ['企劃提案範本', '.docx', '範本', 'v1.0', '2026-10-25', 209_920, 2, false],
  ['新人到職指引', '.docx', '指引', 'v2.0', '2026-10-15', 1_468_006, 2, false],
  ['週報範本', '.docx', '範本', 'v1.0', '2026-09-30', 90_112, 1, false],
  ['部門年度目標', '.pptx', '簡報', 'v1.0', '2026-09-22', 7_549_747, 0, false],
  ['資訊設備盤點表', '.xlsx', '報表', 'v2.2', '2026-09-15', 308_224, 1, false],
  ['請假與加班規定', '.pdf', '規章', 'v3.0', '2026-09-01', 958_464, 2, false],
  ['客戶聯絡清單', '.xlsx', '報表', 'v5.1', '2026-08-25', 524_288, 1, false],
  ['教育訓練時數統計', '.xlsx', '報表', 'v1.2', '2026-08-18', 233_472, 2, false],
  ['部門分機表', '.pdf', '指引', 'v1.0', '2026-08-10', 112_640, 0, false],
  ['年終考核作業說明', '.pdf', '規章', 'v1.0', '2026-08-01', 734_003, 0, false],
  ['專案提報流程', '.pptx', '簡報', 'v1.1', '2026-07-20', 3_250_586, 2, false],
]

/** 專案檔案區：每個專案的檔案數與最後更新日（設計稿 1-a） */
const projectCounts: Record<string, { count: number; latest: string }> = {
  'q4-campaign': { count: 24, latest: '2026-11-24' },
  'eip-revamp': { count: 56, latest: '2026-11-23' },
  'budget-2027': { count: 12, latest: '2026-11-20' },
  'alpha-launch': { count: 31, latest: '2026-11-18' },
  'cs-system': { count: 9, latest: '2026-11-10' },
  'office-move': { count: 7, latest: '2026-10-30' },
}

/** 專案檔案名稱循環使用的樣板 */
const projectSeeds: [name: string, ext: string, category: string][] = [
  ['專案計畫書', '.docx', '企劃'],
  ['需求訪談紀錄', '.docx', '會議記錄'],
  ['進度報告', '.pptx', '報告'],
  ['預算明細', '.xlsx', '報表'],
  ['驗收文件', '.pdf', '報告'],
  ['設計稿', '.pdf', '規格'],
  ['風險清單', '.xlsx', '報表'],
  ['週會簡報', '.pptx', '簡報'],
]

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

const departments: Department[] = ['hr', 'finance', 'sales', 'marketing', 'it']

function fileFrom(id: string, seed: Seed, rest: Pick<FileItem, 'area' | 'parentId' | 'uploaderId'> & { confidential?: boolean }): FileItem {
  const [name, ext, category, version, date, size] = seed
  return { id, kind: 'file', name, ext, category, version, date, size, confidential: false, ...rest }
}

/** 建立全部示範資料（每次呼叫回傳新陣列） */
export function createDemoItems(): FileItem[] {
  const items: FileItem[] = []

  for (const user of mockUsers) {
    const area = { type: 'personal', ownerId: user.id } as const
    personalSeeds.forEach((seed, index) =>
      items.push(fileFrom(`demo-u${user.id}-${index + 1}`, seed, { area, parentId: null, uploaderId: user.id })),
    )
    // 個人區第 2 筆是新增文件建立的 DOCS，可編輯、預覽與列印
    const meeting = items[items.length - personalSeeds.length + 1]
    Object.assign(meeting, { kind: 'doc', size: utf8Size(DEMO_MEETING_DOC.body), doc: { ...DEMO_MEETING_DOC } })
    const folderId = `demo-u${user.id}-meetings`
    items.push({
      id: folderId,
      kind: 'folder',
      area,
      parentId: null,
      name: '會議資料',
      ext: '',
      category: '資料夾',
      version: '',
      date: '2026-11-04',
      size: 0,
      uploaderId: user.id,
      confidential: false,
    })
    meetingSeeds.forEach((seed, index) =>
      items.push(fileFrom(`demo-u${user.id}-m${index + 1}`, seed, { area, parentId: folderId, uploaderId: user.id })),
    )
  }

  for (const department of departments) {
    const members = mockUsers.filter((user) => user.department === department)
    const manager = members.find((user) => user.role === 'manager')!
    const employees = members.filter((user) => user.role === 'employee')
    const uploaders = [manager, employees[0], employees[1]]
    departmentSeeds.forEach(([name, ext, category, version, date, size, uploader, confidential], index) =>
      items.push(
        fileFrom(`demo-${department}-${index + 1}`, [name, ext, category, version, date, size], {
          area: { type: 'department', department },
          parentId: null,
          uploaderId: uploaders[uploader].id,
          confidential,
        }),
      ),
    )
  }

  for (const project of demoProjects) {
    // 上傳者從這個專案的成員（含擁有者）輪流分配：專案檔案區只有成員能用，上傳者不是成員的檔案沒有人能變更
    const projectUploaders = demoProjectMemberIds(project.id)
    const { count, latest } = projectCounts[project.id]
    for (let index = 0; index < count; index++) {
      const [name, ext, category] = projectSeeds[index % projectSeeds.length]
      const round = Math.floor(index / projectSeeds.length) + 1
      items.push({
        id: `demo-${project.id}-${index + 1}`,
        kind: 'file',
        area: { type: 'project', projectId: project.id },
        parentId: null,
        name: round === 1 ? `${project.name}_${name}` : `${project.name}_${name}_${round}`,
        ext,
        category,
        version: `v1.${index % 4}`,
        date: addDays(latest, -index * 2),
        size: 150_000 + ((index * 7_919) % 40) * 120_000,
        uploaderId: projectUploaders[index % projectUploaders.length],
        confidential: false,
      })
    }
  }

  return items
}
