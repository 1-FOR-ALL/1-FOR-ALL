import type { NavDot } from '../../types'

/** Tailwind 需要完整的 class 字串才能產生樣式，所以不能用字串拼接 */
export const dotClasses: Record<NavDot, string> = {
  'teal-200': 'bg-teal-200',
  'teal-300': 'bg-teal-300',
  'yellow-200': 'bg-yellow-200',
  'yellow-300': 'bg-yellow-300',
}
