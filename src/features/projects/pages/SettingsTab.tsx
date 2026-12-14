import { useEffect, useRef, useState } from 'react'
import { Navigate, useBlocker, useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../components/ModalDialog'
import { ErrorNotice } from '../components/parts'
import { ProjectFields } from '../components/ProjectFields'
import { submitDelay, submitOnEnter } from '../hooks'
import { PROJECTS_PATH, projectSectionPath } from '../paths'
import { getProjectStore } from '../projectStore'
import { remainingErrors, validateProjectForm } from '../store'
import type { Project, ProjectFormErrors, ProjectFormValues } from '../types'
import { useProjectPage } from './projectPageContext'

type Overlay = 'saved' | 'confirmDiscard' | 'confirmArchive' | null

const fromProject = (project: Project): ProjectFormValues => ({
  name: project.name,
  department: project.department,
  description: project.description,
  startDate: project.startDate,
  endDate: project.endDate,
})

const fieldKeys: (keyof ProjectFormValues)[] = ['name', 'department', 'description', 'startDate', 'endDate']

/** 專案設定（設計稿 3-5 系列）：只有擁有者和管理員看得到；危險區只有「封存專案」 */
export function SettingsTab() {
  const { project } = useProjectPage()
  // 每個專案的設定頁共用同一個路由；key 讓草稿、錯誤和對話框跟著專案重新建立，不會帶到另一個專案
  return <SettingsForm key={project.id} />
}

function SettingsForm() {
  const { project, canManage, keepTab, closeTabOnLeave } = useProjectPage()
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  // draft 只記使用者改過的欄位；沒改過的欄位直接顯示已儲存的值（其他分頁改了也會跟著更新），
  // 儲存時也只蓋掉改過的欄位，不會把其他分頁剛存的欄位還原成舊值
  const [draft, setDraft] = useState<Partial<ProjectFormValues>>({})
  const [errors, setErrors] = useState<ProjectFormErrors>({})
  const [failure, setFailure] = useState('')
  const [saving, setSaving] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>(null)
  // 剛在這裡封存成功、正要回工作台：管理員封存後還打得開專案，不能被下面「沒有管理權限就去成員分頁」搶先導走
  const [leaving, setLeaving] = useState(false)
  // 有未儲存的修改時，切分頁、關頁籤或換頁都先問「確定放棄？」；封存後的換頁不用問
  const guard = useRef(false)
  const blocker = useBlocker(() => guard.current)

  const saved = fromProject(project)
  // 草稿裡和已儲存的值相同的欄位不算改過，馬上拿掉：使用者自己改回原值，或其他分頁剛好存了一樣的值都算。
  // 拿掉之後這個欄位跟著已儲存的值走，其他分頁再改會更新，儲存時也不會把它蓋回去；仍然不同的欄位留在草稿
  const settled = fieldKeys.filter((key) => key in draft && draft[key] === saved[key])
  if (settled.length > 0)
    setDraft(Object.fromEntries(Object.entries(draft).filter(([key]) => !settled.includes(key as keyof ProjectFormValues))))
  const values: ProjectFormValues = { ...saved, ...draft }
  const dirty = fieldKeys.some((key) => values[key] !== saved[key])
  useEffect(() => {
    guard.current = dirty && canManage
  }, [dirty, canManage])

  if (leaving) return null
  if (!canManage) return <Navigate to={projectSectionPath(project.id, 'members')} replace />

  function change(next: ProjectFormValues) {
    // 只記這次輸入改到的欄位；改回已儲存的值時，上面的比對會把它從草稿拿掉
    const touched = Object.fromEntries(fieldKeys.filter((key) => next[key] !== values[key]).map((key) => [key, next[key]]))
    setDraft((current) => ({ ...current, ...touched }))
    setErrors((current) => remainingErrors(current, next))
  }

  function reset() {
    setDraft({})
    setErrors({})
    setFailure('')
  }

  async function save() {
    const found = validateProjectForm(values)
    setErrors(found)
    setFailure('')
    if (Object.keys(found).length > 0) return
    // 沒有改任何欄位就不寫入，避免只按「儲存」就把專案推到「最近更新」最前面
    if (!dirty) {
      reset()
      return setOverlay('saved')
    }
    // 只送出這次改過的欄位：等待期間其他分頁存好的欄位，由 store 在寫入當下合併，不會被這裡的舊值還原
    const changes: Partial<ProjectFormValues> = Object.fromEntries(
      fieldKeys.filter((key) => values[key] !== saved[key]).map((key) => [key, values[key]]),
    )
    setSaving(true)
    await submitDelay()
    const result = getProjectStore().update(currentUser, project.id, changes)
    setSaving(false)
    if (result.ok) {
      reset()
      return setOverlay('saved')
    }
    setErrors(result.fields ?? {})
    if (!result.fields) setFailure(result.error)
  }

  function archive() {
    const result = getProjectStore().archive(currentUser, project.id)
    setOverlay(null)
    if (result.ok) {
      guard.current = false
      setLeaving(true)
      closeTabOnLeave(project.id)
      return navigate(PROJECTS_PATH)
    }
    setFailure(result.error)
  }

  return (
    <div className="flex w-full max-w-128 flex-col gap-4" onKeyDown={submitOnEnter(save)}>
      <p className="text-[13px] leading-5 text-ink-3">僅專案管理者可見及編輯</p>
      <ProjectFields
        values={values}
        errors={errors}
        onChange={change}
        departmentLocked={currentUser.role !== 'admin'}
        disabled={saving}
        requiredDates={false}
      />
      <div className="mt-2 flex flex-col items-start gap-1 rounded border border-warning bg-white px-5 py-4">
        <h2 className="text-[15px] leading-6 font-bold text-warning">危險區</h2>
        <p className="text-[13px] leading-5 text-ink-2">封存後專案移到管理者的「歷史專案」，成員都看不到；管理者可以復原或刪除</p>
        <Button variant="secondary" className="mt-2" disabled={saving} onClick={() => setOverlay('confirmArchive')}>
          封存專案
        </Button>
      </div>
      {failure && <ErrorNotice>{failure}</ErrorNotice>}
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="secondary" disabled={saving || !dirty} onClick={() => setOverlay('confirmDiscard')}>
          取消
        </Button>
        <Button disabled={saving} onClick={save}>
          {saving ? '儲存中…' : '儲存'}
        </Button>
      </div>

      {overlay === 'saved' && (
        <Dialog title="✓ 變更已儲存" onClose={() => setOverlay(null)} actions={<Button onClick={() => setOverlay(null)}>確定</Button>} />
      )}
      {overlay === 'confirmDiscard' && (
        <Dialog
          title="確定放棄？"
          onClose={() => setOverlay(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setOverlay(null)}>
                返回編輯
              </Button>
              <Button
                onClick={() => {
                  reset()
                  setOverlay(null)
                }}
              >
                確定放棄
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">已修改的內容將不會保存</p>
        </Dialog>
      )}
      {blocker.state === 'blocked' && (
        <Dialog
          title="確定放棄？"
          onClose={() => {
            keepTab()
            blocker.reset()
          }}
          actions={
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  keepTab()
                  blocker.reset()
                }}
              >
                返回編輯
              </Button>
              <Button
                onClick={() => {
                  reset()
                  blocker.proceed()
                }}
              >
                確定放棄
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">已修改的內容將不會保存</p>
        </Dialog>
      )}
      {overlay === 'confirmArchive' && (
        <Dialog
          title="封存專案？"
          onClose={() => setOverlay(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setOverlay(null)}>
                取消
              </Button>
              <Button onClick={archive}>封存</Button>
            </>
          }
        >
          <p className="text-[15px] leading-6 text-ink">
            「{project.name}」封存後會移到管理者的「歷史專案」，所有成員都看不到此專案；之後可由管理者復原。
          </p>
        </Dialog>
      )}
    </div>
  )
}
