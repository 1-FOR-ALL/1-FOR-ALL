import { projectPath } from './api.ts'

export const PROJECTS_PATH = '/projects'
export const HISTORY_PATH = `${PROJECTS_PATH}/history`

export type ProjectSection = 'tasks' | 'files' | 'settings' | 'members'

export function projectSectionPath(id: string, section: ProjectSection): string {
  return `${projectPath(id)}/${section}`
}
