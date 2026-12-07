/** 頭像裁切的幾何計算（純函式）：圓形框置中，offset 為圖片中心相對於圓心的位移（畫面 px） */

export const CROP_DIAMETER = 220
export const OUTPUT_SIZE = 256
export const MIN_ZOOM = 1
export const MAX_ZOOM = 3
export const ZOOM_STEP = 0.1

export interface Size {
  width: number
  height: number
}

export interface Offset {
  x: number
  y: number
}

/** 縮放 1x 時圖片短邊剛好等於圓的直徑 */
export function baseScale(image: Size, diameter = CROP_DIAMETER): number {
  return diameter / Math.min(image.width, image.height)
}

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * 10) / 10))
}

/** 讓圖片永遠蓋住整個圓：位移不超過（顯示尺寸 − 直徑）/ 2 */
export function clampOffset(offset: Offset, image: Size, zoom: number, diameter = CROP_DIAMETER): Offset {
  const scale = baseScale(image, diameter) * zoom
  const maxX = Math.max(0, (image.width * scale - diameter) / 2)
  const maxY = Math.max(0, (image.height * scale - diameter) / 2)
  // + 0 把 -0 變成 0
  return { x: Math.min(maxX, Math.max(-maxX, offset.x)) + 0, y: Math.min(maxY, Math.max(-maxY, offset.y)) + 0 }
}

/** 圓形範圍在原圖上的正方形區域（原圖 px） */
export function sourceRect(image: Size, zoom: number, offset: Offset, diameter = CROP_DIAMETER) {
  const scale = baseScale(image, diameter) * zoom
  const size = diameter / scale
  return {
    x: image.width / 2 - (offset.x + diameter / 2) / scale,
    y: image.height / 2 - (offset.y + diameter / 2) / scale,
    size,
  }
}
