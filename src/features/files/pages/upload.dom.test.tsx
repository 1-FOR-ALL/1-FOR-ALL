// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { setBlobBackend } from '../store/blobStore'
import { byLabel, byText, click, dialog, mountFiles, pageText, settle, type, visible, type Mounted } from '../test/mountApp'

let app: Mounted
afterEach(() => app?.unmount())

const MB = 1024 * 1024

function fakeFile(name: string, size: number, content = 'x'): File {
  const file = new File([content], name)
  if (size !== file.size) Object.defineProperty(file, 'size', { value: size })
  return file
}

async function choose(files: File[]) {
  const input = byLabel<HTMLInputElement>('選擇檔案')
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const next = () => byText('下一步') as HTMLButtonElement

describe('Choose files with size and count limits', () => {
  it('next is disabled with no files', async () => {
    app = await mountFiles('/files/upload', 9)
    expect(pageText()).toContain('不限檔案格式，單檔大小上限 50MB，一次最多 10 個檔案')
    expect(next().disabled).toBe(true)
  })

  it('a 128MB file is not listed and shows the error', async () => {
    app = await mountFiles('/files/upload', 9)
    await choose([fakeFile('big.mov', 128 * MB)])
    expect(pageText()).toContain('檔案過大，無法上傳：單檔上限 50MB，此檔案為 128MB。請壓縮或分割檔案後再重新選擇。')
    expect(pageText()).not.toContain('已選 1 個檔案')
  })

  // spectra-scenario: file-upload / Remove a selected file
  it('removing two of 12 files clears the error and enables next', async () => {
    app = await mountFiles('/files/upload', 9)
    await choose(Array.from({ length: 12 }, (_, index) => fakeFile(`f${index}.pdf`, MB)))
    expect(pageText()).toContain('已選擇 12 個檔案，超過一次最多 10 個的上限。請移除 2 個檔案後再繼續。')
    expect(next().disabled).toBe(true)
    await click(byLabel('移除 f0.pdf'))
    await click(byLabel('移除 f1.pdf'))
    expect(pageText()).toContain('已選 10 個檔案')
    expect(pageText()).not.toContain('超過一次最多')
    expect(next().disabled).toBe(false)
  })
})

describe('Fill in information per file', () => {
  it('pressing upload with errors jumps to the first page containing one', async () => {
    app = await mountFiles('/files/upload', 9)
    await choose(Array.from({ length: 4 }, (_, index) => fakeFile(`f${index}.pdf`, MB)))
    await click(next())
    expect(pageText()).toContain('步驟 2／2')
    expect(pageText()).toContain('檔案 1／4')
    await click(byText('2'))
    expect(pageText()).toContain('檔案 4／4')
    await click(byText('上傳'))
    expect(pageText()).toContain('檔案 1／4')
    expect(pageText()).toContain('請選擇分類')
  })

  it('previous step keeps the selection', async () => {
    app = await mountFiles('/files/upload', 9)
    await choose([fakeFile('a.pdf', MB)])
    await click(next())
    await click(byText('上一步'))
    expect(pageText()).toContain('已選 1 個檔案')
  })
})

describe('Upload result', () => {
  it('uploads with an empty version and shows 「—」', async () => {
    app = await mountFiles('/files/upload', 9)
    await choose([fakeFile('無版本.pdf', 12)])
    await click(next())
    const version = [...document.querySelectorAll('label')].find((label) => label.textContent === '版本號')!
    await type(document.getElementById(version.htmlFor) as HTMLInputElement, '')
    await click(byText('請選擇'))
    await click(byText('報告'))
    await click(byText('上傳'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('上傳完成')
    expect(app.store.getSnapshot().find((item) => item.name === '無版本')?.version).toBe('')
  })

  it('Partial failure retries only the failed file', async () => {
    app = await mountFiles('/files/upload', 9)
    // 檔案儲存在「預算表.xlsx」寫入時失敗，直到 failing 關掉
    let failing = true
    setBlobBackend({
      ...app.blobs,
      put: (key, blob) =>
        failing && blob instanceof File && blob.name === '預算表.xlsx'
          ? Promise.reject(new Error('儲存空間不足'))
          : app.blobs.put(key, blob),
    })
    await choose([fakeFile('甲.pdf', 12), fakeFile('預算表.xlsx', 12), fakeFile('乙.pdf', 12)])
    await click(next())
    for (let index = 0; index < 3; index++) {
      await click(byText('請選擇'))
      await click(visible('[role="option"]').find((option) => option.textContent?.trim() === '報告')!)
    }
    await click(byText('上傳'))
    await settle()

    expect(dialog()?.getAttribute('aria-label')).toBe('上傳失敗')
    expect(dialog()!.textContent).toContain('預算表.xlsx')
    expect(dialog()!.textContent).toContain('其他 2 個檔案已上傳成功。')
    const named = (name: string) => app.store.getSnapshot().filter((item) => item.name === name)
    expect(named('甲')).toHaveLength(1)
    expect(named('預算表')).toHaveLength(0)

    failing = false
    await click(byText('重新上傳', dialog()!))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('上傳完成')
    expect(named('預算表')).toHaveLength(1)
    expect(named('甲')).toHaveLength(1)
    expect(named('乙')).toHaveLength(1)
  })

  it('All succeed', async () => {
    // 林冠宇（10）是「Q4 行銷活動」的成員；專案檔案區只對看得到專案的人開放
    app = await mountFiles('/files/upload?area=project&project=q4-campaign', 10)
    await choose(Array.from({ length: 10 }, (_, index) => fakeFile(`新檔${index + 1}.pdf`, 12)))
    await click(next())
    for (let page = 1; page <= 4; page++) {
      if (page > 1) await click(byText(String(page)))
      const cards = page === 4 ? 1 : 3
      for (let card = 0; card < cards; card++) {
        await click(byText('請選擇'))
        await click(visible('[role="option"]').find((option) => option.textContent?.trim() === '企劃')!)
      }
    }
    await click(byText('上傳'))
    await settle(10)
    expect(dialog()?.getAttribute('aria-label')).toBe('上傳完成')
    expect(pageText()).toContain('10 個檔案已上傳至專案檔案區／Q4 行銷活動。')
    const added = app.store.getSnapshot().filter((item) => item.name.startsWith('新檔'))
    expect(added).toHaveLength(10)
    expect(added.every((item) => item.area.type === 'project' && item.area.projectId === 'q4-campaign')).toBe(true)
  })

  it('uploads into the project the user came from and returns there', async () => {
    // 林冠宇（10）是「Q4 行銷活動」的成員；專案檔案區只對看得到專案的人開放
    app = await mountFiles('/files/upload?area=project&project=q4-campaign', 10)
    await choose([fakeFile('新企劃.pdf', 12, 'hello upload')])
    await click(next())
    expect(pageText()).toContain('專案檔案區／Q4 行銷活動')
    await click(byText('請選擇'))
    await click(byText('企劃'))
    await click(byText('上傳'))
    await settle()
    expect(dialog()?.getAttribute('aria-label')).toBe('上傳完成')
    expect(pageText()).toContain('1 個檔案已上傳至專案檔案區／Q4 行銷活動。')
    await click(byText('返回檔案列表'))
    expect(app.router.state.location.search).toBe('?area=project&project=q4-campaign')
    expect(pageText()).toContain('新企劃.pdf')
    const stored = app.store.getSnapshot().find((item) => item.name === '新企劃')!
    expect(await app.blobs.data.get(stored.blobKey!)?.text()).toBe('hello upload')
  })
})

/** 拖放：items 帶 webkitGetAsEntry，資料夾的 isDirectory 為 true */
async function drop(entries: { file: File; directory?: boolean }[]) {
  const zone = byLabel<HTMLInputElement>('選擇檔案').parentElement!
  const event = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', {
    value: {
      files: entries.map((entry) => entry.file),
      items: entries.map((entry) => ({
        kind: 'file',
        getAsFile: () => entry.file,
        webkitGetAsEntry: () => ({ name: entry.file.name, isDirectory: !!entry.directory, isFile: !entry.directory }),
      })),
    },
  })
  await act(async () => {
    zone.dispatchEvent(event)
  })
}

describe('Dropped folder', () => {
  // spectra-scenario: file-upload / Dropped folder
  it('資料夾不加入並提示，同時拖進的檔案照常加入', async () => {
    app = await mountFiles('/files/upload', 9)
    await drop([{ file: fakeFile('設計稿', 42 * MB), directory: true }, { file: fakeFile('報告.pdf', MB) }])
    expect(pageText()).toContain('「設計稿」是資料夾，無法上傳。請選擇資料夾裡的檔案，或先壓縮成 .zip 再上傳。')
    expect(pageText()).toContain('已選 1 個檔案')
    const listed = byLabel('已選檔案').textContent ?? ''
    expect(listed).toContain('報告.pdf')
    expect(listed).not.toContain('設計稿')
  })

  it('下一次選擇檔案時清除資料夾的提示', async () => {
    app = await mountFiles('/files/upload', 9)
    await drop([{ file: fakeFile('設計稿', 0), directory: true }])
    await choose([fakeFile('報告.pdf', MB)])
    expect(pageText()).not.toContain('是資料夾，無法上傳')
  })
})
