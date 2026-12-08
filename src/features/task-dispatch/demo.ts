import type { Proof } from './proof.ts'
import type { Task, TaskSnapshot, TaskStatus, TaskSubmission } from './model.ts'

// A one-page demo PDF. Real employee attachments are read from the file picker.
const demoPdf = [
  'JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5',
  'cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVu',
  'dCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA2MTIgNzkyXSAvUmVzb3VyY2VzIDw8IC9Gb250IDw8IC9GMSA0IDAgUiA+PiA+PiAv',
  'Q29udGVudHMgNSAwIFIgPj4KZW5kb2JqCjQgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9u',
  'dCAvSGVsdmV0aWNhID4+CmVuZG9iago1IDAgb2JqCjw8IC9MZW5ndGggMTIyID4+CnN0cmVhbQpCVCAvRjEgMTggVGYgNDgg',
  'NzIwIFRkIChNb2JpbGUgbmF2aWdhdGlvbiBjaGVjaykgVGogMCAtMzIgVGQgL0YxIDEyIFRmIChNZW51LCBiYWNrIGFjdGlv',
  'biBhbmQgYWN0aXZlIHBhZ2UgdmVyaWZpZWQuKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCnhyZWYKMCA2CjAwMDAwMDAwMDAg',
  'NjU1MzUgZiAKMDAwMDAwMDAwOSAwMDAwMCBuIAowMDAwMDAwMDU4IDAwMDAwIG4gCjAwMDAwMDAxMTUgMDAwMDAgbiAKMDAw',
  'MDAwMDI0MSAwMDAwMCBuIAowMDAwMDAwMzExIDAwMDAwIG4gCnRyYWlsZXIKPDwgL1NpemUgNiAvUm9vdCAxIDAgUiA+Pgpz',
  'dGFydHhyZWYKNDg0CiUlRU9GCg==',
].join('')

const attachment: Proof = { name: '行動版導覽驗收紀錄.pdf', type: 'application/pdf', data: demoPdf }

const salesTasks: readonly (readonly [string, TaskStatus, number, string | null, boolean])[] = [
  ['舊版頁面備份', 'cancelled', 10, '2026-11-10', true],
  ['首頁視覺設計', 'completed', 10, '2026-11-15', true],
  ['產品頁文案撰寫', 'pendingReview', 10, '2026-11-20', true],
  ['響應式切版', 'inProgress', 9, '2026-12-05', true],
  ['表單串接 API', 'returned', 10, '2026-12-12', true],
  ['多語系切換', 'paused', 10, '2026-12-18', true],
  ['檢查行動版導覽', 'pendingReview', 9, '2026-12-21', false],
  ['更新常見問題頁面', 'inProgress', 10, '2026-12-22', false],
  ['彙整上線檢查清單', 'todo', 10, '2026-12-24', false],
  ['上線前測試', 'todo', 9, '2026-12-25', true],
  ['驗證表單錯誤提示', 'todo', 9, '2026-12-26', true],
  ['整理網站圖檔與替代文字', 'inProgress', 10, '2026-12-28', true],
  ['檢查網站分析事件', 'pendingReview', 10, '2026-12-30', false],
  ['彙整上線後問題回報', 'todo', 9, '2026-12-31', false],
  ['整理使用者回饋', 'todo', 10, null, false],
]

const explanations: Record<string, string> = {
  檢查行動版導覽: '檢查手機上的導覽選單、返回操作與目前頁面標示。',
  驗證表單錯誤提示: '測試表單驗證，確認欄位錯誤會顯示清楚的提示，並記錄測試結果。',
}

export function demoTaskSnapshot(): TaskSnapshot {
  const tasks: Task[] = salesTasks.map(([title, status, assigneeId, deadline, isProject], index) => {
    const id = `demo-${String(index + 1).padStart(2, '0')}`
    const returnReason = status === 'returned' ? '請補上表單送出失敗時的驗證紀錄。' : null
    const reviewed = status === 'returned' || status === 'completed'
    const isMobileCheck = title === '檢查行動版導覽'
    const submission: TaskSubmission | null =
      status === 'pendingReview' || reviewed
        ? {
            id: `${id}-result`,
            assigneeId,
            submittedAt: '2026-11-09T03:00:00.000Z',
            description: isMobileCheck
              ? '已檢查手機版導覽選單、返回操作及目前頁面的標示，測試結果整理於附件。'
              : `已完成「${title}」並記錄結果。`,
            attachment: isMobileCheck ? attachment : null,
            review: reviewed
              ? {
                  reviewerId: 8,
                  reviewedAt: '2026-11-09T04:00:00.000Z',
                  outcome: status === 'returned' ? 'returned' : 'approved',
                  opinion: returnReason ?? '',
                }
              : null,
          }
        : null
    return {
      id,
      revision: 0,
      department: 'sales',
      title,
      description: explanations[title] ?? '',
      assigneeId,
      deadline,
      kind: isProject ? 'project' : 'general',
      projectId: isProject ? 'website-refresh' : null,
      status,
      pendingSubmissionId: status === 'pendingReview' ? (submission?.id ?? null) : null,
      returnReason,
      submissions: submission ? [submission] : [],
    }
  })
  tasks.push({
    id: 'demo-it-01',
    revision: 0,
    department: 'it',
    title: '確認系統升級清單',
    description: '整理升級前需要備份的項目。',
    assigneeId: 15,
    deadline: '2026-12-23',
    kind: 'project',
    projectId: 'system-upgrade',
    status: 'todo',
    pendingSubmissionId: null,
    returnReason: null,
    submissions: [],
  })
  return { version: 1, tasks }
}
