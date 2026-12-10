import { EncryptedPDFError, PDFDocument, PDFPageLeaf, PDFPageTree } from 'pdf-lib'

export async function validatePdfProof(bytes: Uint8Array) {
  let document: PDFDocument
  try {
    document = await PDFDocument.load(bytes, { throwOnInvalidObject: true, updateMetadata: false })
  } catch (error) {
    if (error instanceof EncryptedPDFError) return 'encrypted'
    throw error
  }

  // 逐一檢查頁面索引，避免接受部分頁面遺失的 PDF。
  const pending = [document.catalog.Pages()]
  const visited = new Set<PDFPageTree>()
  let pageCount = 0
  for (let tree = pending.pop(); tree; tree = pending.pop()) {
    if (visited.has(tree)) throw new Error('PDF 頁面索引重複。')
    visited.add(tree)
    const children = tree.Kids()
    for (let index = 0; index < children.size(); index++) {
      const child = children.lookup(index)
      if (child instanceof PDFPageTree) pending.push(child)
      else if (child instanceof PDFPageLeaf) pageCount++
      else throw new Error('PDF 有無法讀取的頁面。')
    }
  }
  if (pageCount < 1) throw new Error('PDF 沒有可讀頁面。')
}
