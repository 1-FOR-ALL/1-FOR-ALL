import { describe, expect, it } from 'vitest'
import { CROP_DIAMETER, baseScale, clampOffset, clampZoom, sourceRect } from './cropGeometry'

describe('Avatar crop dialog geometry', () => {
  const landscape = { width: 880, height: 440 }

  it('at 1x the short side matches the circle', () => {
    expect(baseScale(landscape)).toBe(CROP_DIAMETER / 440)
  })

  it('zoom stays between 1x and 3x', () => {
    expect(clampZoom(0.5)).toBe(1)
    expect(clampZoom(3.4)).toBe(3)
    expect(clampZoom(1.25)).toBe(1.3)
  })

  it('dragging never uncovers the circle', () => {
    // 1x：寬 440px 顯示，比圓多 220px，左右各可移 110px；高剛好等於圓，不能上下移
    expect(clampOffset({ x: 500, y: 50 }, landscape, 1)).toEqual({ x: 110, y: 0 })
    expect(clampOffset({ x: -500, y: -50 }, landscape, 1)).toEqual({ x: -110, y: 0 })
    // 2x：顯示 880 × 440，左右各 330、上下各 110
    expect(clampOffset({ x: 999, y: -999 }, landscape, 2)).toEqual({ x: 330, y: -110 })
  })

  it('centred crop at 1x takes the middle square of the image', () => {
    expect(sourceRect(landscape, 1, { x: 0, y: 0 })).toEqual({ x: 220, y: 0, size: 440 })
  })

  it('dragging the image right shows its left part', () => {
    expect(sourceRect(landscape, 1, { x: 110, y: 0 })).toEqual({ x: 0, y: 0, size: 440 })
  })

  it('2x zoom takes a square half as big', () => {
    expect(sourceRect(landscape, 2, { x: 0, y: 0 })).toEqual({ x: 330, y: 110, size: 220 })
  })
})
