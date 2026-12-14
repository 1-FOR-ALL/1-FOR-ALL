export const taskPaths = {
  home: '/tasks',
  pendingReview: '/tasks?review=pending',
  details(id: string) {
    return `/tasks?${new URLSearchParams({ task: id })}`
  },
}
