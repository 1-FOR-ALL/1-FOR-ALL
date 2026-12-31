import { departmentLabels, type Department } from '../../types.ts'

/** 人員的查詢（姓名、部門、可以邀請的人）在 people.ts；這裡留下原本的匯出，並放部門的選項 */
export { findUser, userDepartmentLabel, userName } from './people.ts'

export const departmentOptions = (Object.keys(departmentLabels) as Department[]).map((value) => ({ value, label: departmentLabels[value] }))
