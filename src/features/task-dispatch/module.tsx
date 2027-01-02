import type { FeatureModule } from '../../app/featureModules'
import { TaskReviewsProvider } from './TaskReviewsProvider'
import { useTaskReviews } from './taskReviewsContext'
import { TaskDispatchPage } from './TaskDispatchPage'

function usePendingCount() {
  const { pendingReviewCount } = useTaskReviews()
  return { '/tasks': pendingReviewCount }
}

export const featureModule: FeatureModule = {
  Provider: TaskReviewsProvider,
  usePendingCount,
  routes: {
    '/tasks': { element: <TaskDispatchPage /> },
  },
}
