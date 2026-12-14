export const taskPaths = {
  home: '/tasks',
  pendingReview: '/tasks?review=pending',
  details(id: string, ownTask = false) {
    const params = new URLSearchParams({ task: id })
    if (ownTask) params.set('view', 'mine')
    return `/tasks?${params}`
  },
}
