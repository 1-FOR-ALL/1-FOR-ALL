/** Penpot 18–20：依部門勾選、直接搜尋與確認參與者。名單僅供展示。 */
import { useState } from 'react'
import { DEMO_DEPARTMENTS } from '../data/mockEvents'

const MEMBERS = [
  { id: 'E1021', name: '林小安', department: '設計部', email: 'xiaoan@example.com' },
  { id: 'E1022', name: '陳怡君', department: '設計部', email: 'yijun@example.com' },
  { id: 'E1023', name: '周子晴', department: '設計部', email: 'ziqing@example.com' },
  { id: 'E1047', name: '王建宏', department: '研發部', email: 'jianhong@example.com' },
  { id: 'E1088', name: '王怡婷', department: '業務部', email: 'yiting@example.com' },
  { id: 'E1001', name: '王小明', department: '業務部', email: 'xiaoming@example.com' },
]

// 確認前保留本頁的勾選草稿，取消時由表單保留原名單。
export function CalendarParticipantPicker({ department, selected, onConfirm, onCancel }: {
  department: string
  selected: string[]
  onConfirm: (names: string[], group: string) => void
  onCancel: () => void
}) {
  const [group, setGroup] = useState(department)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(selected)
  const keyword = query.trim().toLowerCase()
  const groupMembers = MEMBERS.filter((member) => member.department === group)
  const results = keyword ? MEMBERS.filter((member) =>
    [member.name, member.id, member.email].some((value) => value.toLowerCase().includes(keyword)),
  ) : []
  const allSelected = groupMembers.every(({ name }) => picked.includes(name))

  // 單筆切換，可從搜尋清單、部門表格或已選清單操作。
  function toggle(name: string) {
    setPicked((current) => current.includes(name) ? current.filter((item) => item !== name) : [...current, name])
  }

  // 只調整目前部門，保留從其他部門加進來的成員。
  function toggleDepartment() {
    const names = groupMembers.map(({ name }) => name)
    setPicked((current) => allSelected ? current.filter((name) => !names.includes(name)) : [...new Set([...current, ...names])])
  }

  return (
    <section className="participant-picker" aria-label="選擇參與者"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel()
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'search') event.preventDefault()
      }}>
      <div className="participant-search">
        <label>直接搜尋
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="輸入姓名、員工編號或 Email" autoFocus />
        </label>
        {keyword && <div className="participant-results" aria-label="直接搜尋結果">
          {results.length ? results.map((member) => (
            <button type="button" key={member.id} onClick={() => { toggle(member.name); setQuery('') }} aria-pressed={picked.includes(member.name)}>
              {member.name} {member.id}｜{picked.includes(member.name) ? '已選' : member.department}
            </button>
          )) : <p role="status">找不到符合的員工</p>}
        </div>}
      </div>
      <div className="participant-filters">
        <label>依部門挑選
          <select value={group} onChange={(event) => setGroup(event.target.value)}>
            {DEMO_DEPARTMENTS.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <button type="button" onClick={toggleDepartment}>{allSelected ? '取消全選' : '全選本部門'}</button>
      </div>
      <div className="participant-columns">
        <table aria-label="部門成員">
          <thead><tr><th scope="col">姓名</th><th scope="col">Email</th></tr></thead>
          <tbody>{groupMembers.map((member) => (
            <tr key={member.id}><td><label className="participant-check">
              <input type="checkbox" checked={picked.includes(member.name)} onChange={() => toggle(member.name)} />{member.name}
            </label></td><td>{member.email}</td></tr>
          ))}</tbody>
        </table>
        <section aria-label="已選成員" className="participants-picked">
          <h2 aria-live="polite">已選成員（{picked.length}）</h2>
          {picked.length ? <ul>{picked.map((name) => <li key={name}>{name}
            <button type="button" aria-label={`移除 ${name}`} onClick={() => toggle(name)}>移除</button>
          </li>)}</ul> : <p>尚未選擇成員</p>}
        </section>
      </div>
      <footer className="participant-footer">
        <button type="button" onClick={onCancel}>取消選擇</button>
        <button type="button" className="event-form-primary" onClick={() => onConfirm(picked, group)}>確認參與者</button>
      </footer>
    </section>
  )
}
