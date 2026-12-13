import { Minus, Plus } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import {
  CROP_DIAMETER,
  MAX_ZOOM,
  MIN_ZOOM,
  OUTPUT_SIZE,
  ZOOM_STEP,
  baseScale,
  clampOffset,
  clampZoom,
  sourceRect,
  type Offset,
  type Size,
} from './cropGeometry'

/** 以 canvas 畫出圓形範圍，輸出 256 × 256 的 JPEG data URL */
function renderCrop(image: HTMLImageElement, zoom: number, offset: Offset): string {
  const canvas = document.createElement('canvas')
  canvas.width = OUTPUT_SIZE
  canvas.height = OUTPUT_SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas unavailable')
  const rect = sourceRect({ width: image.naturalWidth, height: image.naturalHeight }, zoom, offset)
  context.fillStyle = '#FFFFFF'
  context.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
  context.drawImage(image, rect.x, rect.y, rect.size, rect.size, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
  return canvas.toDataURL('image/jpeg', 0.9)
}

/**
 * 「調整頭像」對話框：圖片在圓形框下方，可拖曳位置、縮放 1x～3x，圖片永遠蓋住整個圓。
 * 圖片載入失敗時呼叫 onError（和格式不符一樣提示）。
 */
export function AvatarCropDialog({
  file,
  onCancel,
  onConfirm,
  onError,
}: {
  file: File
  onCancel: () => void
  onConfirm: (dataUrl: string) => void
  onError: () => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [size, setSize] = useState<Size | null>(null)
  const [zoom, setZoom] = useState(MIN_ZOOM)
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 })
  const imageRef = useRef<HTMLImageElement>(null)
  const dragRef = useRef<{ pointerX: number; pointerY: number; start: Offset } | null>(null)

  const readFailed = useEffectEvent(() => onError())

  // 讀成 data URL（檔案不超過 2MB）；讀取失敗和圖片損毀一樣提示
  useEffect(() => {
    let cancelled = false
    const reader = new FileReader()
    reader.onload = () => {
      if (!cancelled && typeof reader.result === 'string') setUrl(reader.result)
    }
    reader.onerror = () => {
      if (!cancelled) readFailed()
    }
    reader.readAsDataURL(file)
    return () => {
      cancelled = true
      reader.abort()
    }
  }, [file])

  const changeZoom = (next: number) => {
    const value = clampZoom(next)
    setZoom(value)
    if (size) setOffset((current) => clampOffset(current, size, value))
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = { pointerX: event.clientX, pointerY: event.clientY, start: offset }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || !size) return
    const next = { x: drag.start.x + event.clientX - drag.pointerX, y: drag.start.y + event.clientY - drag.pointerY }
    setOffset(clampOffset(next, size, zoom))
  }
  const onPointerUp = () => {
    dragRef.current = null
  }

  const confirm = () => {
    if (!imageRef.current || !size) return
    try {
      onConfirm(renderCrop(imageRef.current, zoom, offset))
    } catch {
      onError()
    }
  }

  const scale = size ? baseScale(size) * zoom : 1

  return (
    <Dialog
      title="調整頭像"
      onClose={onCancel}
      actions={
        <>
          <Button variant="secondary" onClick={onCancel}>
            取消
          </Button>
          <Button onClick={confirm} disabled={!size}>
            確定
          </Button>
        </>
      }
    >
      <div
        className="relative flex h-[280px] cursor-grab touch-none items-center justify-center overflow-hidden rounded bg-paper-soft select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        aria-label="拖曳圖片調整位置"
      >
        {url && (
          <img
            ref={imageRef}
            src={url}
            alt=""
            draggable={false}
            onLoad={(event) => setSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            onError={onError}
            className="pointer-events-none absolute top-1/2 left-1/2 max-w-none"
            style={
              size
                ? {
                    width: size.width * scale,
                    height: size.height * scale,
                    transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  }
                : { visibility: 'hidden' }
            }
          />
        )}
        {/* 圓形範圍以外加上半透明遮罩，圓框為虛線 */}
        <div
          className="pointer-events-none absolute rounded-full border-2 border-dashed border-ink shadow-[0_0_0_999px] shadow-paper-soft/70"
          style={{ width: CROP_DIAMETER, height: CROP_DIAMETER }}
        />
      </div>
      <div className="flex items-center gap-3 text-[15px]">
        <span>縮放</span>
        <button type="button" aria-label="縮小" className="rounded p-1 hover:bg-paper-soft" onClick={() => changeZoom(zoom - ZOOM_STEP)}>
          <Minus className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <input
          type="range"
          aria-label="縮放"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={ZOOM_STEP}
          value={zoom}
          onChange={(event) => changeZoom(Number(event.target.value))}
          className="flex-1 accent-ink"
        />
        <button type="button" aria-label="放大" className="rounded p-1 hover:bg-paper-soft" onClick={() => changeZoom(zoom + ZOOM_STEP)}>
          <Plus className="size-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <p className="text-[15px] leading-6 text-ink">拖曳圖片可調整位置，圓形範圍內為頭像顯示區域。</p>
    </Dialog>
  )
}
