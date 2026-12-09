import { applyAction } from '../domain/workflow'
import type { ApprovalRequest, Attachment, DraftFields, FormType, WorkflowAction } from '../domain/types'

/**
 * 示範資料：依 Penpot 原型的主旨與狀態重建，申請人與簽核人改用 src/mocks/users.ts 的 mock 使用者。
 * 每筆都透過 applyAction 依序重播產生，保證狀態、關卡與歷程一致。
 * 後端完成後改由 API 取得，這個檔案即可刪除。
 *
 * 主要角色：王小明（9，業務部員工）擁有六種狀態的申請；
 * 陳志豪（8，業務部主管）與劉建宏（5，財務部主管）各有待簽核項目。
 */

/** 2026 年的本地時間；month 為 1～12 */
function at(month: number, day: number, hour: number, minute: number): Date {
  return new Date(2026, month - 1, day, hour, minute)
}

function file(id: string, name: string, kb: number): Attachment {
  const mimeType = name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.png') ? 'image/png' : 'image/jpeg'
  return { id, name, mimeType, size: kb * 1024 }
}

interface Script {
  id: string
  number: string | null
  applicantId: number
  formType: FormType
  subject: string
  description: string
  attachments?: Attachment[]
  /** [關卡名稱, 簽核人 id] */
  stages: [string, number][]
  /** 送出時間；草稿則為儲存時間 */
  createdAt: Date
  draft?: boolean
  /** 送出之後依序發生的動作 */
  events?: [actorId: number, action: WorkflowAction, at: Date][]
}

const scripts: Script[] = [
  // ── 王小明的申請 ──
  {
    id: 'demo-01',
    number: 'SF-20261124-003',
    applicantId: 9,
    formType: 'purchase',
    subject: '筆記型電腦 2 台',
    description: '因新進人員到職，需採購筆記型電腦 2 台，預算約 NT$ 80,000。',
    attachments: [file('att-01', '報價單_B廠商.pdf', 820)],
    stages: [
      ['部門主管', 8],
      ['財務審核', 5],
    ],
    createdAt: at(11, 24, 10, 15),
  },
  {
    id: 'demo-02',
    number: 'SF-20261122-008',
    applicantId: 9,
    formType: 'seal',
    subject: '合作合約書',
    description: '與 A 客戶簽訂年度合作合約，需用公司大小章。',
    attachments: [file('att-02', '合作合約書_草案.pdf', 540)],
    stages: [
      ['部門主管', 8],
      ['法務審核', 1],
    ],
    createdAt: at(11, 22, 9, 40),
    events: [[8, { type: 'approve', comment: '' }, at(11, 22, 15, 10)]],
  },
  {
    id: 'demo-03',
    number: 'SF-20261120-003',
    applicantId: 9,
    formType: 'travel',
    subject: '台中客戶拜訪',
    description: '11/27–11/28 前往台中拜訪 A 客戶，預估交通與住宿費 NT$ 6,500。',
    attachments: [file('att-03', '出差行程表.pdf', 356)],
    stages: [
      ['部門主管', 8],
      ['財務審核', 5],
    ],
    createdAt: at(11, 20, 14, 5),
    events: [[8, { type: 'return', comment: '請補上住宿費用估算明細，並確認出差天數。', notifyApplicant: true }, at(11, 21, 10, 32)]],
  },
  {
    id: 'demo-04',
    number: 'SF-20261118-011',
    applicantId: 9,
    formType: 'purchase',
    subject: '辦公室文具',
    description: '補充業務部文具：原子筆、便利貼、資料夾，合計約 NT$ 2,300。',
    stages: [
      ['部門主管', 8],
      ['財務審核', 5],
    ],
    createdAt: at(11, 18, 11, 0),
    events: [
      [8, { type: 'approve', comment: '' }, at(11, 18, 16, 20)],
      [5, { type: 'approve', comment: '金額合理，同意。' }, at(11, 19, 9, 45)],
    ],
  },
  {
    id: 'demo-05',
    number: 'SF-20261110-002',
    applicantId: 9,
    formType: 'expense',
    subject: '教育訓練費',
    description: '報名外部銷售技巧課程，費用 NT$ 12,000。',
    stages: [
      ['部門主管', 8],
      ['財務審核', 5],
    ],
    createdAt: at(11, 10, 13, 30),
    events: [
      [8, { type: 'approve', comment: '' }, at(11, 10, 17, 0)],
      [5, { type: 'reject', comment: '此課程不在年度訓練預算內，請改由部門預算支應。', notifyApplicant: true }, at(11, 11, 10, 5)],
    ],
  },
  {
    id: 'demo-06',
    number: 'SF-20261105-004',
    applicantId: 9,
    formType: 'purchase',
    subject: '會議室投影機',
    description: '業務部會議室投影機故障，申請採購新機。',
    stages: [
      ['部門主管', 8],
      ['財務審核', 5],
    ],
    createdAt: at(11, 5, 10, 10),
    events: [[9, { type: 'withdraw' }, at(11, 6, 9, 0)]],
  },
  {
    id: 'demo-07',
    number: null,
    applicantId: 9,
    formType: 'seal',
    subject: '保密協議用印',
    description: '與 D 公司的保密協議，需蓋公司小章。',
    stages: [['部門主管', 8]],
    createdAt: at(12, 1, 18, 20),
    draft: true,
  },
  {
    id: 'demo-08',
    number: 'SF-20261104-006',
    applicantId: 9,
    formType: 'expense',
    subject: '客戶餐敘費',
    description: '11/3 與 B 客戶餐敘，費用 NT$ 3,800。',
    attachments: [file('att-08', '餐敘發票.jpg', 640)],
    stages: [
      ['部門主管', 8],
      ['財務審核', 5],
    ],
    createdAt: at(11, 4, 9, 20),
    events: [[8, { type: 'approve', comment: '' }, at(11, 4, 14, 0)]],
  },
  {
    id: 'demo-09',
    number: 'SF-20261101-002',
    applicantId: 9,
    formType: 'travel',
    subject: '高雄展覽',
    description: '11/14–11/15 參加高雄國際展覽，預估交通與住宿費 NT$ 8,200。',
    stages: [
      ['部門主管', 8],
      ['財務審核', 5],
    ],
    createdAt: at(11, 1, 10, 0),
    events: [
      [8, { type: 'approve', comment: '' }, at(11, 1, 15, 30)],
      [5, { type: 'approve', comment: '' }, at(11, 3, 9, 10)],
    ],
  },

  // ── 等待陳志豪簽核 ──
  {
    id: 'demo-10',
    number: 'SF-20261124-001',
    applicantId: 10,
    formType: 'purchase',
    subject: '業務簡報用平板 1 台',
    description: '外出簡報使用，需採購平板電腦 1 台，預算約 NT$ 25,000。',
    attachments: [file('att-10', '報價單_A廠商.pdf', 1229)],
    stages: [
      ['部門主管', 8],
      ['財務審核', 5],
    ],
    createdAt: at(11, 24, 9, 30),
  },
  {
    id: 'demo-11',
    number: 'SF-20261117-006',
    applicantId: 10,
    formType: 'seal',
    subject: '經銷合約用印',
    description: '與 C 經銷商的年度合約，需蓋公司大章。',
    stages: [['部門主管', 8]],
    createdAt: at(11, 17, 16, 45),
  },

  // ── 等待劉建宏簽核 ──
  {
    id: 'demo-12',
    number: 'SF-20261123-014',
    applicantId: 3,
    formType: 'expense',
    subject: '客戶拜訪交通費',
    description: '11/20 新竹客戶拜訪高鐵來回，NT$ 580。',
    stages: [
      ['部門主管', 2],
      ['財務審核', 5],
    ],
    createdAt: at(11, 23, 10, 20),
    events: [[2, { type: 'approve', comment: '' }, at(11, 23, 14, 0)]],
  },
  {
    id: 'demo-13',
    number: 'SF-20261121-007',
    applicantId: 12,
    formType: 'travel',
    subject: '新竹客戶會議',
    description: '12/3 前往新竹與 C 客戶開會，預估交通費 NT$ 1,200。',
    stages: [
      ['部門主管', 11],
      ['財務審核', 5],
    ],
    createdAt: at(11, 21, 11, 15),
    events: [[11, { type: 'approve', comment: '' }, at(11, 21, 17, 30)]],
  },
  {
    id: 'demo-14',
    number: 'SF-20261115-003',
    applicantId: 6,
    formType: 'purchase',
    subject: '辦公椅 5 張',
    description: '財務部辦公椅老舊，申請更換 5 張，預算約 NT$ 30,000。',
    stages: [['部門主管', 5]],
    createdAt: at(11, 15, 9, 50),
  },
  {
    id: 'demo-15',
    number: 'SF-20261116-012',
    applicantId: 8,
    formType: 'expense',
    subject: '研討會報名費',
    description: '報名 12 月業務主管研討會，費用 NT$ 4,500。',
    stages: [['財務審核', 5]],
    createdAt: at(11, 16, 13, 0),
  },

  // ── 其他部門 ──
  {
    id: 'demo-16',
    number: 'SF-20261122-019',
    applicantId: 15,
    formType: 'seal',
    subject: '保密協議',
    description: '與外包廠商簽訂保密協議，需用公司章。',
    attachments: [file('att-16', '保密協議.pdf', 210)],
    stages: [['部門主管', 14]],
    createdAt: at(11, 22, 16, 0),
  },
]

function unwrap(result: ReturnType<typeof applyAction>, id: string): ApprovalRequest {
  if (!result.ok) throw new Error(`示範資料 ${id} 無法建立：${result.error.message}`)
  return result.request
}

function build(script: Script): ApprovalRequest {
  let sequence = 0
  const makeId = () => `${script.id}-${++sequence}`
  const fields: DraftFields = {
    formType: script.formType,
    subject: script.subject,
    description: script.description,
    attachments: script.attachments ?? [],
    stages: script.stages.map(([name, approverId], index) => ({ id: `${script.id}-s${index + 1}`, name, approverId })),
  }
  const first: WorkflowAction = script.draft ? { type: 'saveDraft', fields } : { type: 'submit', fields }
  let request = unwrap(applyAction(null, first, script.applicantId, { now: script.createdAt, existingNumbers: [], makeId }), script.id)
  for (const [actorId, action, when] of script.events ?? []) {
    request = unwrap(applyAction(request, action, actorId, { now: when, existingNumbers: [], makeId }), script.id)
  }
  return { ...request, id: script.id, number: script.number }
}

export function buildDemoRequests(): ApprovalRequest[] {
  return scripts.map(build)
}
