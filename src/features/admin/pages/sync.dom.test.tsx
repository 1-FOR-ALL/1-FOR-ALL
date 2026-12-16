// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { seedUsers } from '../data/seed'
import type { AdminUser } from '../data/types'
import { GONE_TEXT } from '../data/usersStore'
import {
  byText,
  closeButton,
  choose,
  click,
  dialog,
  dialogButton,
  failWrites,
  field,
  go,
  holdWrites,
  mainText,
  mountAdmin,
  notifyOtherTabWrote,
  row,
  selectButton,
  rowNames,
  setStored,
  storedUsers,
  tabLabels,
  topTab,
  toastText,
  type,
} from '../test/mountAdmin'

const stored = (): AdminUser[] => storedUsers()
const action = (name: string, label: string) => row(name).querySelector<HTMLButtonElement>(`button[aria-label="${label}「${name}」"]`)!
const zihan: AdminUser = {
  id: 17,
  uid: 'u-zihan',
  name: '周子涵',
  role: 'employee',
  department: 'it',
  jobTitle: '',
  email: 'zihan.chou@company.com',
  phone: '',
  status: 'active',
}

const wenhua: AdminUser = { ...zihan, uid: 'u-wenhua', name: '許文華', email: 'wenhua.hsu@company.com' }
const alertText = () => document.querySelector('main [role="alert"]')?.textContent?.trim() ?? null

/** 讓人員資料的寫入失敗（容量已滿）；回傳還原函式（每項測試掛載時也會還原） */
function failUserWrites(): () => void {
  failWrites(new DOMException('The quota has been exceeded.', 'QuotaExceededError'))
  return () => failWrites()
}

/** 模擬另一個分頁寫入：只改存檔（這個分頁還沒收到通知），或同時送出 BroadcastChannel 通知 */
async function otherTabWrites(users: AdminUser[] | undefined, notify: boolean) {
  setStored(users)
  if (notify) await notifyOtherTabWrote()
}

afterEach(() => {
  failWrites()
})

describe('Person data seed and persistence: several browser tabs', () => {
  it('shows a person added in another tab as soon as the storage event arrives', async () => {
    await mountAdmin('/admin/users')
    await otherTabWrites([...seedUsers(), zihan], true)
    expect(mainText()).toContain('共 17 人')
  })

  it('keeps another tab’s new person when disabling someone before the event arrives', async () => {
    await mountAdmin('/admin/users')
    await otherTabWrites([...seedUsers(), zihan], false)
    await click(action('林冠宇', '停用'))
    await click(dialogButton('停用'))
    expect(stored().map((user) => user.name)).toContain('周子涵')
    expect(stored().find((user) => user.name === '林冠宇')?.status).toBe('disabled')
    expect(mainText()).toContain('共 16 人')
  })

  it('checks the manager rule against the latest data when enabling', async () => {
    setStored(undefined)
    sessionStorage.clear()
    setStored(seedUsers().map((user) => (user.name === '陳志豪' ? { ...user, status: 'disabled' } : user)))
    await mountAdmin('/admin/users?status=disabled', { keepStorage: true })
    await otherTabWrites(
      stored().map((user) => (user.name === '王小明' ? { ...user, role: 'manager' as const } : user)),
      false,
    )
    await click(action('陳志豪', '啟用'))
    expect(toastText()).toContain('業務部已有主管王小明，請先調整後再啟用')
    expect(rowNames()).toEqual(['陳志豪已停用'])
    expect(stored().filter((user) => user.department === 'sales' && user.role === 'manager' && user.status === 'active')).toHaveLength(1)
  })

  it('checks the form against the latest data when saving', async () => {
    await mountAdmin('/admin/users/new')
    await type(field('姓名 *'), '周子涵')
    await type(field('Email *'), 'zihan.chou@company.com')
    await choose('角色 *', '員工')
    await choose('部門', '資訊部')
    await otherTabWrites([...seedUsers(), zihan], false)
    await click(byText('儲存'))
    expect(mainText()).toContain('這個 Email 已有人使用')
    expect(stored().filter((user) => user.email === 'zihan.chou@company.com')).toHaveLength(1)
  })

  it('keeps the form and the draft when the write fails, and saves on retry', async () => {
    const mounted = await mountAdmin('/admin/users/new')
    await type(field('姓名 *'), '周子涵')
    await type(field('Email *'), 'zihan.chou@company.com')
    await choose('角色 *', '員工')
    await choose('部門', '資訊部')
    const restore = failUserWrites()
    await click(byText('儲存'))
    expect(alertText()).toBe('瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次')
    expect(mounted.router.state.location.pathname).toBe('/admin/users/new')
    expect(field('姓名 *').value).toBe('周子涵')
    expect(toastText()).toBeNull()
    expect(stored()).toHaveLength(16)

    restore()
    await click(byText('儲存'))
    expect(mounted.router.state.location.pathname).toBe('/admin/users')
    expect(toastText()).toContain('已新增「周子涵」')
    expect(stored()).toHaveLength(17)
  })

  it('keeps an edit draft when the write fails', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    failUserWrites()
    await click(byText('儲存'))
    expect(alertText()).toContain('這次的變更沒有儲存')
    expect(mounted.router.state.location.pathname).toBe('/admin/users/9')
    await mounted.reload()
    expect(field('職稱').value).toBe('資深業務專員')
    expect(stored().find((user) => user.id === 9)?.jobTitle).toBe('業務專員')
  })

  it('does not disable or enable anyone when the write fails', async () => {
    await mountAdmin('/admin/users')
    failUserWrites()
    await click(action('林冠宇', '停用'))
    await click(dialogButton('停用'))
    expect(toastText()).toContain('瀏覽器儲存空間已滿，這次的變更沒有儲存')
    expect(toastText()).not.toContain('已停用')
    expect(rowNames()).toContain('林冠宇')
    expect(mainText()).toContain('共 16 人')
    expect(stored().find((user) => user.name === '林冠宇')?.status).toBe('active')
  })

  it('re-reads the stored data when a notice arrives late, instead of going back to older data', async () => {
    await mountAdmin('/admin/users')
    await otherTabWrites([...seedUsers(), zihan], true)
    // 較早一次寫入的通知現在才到：重讀的是目前的存檔
    await notifyOtherTabWrote()
    expect(mainText()).toContain('共 17 人')
  })

  it('goes back to the seed when another tab clears the storage, and does not write the old list back', async () => {
    await mountAdmin('/admin/users')
    await click(action('林冠宇', '停用'))
    await click(dialogButton('停用'))
    await otherTabWrites([...stored(), zihan], true)
    expect(mainText()).toContain('共 16 人')

    // 另一個分頁清除網站資料：資料庫被刪除，回到這個分頁時重讀
    await otherTabWrites(undefined, true)
    expect(rowNames()).toContain('林冠宇')
    expect(mainText()).toContain('共 16 人')

    await click(action('王小明', '停用'))
    await click(dialogButton('停用'))
    expect(stored()).toHaveLength(16)
    expect(stored().find((user) => user.name === '林冠宇')?.status).toBe('active')
    expect(stored().find((user) => user.name === '王小明')?.status).toBe('disabled')
  })

  it('stops an edit draft whose person was replaced after a reset reused the id', async () => {
    await otherTabWrites([...seedUsers(), zihan], false)
    const mounted = await mountAdmin('/admin/users/17', { keepStorage: true })
    await type(field('職稱'), '舊草稿')
    // 另一個分頁清除資料後新增另一人，拿到同一個 id 17
    await otherTabWrites([...seedUsers(), wenhua], false)
    await click(byText('儲存'))
    expect(stored().find((user) => user.id === 17)).toEqual(wenhua)
    expect(toastText()).toBeNull()
    expect(mainText()).toContain('找不到這位人員')
    expect(mainText()).toContain('未儲存的修改無法套用')
    expect(tabLabels()).toEqual(['人員帳號'])
    await click(byText('返回人員列表'))
    expect(mounted.router.state.location.pathname).toBe('/admin/users')

    await go(mounted, '/admin/users/17')
    expect(field('姓名 *').value).toBe('許文華')
    expect(tabLabels()).toEqual(['人員帳號', '編輯：許文華'])
  })

  it('stops a disable confirmation whose person was replaced after a reset reused the id', async () => {
    await otherTabWrites([...seedUsers(), zihan], false)
    await mountAdmin('/admin/users', { keepStorage: true })
    await click(document.querySelector('[aria-label="下一頁"]')!)
    await click(action('周子涵', '停用'))
    await otherTabWrites([...seedUsers(), wenhua], false)
    await click(dialogButton('停用'))
    expect(toastText()).toContain(GONE_TEXT)
    expect(stored().find((user) => user.id === 17)).toEqual(wenhua)

    await click(action('許文華', '停用'))
    await otherTabWrites([...seedUsers(), { ...zihan, uid: 'u-third' }], true)
    expect(dialog()?.textContent).toContain('許文華 已不存在，或人員資料已被其他分頁重設，無法停用。')
    expect(() => dialogButton('停用')).toThrow()
    await click(dialogButton('關閉'))
    expect(dialog()).toBeNull()
  })

  it('shows another tab’s change on an untouched edit form and closes it without asking', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await otherTabWrites(
      seedUsers().map((user) => (user.id === 9 ? { ...user, phone: '0900-111-222' } : user)),
      true,
    )
    expect(field('電話').value).toBe('0900-111-222')
    await click(byText('取消'))
    expect(dialog()).toBeNull()
    expect(mounted.router.state.location.pathname).toBe('/admin/users')
  })

  it('saves only the fields changed in this tab and keeps another tab’s newer values', async () => {
    await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    await otherTabWrites(
      seedUsers().map((user) => (user.id === 9 ? { ...user, phone: '0900-111-222' } : user)),
      true,
    )
    expect(field('電話').value).toBe('0912-345-678')
    await click(byText('儲存'))
    expect(stored().find((user) => user.id === 9)).toMatchObject({ jobTitle: '資深業務專員', phone: '0900-111-222' })
  })
})

describe('Person data seed and persistence: a save waiting in the queue', () => {
  it('locks the form while the write waits, and saves what was there when 儲存 was pressed', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    const release = holdWrites()
    await click(byText('儲存'))
    for (const label of ['姓名 *', 'Email *', '職稱', '電話']) expect(field(label).disabled).toBe(true)
    expect(selectButton('角色 *').disabled).toBe(true)
    expect(selectButton('部門').disabled).toBe(true)
    expect(byText('取消').closest('button')!.disabled).toBe(true)

    // 就算輸入事件仍送到欄位，也不會改到草稿
    await type(field('職稱'), '業務經理')
    expect(field('職稱').value).toBe('資深業務專員')

    await release()
    expect(mounted.router.state.location.pathname).toBe('/admin/users')
    expect(stored().find((user) => user.id === 9)!.jobTitle).toBe('資深業務專員')
  })

  it('unlocks the form with the draft kept when the queued write fails', async () => {
    await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    const release = holdWrites()
    const restore = failUserWrites()
    await click(byText('儲存'))
    expect(field('職稱').disabled).toBe(true)
    await release()
    restore()
    expect(field('職稱').disabled).toBe(false)
    expect(field('職稱').value).toBe('資深業務專員')
    expect(alertText()).toBe('瀏覽器儲存空間已滿，這次的變更沒有儲存，請清出空間後再試一次')
  })

  it('does not offer to discard a tab whose save is waiting, and still saves it', async () => {
    await mountAdmin('/admin/users/new')
    await type(field('姓名 *'), '周子涵')
    await type(field('Email *'), 'zihan.chou@company.com')
    await choose('角色 *', '員工')
    await choose('部門', '資訊部')
    const release = holdWrites()
    await click(byText('儲存'))
    await click(closeButton('新增人員')!)
    expect(dialog()).toBeNull()
    expect(toastText()).toContain('正在儲存，請等儲存完成再關閉')
    expect(tabLabels()).toContain('新增人員')

    await release()
    expect(stored().map((user) => user.name)).toContain('周子涵')
    expect(tabLabels()).not.toContain('新增人員')
  })

  it('keeps the form locked after switching away and back while the save waits', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    const release = holdWrites()
    await click(byText('儲存'))
    await click(byText('返回人員列表'))
    expect(mounted.router.state.location.pathname).toBe('/admin/users')
    await click(topTab('編輯：王小明'))
    expect(field('職稱').disabled).toBe(true)
    await type(field('職稱'), '業務經理')
    expect(field('職稱').value).toBe('資深業務專員')

    await release()
    expect(stored().find((user) => user.id === 9)!.jobTitle).toBe('資深業務專員')
    expect(mounted.router.state.location.pathname).toBe('/admin/users')
  })

  it('stays on the page the user moved to when the save finishes, and closes the saved tab', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    const release = holdWrites()
    await click(byText('儲存'))
    await go(mounted, '/admin/users/10')
    await release()
    expect(mounted.router.state.location.pathname).toBe('/admin/users/10')
    expect(tabLabels()).not.toContain('編輯：王小明')
    expect(toastText()).toContain('已儲存「王小明」的資料')
  })

  it('does not pull the user back when the save finishes after leaving the console, and drops the saved draft', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    const release = holdWrites()
    await click(byText('儲存'))
    const router = mounted.router
    await mounted.leave()
    await release()
    expect(router.state.location.pathname).toBe('/admin/users/9')
    expect(stored().find((user) => user.id === 9)!.jobTitle).toBe('資深業務專員')

    await mounted.enter('/admin/users')
    expect(tabLabels()).not.toContain('編輯：王小明')
    await go(mounted, '/admin/users/9')
    expect(field('職稱').value).toBe('資深業務專員')
    expect(field('職稱').disabled).toBe(false)
  })

  it('lets the console opened again finish the save when the user came back before it finished', async () => {
    const mounted = await mountAdmin('/admin/users/9')
    await type(field('職稱'), '資深業務專員')
    const release = holdWrites()
    await click(byText('儲存'))
    await mounted.leave()
    // 重新進入時讀取資料的交易也排在後面，先顯示載入中
    await mounted.enter('/admin/users/9')
    expect(document.body.textContent).toContain('載入人員資料中')
    await release()
    expect(mounted.router.state.location.pathname).toBe('/admin/users')
    expect(toastText()).toContain('已儲存「王小明」的資料')
  })
})
