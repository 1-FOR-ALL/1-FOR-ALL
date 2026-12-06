import { FileText } from 'lucide-react'
import { Select } from '../../../components/ui/Select'
import { TextField } from '../../../components/ui/TextField'
import { formatSize } from '../domain/format'
import type { StorageLocation } from '../domain/locations'
import { UPLOAD_CATEGORIES, VERSION_HINT, type UploadForm, type UploadFormErrors } from '../domain/upload'

/** 填寫文件資訊的檔案卡（設計稿 3-1）：第一列檔案名稱與存放位置，第二列分類、版本號、日期 */
export function UploadCard({
  index,
  total,
  file,
  form,
  errors,
  locations,
  onChange,
}: {
  index: number
  total: number
  file: File
  form: UploadForm
  errors: UploadFormErrors
  locations: readonly StorageLocation[]
  onChange: (form: UploadForm) => void
}) {
  const set = (patch: Partial<UploadForm>) => onChange({ ...form, ...patch })

  return (
    <section aria-label={`檔案 ${index}／${total}`} className="flex flex-col gap-4 rounded-lg border border-line bg-white p-5">
      <div className="flex items-center justify-between gap-4">
        <h2 className="flex min-w-0 items-center gap-3 text-[15px] leading-6">
          <span className="shrink-0 text-[13px] font-bold text-ink-2">
            檔案 {index}／{total}
          </span>
          <FileText className="size-4 shrink-0 text-ink-2" strokeWidth={1.5} aria-hidden="true" />
          <span className="truncate font-bold text-ink">{file.name}</span>
        </h2>
        <span className="shrink-0 font-mono text-[13px] font-medium text-ink-2">{formatSize(file.size)}</span>
      </div>
      <div className="grid grid-cols-2 gap-6">
        <TextField label="檔案名稱 *" value={form.name} onChange={(event) => set({ name: event.target.value })} error={errors.name} />
        <Select
          label="存放位置 *"
          className="w-full"
          value={form.locationKey}
          onChange={(locationKey) => set({ locationKey })}
          options={locations.map((location) => ({ value: location.key, label: location.label }))}
          error={errors.locationKey}
        />
      </div>
      <div className="grid grid-cols-3 gap-6">
        <Select
          label="分類 *"
          className="w-full"
          value={form.category}
          onChange={(category) => set({ category })}
          options={UPLOAD_CATEGORIES.map((category) => ({ value: category, label: category }))}
          error={errors.category}
        />
        <TextField
          label="版本號 *"
          value={form.version}
          onChange={(event) => set({ version: event.target.value })}
          error={errors.version}
          hint={VERSION_HINT}
        />
        <TextField
          label="日期 *"
          type="date"
          value={form.date}
          onChange={(event) => set({ date: event.target.value })}
          error={errors.date}
        />
      </div>
    </section>
  )
}
