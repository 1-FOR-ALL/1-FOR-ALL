import type { FeatureModule } from '../../app/featureModules'
import { TaskReviewsProvider } from './TaskReviewsProvider'
import { useTaskReviews } from './taskReviewsContext'
import { TaskDispatchPage } from './TaskDispatchPage'

function usePendingCount() {
  const { pendingReviews } = useTaskReviews()
  return { '/tasks': pendingReviews.length }
}

export const featureModule: FeatureModule = {
  Provider: TaskReviewsProvider,
  usePendingCount,
  routes: {
    '/tasks': { element: <TaskDispatchPage /> },
  },
}
