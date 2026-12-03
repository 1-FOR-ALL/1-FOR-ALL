import { describe, expect, it } from 'vitest'
import { navItems } from '../config/navItems'
import { getActiveNavPath } from './navigation'

describe('Sidebar highlight on sub-paths', () => {
  it.each([
    ['/', '/'],
    ['/announcements', '/announcements'],
    ['/announcements/manage', '/announcements/manage'],
    ['/approvals', '/approvals'],
    ['/approvals/', '/approvals'],
    ['/approvals/new', '/approvals'],
    ['/approvals/review/r1', '/approvals'],
    ['/approvalsx', null],
    ['/nope', null],
    ['/account', null],
  ])('%s → %s', (pathname, expected) => {
    expect(getActiveNavPath(navItems, pathname)).toBe(expected)
  })
})
