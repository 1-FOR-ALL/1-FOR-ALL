export function AttendanceSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-6 py-5">
      <p className="text-sm text-ink-2">{label}</p>
      <p className="font-mono tabular-nums mt-2 text-[28px] leading-[38px] font-bold">{value}</p>
    </div>
  )
}
