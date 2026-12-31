import { CircleCheck } from 'lucide-react'
import { Button } from '../../../components/ui/Button'
import { TextArea } from '../../../components/ui/TextArea'
import { TextField } from '../../../components/ui/TextField'
import { docTemplates } from '../domain/docs'
import type { DocTemplate } from '../domain/types'
import type { DocumentInput } from '../store/actions'
import { PageHeader } from './ui'

/** 模板卡片（設計稿 2）：4 欄，內容區變窄時每張至少 144px、自動換列；選中時 2px ink 框與右上勾選 */
export function TemplateCards({ value, onChange }: { value: DocTemplate; onChange: (template: DocTemplate) => void }) {
  return (
    <div role="radiogroup" aria-label="文件模板" className="grid grid-cols-[repeat(auto-fit,minmax(144px,1fr))] gap-6">
      {docTemplates.map((template) => {
        const selected = template.id === value
        return (
          <button
            key={template.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(template.id)}
            className={`flex flex-col gap-4 rounded-lg bg-white p-4 text-left ${selected ? 'border-2 border-ink' : 'border border-line hover:border-ink-3'}`}
          >
            <span className="relative flex h-43 flex-col gap-2.5 rounded bg-paper-soft p-4">
              {template.id !== 'blank' &&
                ['w-20', 'w-full', 'w-full', 'w-20', 'w-full', 'w-full'].map((width, index) => (
                  <span key={index} className={`h-1 rounded ${width} ${index % 3 === 0 ? 'bg-ink-3' : 'bg-line'}`} />
                ))}
              {selected && <CircleCheck className="absolute top-3 right-3 size-6 fill-ink text-white" strokeWidth={2} aria-hidden="true" />}
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-[16px] leading-6 font-bold text-ink">{template.label}</span>
              <span className="text-[13px] leading-5 text-ink-2">{template.description}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** 填寫文件（設計稿 2-1）：主題名稱、日期、內文；頁尾左側顯示存放位置 */
export function DocumentForm({
  title,
  step,
  value,
  errors,
  locationText,
  backLabel,
  onBack,
  onChange,
  onSave,
  saving = false,
}: {
  title: string
  /** 「步驟 2／2」；編輯時不顯示 */
  step?: string
  value: DocumentInput
  errors: { title?: string; date?: string; body?: string }
  locationText: string
  backLabel: string
  onBack: () => void
  onChange: (value: DocumentInput) => void
  onSave: () => void
  saving?: boolean
}) {
  return (
    <form
      className="flex min-h-full flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <PageHeader title={title} />
        {step && <span className="text-[15px] leading-6 font-bold text-ink-2">{step}</span>}
      </div>
      {/* 主題名稱占剩下的寬度、日期 240；內容區放不下兩欄時日期換到下一列 */}
      <div className="flex flex-wrap gap-6">
        <TextField
          label="主題名稱 *"
          className="min-w-60 flex-1"
          value={value.title}
          onChange={(event) => onChange({ ...value, title: event.target.value })}
          error={errors.title}
        />
        <TextField
          label="日期 *"
          className="w-60"
          type="date"
          value={value.date}
          onChange={(event) => onChange({ ...value, date: event.target.value })}
          error={errors.date}
        />
      </div>
      <TextArea
        label="內文"
        error={errors.body}
        value={value.body}
        onChange={(event) => onChange({ ...value, body: event.target.value })}
        className="flex-1"
      />
      <div className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-2">
        <p className="text-[13px] leading-5 text-ink-2">存放位置：{locationText}</p>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={onBack} disabled={saving}>
            {backLabel}
          </Button>
          <Button type="submit" disabled={saving}>
            儲存
          </Button>
        </div>
      </div>
    </form>
  )
}
