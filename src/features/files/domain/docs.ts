import type { DocContent, DocTemplate } from './types'

export interface TemplateInfo {
  id: DocTemplate
  label: string
  description: string
  /** 儲存後的分類 */
  category: string
  /** 內文預填的大綱；空白文件為空字串 */
  outline: string
}

/** 新增文件的四種模板（設計稿 2） */
export const docTemplates: TemplateInfo[] = [
  { id: 'blank', label: '空白文件', description: '從空白頁開始撰寫', category: '文件', outline: '' },
  {
    id: 'meeting',
    label: '會議記錄',
    description: '時間、出席、討論、決議',
    category: '會議記錄',
    outline: [
      '會議時間：',
      '會議地點：',
      '出席人員：',
      '記錄人員：',
      '',
      '一、討論事項',
      '1. ',
      '',
      '二、決議事項',
      '1. ',
      '',
      '三、待辦事項',
      '1. ',
    ].join('\n'),
  },
  {
    id: 'report',
    label: '工作報告',
    description: '進度、成果、問題、計畫',
    category: '工作報告',
    outline: ['報告期間：', '報告人：', '', '一、工作進度', '', '二、工作成果', '', '三、遭遇問題', '', '四、下期計畫', ''].join('\n'),
  },
  {
    id: 'notice',
    label: '公告通知',
    description: '標題、對象、內容、聯絡人',
    category: '公告通知',
    outline: ['公告標題：', '公告對象：', '', '公告內容：', '', '', '聯絡人：'].join('\n'),
  },
]

export function templateInfo(id: DocTemplate): TemplateInfo {
  return docTemplates.find((template) => template.id === id)!
}

/** 版本次號 +1：v1.4 → v1.5；格式不符時從 v1.0 開始 */
export function bumpVersion(version: string): string {
  const match = /^v(\d+)\.(\d+)$/.exec(version.trim())
  return match ? `v${match[1]}.${Number(match[2]) + 1}` : 'v1.0'
}

/** 內文的 UTF-8 位元組數（DOCS 的檔案大小） */
export function utf8Size(text: string): number {
  return new TextEncoder().encode(text).length
}

export const DOC_LINES_PER_PAGE = 20

/** 預覽分頁：內文每 20 行一頁，至少 1 頁；標題與日期顯示在第 1 頁上方 */
export function docPages(doc: DocContent, linesPerPage = DOC_LINES_PER_PAGE): string[][] {
  const lines = doc.body === '' ? [] : doc.body.split('\n')
  if (lines.length === 0) return [[]]
  const pages: string[][] = []
  for (let start = 0; start < lines.length; start += linesPerPage) pages.push(lines.slice(start, start + linesPerPage))
  return pages
}
