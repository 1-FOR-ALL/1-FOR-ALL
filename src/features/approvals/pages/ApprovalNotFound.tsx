import { Link } from 'react-router'
import { approvalPaths } from '../routes'

/** 申請 id 不存在時顯示 */
export function ApprovalNotFound() {
  return (
    <section className="p-8">
      <h1 className="text-[28px] font-black text-ink">找不到此申請</h1>
      <p className="mt-2 text-[15px] text-ink-2">這筆申請可能已不存在，或網址不正確。</p>
      <Link to={approvalPaths.home} className="mt-4 inline-block font-bold text-teal-600 hover:underline">
        回到文件簽核首頁
      </Link>
    </section>
  )
}
