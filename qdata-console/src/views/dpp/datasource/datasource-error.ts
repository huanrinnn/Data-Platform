/**
 * 数据源保存失败的原因翻译。
 * 实测后端文案常常与真实原因不符（例如密码只有 1 位时报"必须包含username、password"），
 * 这里按实测规律给出可操作的解释。
 */
export function describeDatasourceError(error: unknown): string {
  const raw = extractMessage(error)

  if (/必须包含username|username.*password/i.test(raw)) {
    return '账号或密码不合法：密码至少 2 位且不能只填空格（后端对缺失字段的报错文案有误导性）。'
  }
  if (/same name|名称.*已存在|datasource\.name\.duplicate/i.test(raw)) {
    return '当前项目下已存在同名数据源。跨项目可以同名，同项目请换一个名称。'
  }
  if (/same connection|相同连接信息|connection information|connection\.duplicate/i.test(raw)) {
    return '当前项目下已存在相同连接信息的数据源（类型 / IP / 端口 / 库名 / SID / 账号一致）。跨项目可以各建一份；同项目请换库名、SID 或账号。'
  }
  if (/test\.failed|连接失败/i.test(raw)) {
    return '连接失败：请检查 IP / 端口 / 库名 / 账号 / 密码，或勾选「跳过连接校验」先保存为停用状态。'
  }
  if (/ConnectException|Connection refused|ECONNREFUSED|Failed to connect|Communications link failure/i.test(raw)) {
    return '连接目标库失败：请检查 IP / 端口 / 账号密码，或勾选「跳过连接校验」先保存为停用状态。'
  }
  if (/Unknown database|Access denied/i.test(raw)) {
    return `数据库拒绝连接：${raw}`
  }
  return raw || '保存失败'
}

function extractMessage(error: unknown): string {
  if (!error) return ''
  if (typeof error === 'string') return error
  const err = error as { message?: string; response?: { data?: { msg?: string } } }
  return err.response?.data?.msg || err.message || ''
}
