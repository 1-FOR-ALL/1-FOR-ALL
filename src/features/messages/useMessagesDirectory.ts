import { useMemo, useSyncExternalStore } from 'react'
import { getAccountStore, type AccountStore } from '../account/data/accountStore'
import { mockUsers } from '../../mocks/users'
import { departmentLabels } from '../../types'
import type { DirectoryContact } from './messagesData'

function createDirectorySnapshot(store: AccountStore) {
  let snapshot: DirectoryContact[] = []
  return () => {
    const profiles = mockUsers.map(({ id }) => store.get(id))
    if (
      snapshot.length === profiles.length &&
      profiles.every(({ email, employeeNo }, index) => email === snapshot[index].email && employeeNo === snapshot[index].employeeNumber)
    ) {
      return snapshot
    }
    snapshot = mockUsers.map(({ id, name, department }, index) => ({
      id,
      name,
      department: department ? departmentLabels[department] : '公司管理',
      email: profiles[index].email,
      employeeNumber: profiles[index].employeeNo,
    }))
    return snapshot
  }
}

export function useMessagesDirectory() {
  const store = getAccountStore()
  const getSnapshot = useMemo(() => createDirectorySnapshot(store), [store])
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot)
}
