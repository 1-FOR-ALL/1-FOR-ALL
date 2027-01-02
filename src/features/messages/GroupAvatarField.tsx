import { Crop } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { TextField } from '../../components/ui/TextField'
import { ImagePreview } from './AttachmentDialog'

const outputSize = 384

export function GroupAvatarField({
  value,
  onChange,
  onEditingChange,
}: {
  value?: File
  onChange: (file: File) => void
  onEditingChange: (editing: boolean) => void
}) {
  const [source, setSource] = useState<File>()
  const [cropping, setCropping] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const input = useRef(0)
  const cropButton = useRef<HTMLSpanElement>(null)

  useEffect(
    () => () => {
      input.current += 1
    },
    [],
  )

  async function choose(file: File) {
    if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
      setError('請選擇 10 MB 以內的圖片')
      return
    }

    const selection = ++input.current
    // 後端只收 JPEG 與 PNG：選檔時就擋下，不要等群組建好才被拒絕
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      setError('頭貼只接受 JPEG 或 PNG 圖片')
      return
    }
    setError('')
    setChecking(true)
    onEditingChange(true)
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.src = url
    try {
      await image.decode()
      if (selection !== input.current) return
      if (!image.naturalWidth || !image.naturalHeight) {
        setError('圖片的寬度與高度必須大於 0')
        return
      }
      setSource(file)
      onChange(file)
    } catch {
      if (selection === input.current) setError('無法讀取這張圖片')
    } finally {
      URL.revokeObjectURL(url)
      if (selection === input.current) {
        setChecking(false)
        onEditingChange(false)
      }
    }
  }

  function finishCrop(file?: File) {
    if (file) onChange(file)
    setCropping(false)
    onEditingChange(false)
    requestAnimationFrame(() => cropButton.current?.querySelector('button')?.focus())
  }

  const cropSource = source ?? value

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        {value && <ImagePreview file={value} alt="群組頭貼預覽" className="size-9 rounded-full object-cover" />}
        <TextField
          label="群組頭貼（選填）"
          type="file"
          accept="image/jpeg,image/png"
          className="min-w-0 flex-1 basis-44"
          disabled={checking || cropping}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            if (file) void choose(file)
          }}
        />
        {cropSource && (
          <span ref={cropButton}>
            <Button
              variant="secondary"
              aria-expanded={cropping}
              disabled={checking || cropping}
              onClick={() => {
                setCropping(true)
                onEditingChange(true)
              }}
            >
              <Crop size={16} aria-hidden="true" /> 裁切頭貼
            </Button>
          </span>
        )}
      </div>
      {checking && (
        <p role="status" className="text-sm text-ink-2">
          正在讀取圖片…
        </p>
      )}
      {error && <FieldError>{error}</FieldError>}
      {cropping && cropSource && <AvatarCropper source={cropSource} onCancel={() => finishCrop()} onApply={finishCrop} />}
    </div>
  )
}

function AvatarCropper({ source, onCancel, onApply }: { source: File; onCancel: () => void; onApply: (file: File) => void }) {
  const title = useId()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<HTMLImageElement>()
  const [zoom, setZoom] = useState(1)
  const [horizontal, setHorizontal] = useState(50)
  const [vertical, setVertical] = useState(50)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const url = URL.createObjectURL(source)
    const image = new Image()
    let active = true
    image.src = url
    void image.decode().then(
      () => {
        if (!active) return
        if (image.naturalWidth && image.naturalHeight) setImage(image)
        else setError('圖片的寬度與高度必須大於 0')
      },
      () => {
        if (active) setError('無法讀取這張圖片')
      },
    )
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [source])

  const side = image ? Math.min(image.naturalWidth, image.naturalHeight) / zoom : 0

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context || !image || !side) return
    const left = ((image.naturalWidth - side) * horizontal) / 100
    const top = ((image.naturalHeight - side) * vertical) / 100
    context.clearRect(0, 0, outputSize, outputSize)
    context.drawImage(image, left, top, side, side, 0, 0, outputSize, outputSize)
  }, [image, side, horizontal, vertical])

  function apply() {
    const rendered = canvas.current
    if (!rendered || !side || saving) return
    setError('')
    setSaving(true)
    rendered.toBlob((blob) => {
      if (canvas.current !== rendered) return
      setSaving(false)
      if (!blob) {
        setError('無法儲存裁切結果，請再試一次')
        return
      }
      const name = source.name.replace(/\.[^.]+$/, '')
      onApply(new File([blob], `${name}-avatar.png`, { type: 'image/png' }))
    }, 'image/png')
  }

  return (
    <section aria-labelledby={title} className="flex flex-col gap-3 rounded-lg border border-line bg-paper-soft p-3">
      <h3 id={title} className="text-sm font-bold">
        裁切群組頭貼
      </h3>
      <div className="flex flex-wrap items-center gap-4">
        <canvas
          ref={canvas}
          width={outputSize}
          height={outputSize}
          role="img"
          aria-label="裁切範圍預覽"
          className="size-28 shrink-0 rounded-full border border-line bg-paper"
        />
        <div className="flex min-w-0 flex-1 basis-36 flex-col gap-2">
          <label className="grid gap-1 text-xs">
            縮放
            <input
              type="range"
              min={1}
              max={4}
              step={0.05}
              value={zoom}
              onChange={(event) => setZoom(event.target.valueAsNumber)}
              className="w-full accent-ink"
            />
          </label>
          <label className="grid gap-1 text-xs">
            左右位置
            <input
              type="range"
              min={0}
              max={100}
              value={horizontal}
              disabled={!image || image.naturalWidth <= side}
              onChange={(event) => setHorizontal(event.target.valueAsNumber)}
              className="w-full accent-ink"
            />
          </label>
          <label className="grid gap-1 text-xs">
            上下位置
            <input
              type="range"
              min={0}
              max={100}
              value={vertical}
              disabled={!image || image.naturalHeight <= side}
              onChange={(event) => setVertical(event.target.valueAsNumber)}
              className="w-full accent-ink"
            />
          </label>
        </div>
      </div>
      {error && <FieldError>{error}</FieldError>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          取消裁切
        </Button>
        <Button onClick={apply} disabled={!side || saving}>
          套用裁切
        </Button>
      </div>
    </section>
  )
}
