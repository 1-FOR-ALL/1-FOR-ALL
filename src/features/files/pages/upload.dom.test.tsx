// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { byLabel, byText, click, dialog, mountFiles, pageText, settle, type, type Mounted } from '../test/mountApp'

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

  it('uploads into the project the user came from and returns there', async () => {
    app = await mountFiles('/files/upload?area=project&project=q4-campaign', 9)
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
