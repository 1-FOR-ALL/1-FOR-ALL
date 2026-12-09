export function PersonAvatar({ name, className = '' }: { name: string; className?: string }) {
  return (
    <span
      className={`flex size-9 shrink-0 items-center justify-center rounded-full bg-yellow-200 text-[15px] font-bold text-ink ${className}`}
      aria-hidden="true"
    >
      {name.charAt(0)}
    </span>
  )
}
