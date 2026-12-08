import { departmentEmployees, departmentProjects, findTaskUser } from './directory.ts'
import type { Task, TaskSnapshot } from './model.ts'

export function managerDepartment(actorId: number) {
  const actor = findTaskUser(actorId)
  return actor?.role === 'manager' ? actor.department : null
}

export function employeeTask(task: Task, actorId: number) {
  const actor = findTaskUser(actorId)
  return actor?.role === 'employee' && task.department === actor.department && task.assigneeId === actor.id
}

function employeeView(task: Task): Task {
  return { ...task, submissions: task.submissions.filter((submission) => submission.assigneeId === task.assigneeId) }
}

export function taskForActor(snapshot: TaskSnapshot, actorId: number, id: string): Task | undefined {
  const task = snapshot.tasks.find((candidate) => candidate.id === id)
  if (!task) return undefined
  if (managerDepartment(actorId) === task.department) return task
  return employeeTask(task, actorId) ? employeeView(task) : undefined
}

export function taskWorkspace(snapshot: TaskSnapshot, actorId: number) {
  const department = managerDepartment(actorId)
  if (department) {
    return {
      role: 'manager' as const,
      department,
      tasks: snapshot.tasks.filter((task) => task.department === department),
      employees: departmentEmployees(department),
      projects: departmentProjects(department),
    }
  }
  if (findTaskUser(actorId)?.role === 'employee') {
    return {
      role: 'employee' as const,
      tasks: snapshot.tasks.filter((task) => employeeTask(task, actorId)).map(employeeView),
    }
  }
  return { role: 'admin' as const, tasks: [] }
}

export type TaskWorkspace = ReturnType<typeof taskWorkspace>
