import { departmentEmployees, departmentProjects, findTaskUser } from './directory.ts'
import type { Task, TaskSnapshot } from './model.ts'

export function managerDepartment(actorId: number) {
  const actor = findTaskUser(actorId)
  return actor?.role === 'manager' ? actor.department : null
}

/** 這筆任務指派給這個人（員工、主管或管理員）。不比對部門：專案任務可以指派給專案裡其他部門的成員 */
export function assignedTask(task: Task, actorId: number) {
  return task.assigneeId === actorId && (Boolean(task.remote) || findTaskUser(actorId) !== undefined)
}

function employeeView(task: Task): Task {
  return { ...task, submissions: task.submissions.filter((submission) => submission.assigneeId === task.assigneeId) }
}

/** 專案成員看別人的任務：看得到任務本身和狀態，看不到對方提交的成果、審核意見和退回原因 */
export function peerView(task: Task): Task {
  return { ...task, submissions: [], returnReason: null }
}

export function taskForActor(snapshot: TaskSnapshot, actorId: number, id: string): Task | undefined {
  const task = snapshot.tasks.find((candidate) => candidate.id === id)
  if (!task) return undefined
  if (snapshot.actor) return snapshot.actor.id === actorId ? task : undefined
  if (managerDepartment(actorId) === task.department || findTaskUser(actorId)?.role === 'admin') return task
  return assignedTask(task, actorId) ? employeeView(task) : undefined
}

/**
 * 使用者在任務派發看得到的任務，分成兩組：
 * tasks——主管是「任務管理」（自己部門的任務；能不能異動每一筆另外用 canManageTask 判斷），員工是指派給自己的任務，
 * 管理員是「所有任務」（全公司每個部門的任務，只能檢視）；
 * mine——「我的任務」：指派給自己的任務，不論任務屬於哪個部門，只能做負責人的操作。
 */
export function taskWorkspace(snapshot: TaskSnapshot, actorId: number) {
  const actor = snapshot.actor ?? findTaskUser(actorId)
  const department = actor?.role === 'manager' ? actor.department : null
  const mine = snapshot.tasks.filter((task) => assignedTask(task, actorId)).map(employeeView)
  if (department) {
    return {
      role: 'manager' as const,
      department,
      tasks: snapshot.tasks.filter((task) => task.department === department || task.remote?.canManage),
      mine,
      options: snapshot.options,
      employees: snapshot.actor ? (snapshot.options?.employees ?? []) : departmentEmployees(department),
      projects: snapshot.actor ? (snapshot.options?.projects ?? []) : departmentProjects(department),
    }
  }
  if (actor?.role === 'employee') return { role: 'employee' as const, tasks: mine, mine }
  // 查不到的使用者也落在這裡，什麼都看不到
  return { role: 'admin' as const, tasks: actor?.role === 'admin' ? snapshot.tasks : [], mine }
}

export type TaskWorkspace = ReturnType<typeof taskWorkspace>
