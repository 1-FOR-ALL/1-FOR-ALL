// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  byText,
  click,
  dialog,
  field,
  mainText,
  memoryStorage,
  mountAccount,
  pageText,
  selectTab,
  type,
  type Mounted,
} from '../test/mountApp'
import { createAccountStore } from '../data/accountStore'

let app: Mounted
afterEach(() => {
  app?.unmount()
  vi.restoreAllMocks()
})

const path = () => app.router.state.location.pathname
const banner = () =>
  [...document.querySelectorAll('main [role="alert"]')].map((element) => element.textContent?.replace(/\s+/g, ' ').trim())

/** 透過隱藏的檔案輸入框選檔 */
async function chooseFile(name: string, type: string, size: number) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!
  const file = new File([new Uint8Array(Math.min(size, 16))], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

/** 讓裁切對話框的圖片「載入完成」，並以假的 canvas 輸出 */
async function loadCropImage(width = 880, height = 440) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => {}, drawImage: () => {} } as never)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,CROPPED')
  // FileReader 讀完才會出現圖片
  for (let attempt = 0; attempt < 20 && !dialog()!.querySelector('img'); attempt++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
    })
  }
  const image = dialog()!.querySelector('img')!
  Object.defineProperty(image, 'naturalWidth', { value: width })
  Object.defineProperty(image, 'naturalHeight', { value: height })
  await act(async () => {
    image.dispatchEvent(new Event('load'))
  })
}

describe('Profile page shows personal information', () => {
  it('View profile', async () => {
    app = await mountAccount('/account/profile', 9)
    const text = mainText()
    for (const value of ['王小明', 'EMP-000009', '業務部', '業務專員', 'xiaoming.wang@company.com', '0912-345-678', '2021 / 03 / 01']) {
      expect(text).toContain(value)
    }
  })

  it('Edit button', async () => {
    app = await mountAccount('/account/profile', 9)
    await click(byText('編輯資料'))
    expect(path()).toBe('/account/profile/edit')
  })
})

describe('Edit page fields', () => {
  it('shows read-only HR fields and prefilled contact fields', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    expect(mainText()).toContain('以下資料由人資部門維護，如需修改請聯絡人資')
    expect(mainText()).toContain('格式：name@company.com')
    expect(field('Email *').value).toBe('xiaoming.wang@company.com')
    expect(field('電話 *').value).toBe('0912-345-678')
  })

  it('Cancel editing', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await type(field('電話 *'), '0987654321')
    await click(byText('取消'))
    expect(path()).toBe('/account/profile')
    expect(mainText()).toContain('0912-345-678')
  })
})

describe('Email and phone validation', () => {
  it('Two invalid fields', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await type(field('Email *'), 'xiaoming.wang@company')
    await type(field('電話 *'), '0912-34')
    await click(byText('儲存'))
    expect(mainText()).toContain('Email 格式不正確，例：name@company.com')
    expect(mainText()).toContain('請輸入 10 碼手機號碼，例：0912345678')
    expect(mainText()).toContain('有 2 個欄位格式不符')
    expect(field('Email *').getAttribute('aria-invalid')).toBe('true')
    expect(dialog()).toBeNull()
    expect(app.store.get(9).phone).toBe('0912-345-678')
  })

  it("editing a field clears that field's error", async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await type(field('Email *'), 'bad')
    await type(field('電話 *'), '1')
    await click(byText('儲存'))
    await type(field('電話 *'), '0912345678')
    expect(mainText()).not.toContain('請輸入 10 碼手機號碼')
    expect(mainText()).toContain('有 1 個欄位格式不符')
  })
})

describe('Saving profile changes', () => {
  it('Save contact data', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await type(field('電話 *'), '0987654321')
    await click(byText('儲存'))
    expect(dialog()?.textContent).toContain('資料已更新')
    expect(dialog()?.textContent).toContain('您的個人資訊已成功儲存。')
    await click(byText('返回個人資訊頁', dialog()!))
    expect(path()).toBe('/account/profile')
    expect(mainText()).toContain('0987-654-321')
  })

  it('Data is per user', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await type(field('Email *'), 'wang.new@company.com')
    await click(byText('儲存'))
    await app.setUser(10)
    expect(app.store.get(9).email).toBe('wang.new@company.com')
    expect(app.store.get(10).email).toBe('kuanyu.lin@company.com')
  })

  it('saving only Email keeps the phone another tab just saved', async () => {
    const storage = memoryStorage()
    app = await mountAccount('/account/profile/edit', 9, { storage })
    // 另一個分頁（共用同一份儲存）先更新了電話；這個分頁的表單還是舊電話
    createAccountStore(storage).update(9, { phone: '0987-654-321' })
    await type(field('Email *'), 'wang.new@company.com')
    await click(byText('儲存'))
    const saved = createAccountStore(storage).get(9)
    expect(saved.email).toBe('wang.new@company.com')
    expect(saved.phone).toBe('0987-654-321')
  })

  it('a failed write shows a banner and keeps the input', async () => {
    app = await mountAccount('/account/profile/edit', 9, { storage: memoryStorage(true) })
    await type(field('電話 *'), '0987654321')
    await click(byText('儲存'))
    expect(dialog()).toBeNull()
    expect(banner().join()).toContain('無法儲存，瀏覽器儲存空間不足')
    expect(field('電話 *').value).toBe('0987654321')
  })

  it('blocked browser storage shows a banner instead of 資料已更新 and keeps the input', async () => {
    app = await mountAccount('/account/profile/edit', 9, { storage: null })
    await type(field('Email *'), 'wang.new@company.com')
    await click(byText('儲存'))
    expect(dialog()).toBeNull()
    expect(banner().join()).toContain('無法儲存，瀏覽器已封鎖本機儲存')
    expect(field('Email *').value).toBe('wang.new@company.com')
    expect(app.store.get(9).email).toBe('xiaoming.wang@company.com')
  })
})

describe('Avatar file selection', () => {
  it('Reject HEIC file', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await chooseFile('avatar_wang.heic', 'image/heic', 3.6 * 1024 * 1024)
    expect(banner().join()).toContain(
      '無法使用此檔案：avatar_wang.heic（3.6 MB）。頭像僅支援 JPG / PNG，且檔案大小須在 2MB 以內，請重新選擇。',
    )
    expect(dialog()).toBeNull()
  })

  it('accepted file opens the crop dialog; cancel keeps the avatar', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await chooseFile('avatar_wang.jpg', 'image/jpeg', 1.2 * 1024 * 1024)
    expect(dialog()?.textContent).toContain('調整頭像')
    expect(dialog()?.textContent).toContain('拖曳圖片可調整位置，圓形範圍內為頭像顯示區域。')
    await click(byText('取消', dialog()!))
    expect(dialog()).toBeNull()
    expect(byText('上傳頭像')).toBeTruthy()
  })
})

describe('Avatar crop dialog', () => {
  it('Confirm crop shows the pending avatar until saved', async () => {
    app = await mountAccount('/account/profile/edit', 9)
    await chooseFile('avatar_wang.jpg', 'image/jpeg', 1.2 * 1024 * 1024)
    await loadCropImage()
    await click(dialog()!.querySelector('[aria-label="放大"]')!)
    expect(dialog()!.querySelector<HTMLInputElement>('input[type="range"]')!.value).toBe('1.1')
    await click(byText('確定', dialog()!))
    expect(dialog()).toBeNull()
    expect(mainText()).toContain('已選擇 avatar_wang.jpg（1.2 MB），按「儲存」後生效')
    expect(byText('更換頭像')).toBeTruthy()
    expect(byText('移除')).toBeTruthy()
    expect(app.store.get(9).avatar).toBeNull()

    await click(byText('儲存'))
    expect(dialog()?.textContent).toContain('頭像已更新')
    expect(dialog()?.textContent).toContain('新頭像已套用至個人資訊與帳號資訊。')
    expect(pageText()).not.toContain('側欄')
    await click(byText('返回個人資訊頁', dialog()!))
    expect(document.querySelector<HTMLImageElement>('main img[alt="王小明的頭像"]')?.src).toBe('data:image/jpeg;base64,CROPPED')
    await selectTab('帳號資訊')
    expect(app.router.state.location.pathname).toBe('/account')
    expect(document.querySelector<HTMLImageElement>('main [data-tab="home"] img[alt="王小明的頭像"]')?.src).toBe(
      'data:image/jpeg;base64,CROPPED',
    )
  })
})

describe('Avatar removal', () => {
  it('Remove saved avatar', async () => {
    const storage = memoryStorage()
    storage.data.set('eip.account.v1', JSON.stringify({ 9: { avatar: 'data:image/jpeg;base64,OLD' } }))
    app = await mountAccount('/account/profile/edit', 9, { storage })
    await click(byText('移除'))
    expect(byText('上傳頭像')).toBeTruthy()
    expect(mainText()).toContain('支援 JPG / PNG，檔案大小 2MB 以內')
    await click(byText('儲存'))
    expect(dialog()?.textContent).toContain('頭像已更新')
    await click(byText('返回個人資訊頁', dialog()!))
    expect(app.store.get(9).avatar).toBeNull()
    expect(document.querySelector('main img')).toBeNull()
    expect(document.querySelector('main [role="img"][aria-label="王小明的頭像"]')?.textContent).toBe('王')
    await selectTab('帳號資訊')
    const home = document.querySelector('main [data-tab="home"]')!
    expect(home.querySelector('img')).toBeNull()
    expect(home.querySelector('[role="img"][aria-label="王小明的頭像"]')?.textContent).toBe('王')
  })
})
