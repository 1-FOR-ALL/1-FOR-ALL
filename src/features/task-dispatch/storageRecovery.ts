import { createContext } from 'react'

export const TaskStorageRecovery = createContext<{ message: string; reload?: () => void } | null>(null)
