import { listUser } from '@/api/system/user'

export interface AssigneeOption {
  label: string
  value: string
}

/**
 * 加载「负责人」下拉候选。
 *
 * 为什么要容错：`/system/user/list` 需要 `system:user:list` 权限，
 * 而「项目管理员」这类业务角色通常没有该权限（实测 role_key=gly 未分配）。
 * 之前抽屉里直接 await，403 会冒成"接口异常"的报错，导致非管理员**根本没法新建任务**。
 *
 * 策略：有权限就列出全部用户；没权限就只用当前登录人，绝不因为这件事阻断新建。
 */
export async function loadAssigneeOptions(
  currentUser?: { userId?: number | string | null; nickName?: string; userName?: string },
): Promise<AssigneeOption[]> {
  try {
    const res = await listUser({ pageNum: 1, pageSize: 200, status: '0' })
    const rows = res.rows || []
    if (rows.length) {
      return rows
        .filter((u) => u.userId != null)
        .map((u) => ({
          label: `${u.nickName || u.userName}${u.userName && u.nickName ? `（${u.userName}）` : ''}`,
          value: String(u.userId),
        }))
    }
  } catch {
    // 无 system:user:list 权限：静默降级，不当成错误
  }
  if (currentUser?.userId != null) {
    return [
      {
        label: `${currentUser.nickName || currentUser.userName || '当前用户'}（本人）`,
        value: String(currentUser.userId),
      },
    ]
  }
  return []
}
