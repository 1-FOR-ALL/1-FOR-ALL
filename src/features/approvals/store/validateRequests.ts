import { storedFormTypes, type ApprovalRequest, type HistoryAction, type RequestStatus } from '../domain/types'

/**
 * 檢查 localStorage 讀回的資料是否符合 ApprovalRequest 的形狀。
 * 全站的側欄紅點、各列表與詳情頁都直接讀這批資料，缺欄位或型別不對（例如 [null]）會讓頁面拋錯，
 * 所以只要有一筆不符合，就整批視為損毀，改載入示範資料。
 */

const statuses: readonly RequestStatus[] = ['draft', 'in_review', 'returned', 'approved', 'rejected', 'withdrawn']
const historyActions: readonly HistoryAction[] = ['submit', 'approve', 'return', 'reject', 'resubmit', 'withdraw']

type Fields = Record<string, unknown>

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isString = (value: unknown): value is string => typeof value === 'string'
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isIndex = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0
const isOptional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value)
const isNullable = (value: unknown, check: (value: unknown) => boolean) => value === null || check(value)

function isStage(value: unknown): boolean {
  return isObject(value) && isString(value.id) && isString(value.name) && isNumber(value.approverId)
}

function isAttachment(value: unknown): boolean {
  return isObject(value) && isString(value.id) && isString(value.name) && isString(value.mimeType) && isNumber(value.size)
}

function isHistoryEntry(value: unknown): boolean {
  return (
    isObject(value) &&
    isString(value.id) &&
    historyActions.includes(value.action as HistoryAction) &&
    isNumber(value.actorId) &&
    isString(value.at) &&
    isOptional(value.stageIndex, isIndex) &&
    isOptional(value.stageName, isString) &&
    isOptional(value.comment, isString) &&
    isOptional(value.notifyApplicant, (flag) => typeof flag === 'boolean')
  )
}

export function isApprovalRequest(value: unknown): value is ApprovalRequest {
  if (!isObject(value)) return false
  const { stages, currentStageIndex } = value
  return (
    isString(value.id) &&
    isNullable(value.number, isString) &&
    isNumber(value.applicantId) &&
    // 舊的請假申請（'leave'）也算有效：保留為唯讀紀錄，不能讓它把整批資料判成損毀
    storedFormTypes.includes(value.formType as ApprovalRequest['formType']) &&
    isString(value.subject) &&
    isString(value.description) &&
    Array.isArray(value.attachments) &&
    value.attachments.every(isAttachment) &&
    Array.isArray(stages) &&
    stages.every(isStage) &&
    statuses.includes(value.status as RequestStatus) &&
    // 簽核中的關卡索引必須指到存在的關卡，紅點與待簽核列表會用它找出簽核人
    isNullable(currentStageIndex, (index) => isIndex(index) && index < stages.length) &&
    (value.status !== 'in_review' || currentStageIndex !== null) &&
    isNullable(value.submittedAt, isString) &&
    isString(value.updatedAt) &&
    Array.isArray(value.history) &&
    value.history.every(isHistoryEntry)
  )
}

/** 每一筆都符合才回傳陣列；否則回傳 null（呼叫端改載入示範資料） */
export function validateRequests(value: unknown): ApprovalRequest[] | null {
  return Array.isArray(value) && value.every(isApprovalRequest) ? value : null
}
