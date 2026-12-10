/** Penpot 18–20：依部門勾選、直接搜尋與確認參與者。名單僅供展示。 */
import { useRef, useState } from 'react'
import { Checkbox } from '../../../components/ui/Checkbox'
import { DEMO_DEPARTMENTS } from '../data/mockEvents'
import { mockUsers } from '../../../mocks/users'
import { departmentLabels, roleLabels } from '../../../types'

// 沿用共用測試身分，並為 Email 搜尋提供示範地址。
const MEMBERS = mockUsers.map((user) => ({
  ...user,
  id: `E${1000 + user.id}`,
  department: user.department ? departmentLabels[user.department] : null,
  email: `employee-${user.id}@example.com`,
}))

// 確認前保留本頁的勾選草稿，取消時由表單保留原名單。
export function CalendarParticipantPicker({
  department,
  selected,
  onConfirm,
  onCancel,
}: {
  department: string
  selected: string[]
  onConfirm: (names: string[], group: string) => void
  onCancel: () => void
}) {
  const [group, setGroup] = useState(department)
  const [query, setQuery] = useState('')
  const searchField = useRef<HTMLInputElement>(null)
  const [picked, setPicked] = useState(selected)
  const keyword = query.trim().toLowerCase()
  const groupMembers = MEMBERS.filter((member) => member.department === group)
  const results = keyword
    ? MEMBERS.filter((member) => [member.name, member.id, member.email].some((value) => value.toLowerCase().includes(keyword)))
    : []
  const allSelected = groupMembers.every(({ name }) => picked.includes(name))

  // 單筆切換，可從搜尋清單、部門表格或已選清單操作。
  function toggle(name: string) {
    setPicked((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]))
  }

  // 只調整目前部門，保留從其他部門加進來的成員。
  function toggleDepartment() {
    const names = groupMembers.map(({ name }) => name)
    setPicked((current) => (allSelected ? current.filter((name) => !names.includes(name)) : [...new Set([...current, ...names])]))
  }

  return (
    <section
      className="participant-picker"
      aria-label="選擇參與者"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel()
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'search') event.preventDefault()
      }}
    >
      <div className="participant-search">
        <label>
          直接搜尋
          <input
            ref={searchField}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="輸入姓名、員工編號或 Email"
            autoFocus
          />
        </label>
        {keyword && (
          <div className="participant-results" aria-label="直接搜尋結果">
            {results.length ? (
              results.map((member) => (
                <button
                  type="button"
                  key={member.id}
                  disabled={picked.includes(member.name)}
                  onClick={() => {
                    toggle(member.name)
                    setQuery('')
                    searchField.current?.focus()
                  }}
                >
                  <span className="participant-result-details">
                    <span>
                      <strong>{member.name}</strong> <code>{member.id}</code>
                    </span>
                    <small>
                      {member.department ?? roleLabels[member.role]} ｜ {member.email}
                    </small>
                  </span>
                  {picked.includes(member.name) && <small className="participant-result-status">已選</small>}
                </button>
              ))
            ) : (
              <p role="status">找不到符合的員工</p>
            )}
          </div>
        )}
      </div>
      <div className="participant-filters">
        <label>
          依部門挑選
          <select value={group} onChange={(event) => setGroup(event.target.value)}>
            {DEMO_DEPARTMENTS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={toggleDepartment}>
          {allSelected ? '取消全選' : '全選本部門'}
        </button>
      </div>
      <div className="participant-columns">
        <table aria-label="部門成員">
          <thead>
            <tr>
              <th scope="col">姓名</th>
              <th scope="col">Email</th>
            </tr>
          </thead>
          <tbody>
            {groupMembers.map((member) => (
              <tr key={member.id}>
                <td>
                  <Checkbox
                    className="whitespace-nowrap [&>input]:shrink-0"
                    checked={picked.includes(member.name)}
                    onChange={() => toggle(member.name)}
                  >
                    {member.name}
                  </Checkbox>
                </td>
                <td>{member.email}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <section aria-label="已選成員" className="participants-picked">
          <h2 aria-live="polite">已選成員（{picked.length}）</h2>
          {picked.length ? (
            <ul>
              {picked.map((name) => (
                <li key={name}>
                  {name}
                  <button type="button" aria-label={`移除 ${name}`} onClick={() => toggle(name)}>
                    移除
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>尚未選擇成員</p>
          )}
        </section>
      </div>
      <footer className="participant-footer">
        <button type="button" onClick={onCancel}>
          取消選擇
        </button>
        <button type="button" className="event-form-primary" onClick={() => onConfirm(picked, group)}>
          確認參與者
        </button>
      </footer>
    </section>
  )
}
