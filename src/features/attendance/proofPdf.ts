import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function validatePdfProof(bytes: Uint8Array) {
  // PDF.js can transfer its copy of these bytes to its worker.
  const loadingTask = getDocument({ data: bytes.slice(), stopAtErrors: true })
  try {
    const pdf = await loadingTask.promise
    const pageCount = pdf.numPages
    if (pageCount < 1) throw new Error('PDF 沒有可讀頁面。')
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      await pdf.getPage(pageNumber)
    }
  } finally {
    await loadingTask.destroy()
  }
}
