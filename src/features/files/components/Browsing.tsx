import { Button } from '../../../components/ui/Button'
import { ContentTabs } from '../../../components/ui/ContentTabs'
import { Select } from '../../../components/ui/Select'
import { departmentLabels, type User } from '../../../types'
import { ALL_CATEGORIES } from '../domain/listing'
import type { AreaType } from '../domain/types'

/** 檔案區頁籤：個人、專案、使用者所屬部門（管理員為「部門檔案區」，可看全部部門） */
export function AreaTabs({ user, value, onChange }: { user: User; value: AreaType; onChange: (area: AreaType) => void }) {
  const tabs: { value: AreaType; label: string }[] = [
    { value: 'personal', label: '個人檔案區' },
    { value: 'project', label: '專案檔案區' },
  ]
  if (user.department) tabs.push({ value: 'department', label: `${departmentLabels[user.department]}檔案區` })
  else if (user.role === 'admin') tabs.push({ value: 'department', label: '部門檔案區' })
  return <ContentTabs label="檔案區" tabs={tabs} value={value} onChange={onChange} />
}

/** 搜尋列（設計稿 1、4）：關鍵字、分類（寬 200）、搜尋；按搜尋或 Enter 才套用；內容區變窄時分類與搜尋換到下一列 */
export function SearchBar({
  keyword,
  category,
  categories,
  onKeywordChange,
  onCategoryChange,
  onSubmit,
}: {
  keyword: string
  category: string
  categories: readonly string[]
  onKeywordChange: (keyword: string) => void
  onCategoryChange: (category: string) => void
  onSubmit: () => void
}) {
  return (
    <form
      role="search"
      className="flex flex-wrap gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <input
        type="search"
        aria-label="搜尋檔名或關鍵字"
        placeholder="搜尋檔名或關鍵字"
        value={keyword}
        onChange={(event) => onKeywordChange(event.target.value)}
        className="h-9 min-w-60 flex-1 rounded border border-line bg-white px-3 text-[15px] text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none"
      />
      <Select
        aria-label="分類"
        value={category}
        onChange={onCategoryChange}
        options={[{ value: ALL_CATEGORIES, label: '全部分類' }, ...categories.map((value) => ({ value, label: value }))]}
      />
      <Button type="submit" variant="secondary">
        搜尋
      </Button>
    </form>
  )
}
