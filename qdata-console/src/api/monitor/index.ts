import { request } from '@/api/client'
import type { AjaxResult, PageQuery, TableDataInfo } from '@/api/types'

/* ============================== 操作日志 ============================== */

export interface SysOperLog {
  operId?: number
  title?: string
  businessType?: number
  businessTypes?: number[]
  method?: string
  requestMethod?: string
  operatorType?: number
  operName?: string
  deptName?: string
  operUrl?: string
  operIp?: string
  operLocation?: string
  operParam?: string
  jsonResult?: string
  status?: number
  errorMsg?: string
  operTime?: string
  costTime?: number
}

/** GET /monitor/operlog/list */
export function listOperLog(
  query: PageQuery & {
    title?: string
    operName?: string
    operIp?: string
    businessType?: number
    status?: number
  },
) {
  return request.get<TableDataInfo<SysOperLog>>('/monitor/operlog/list', query)
}

/** DELETE /monitor/operlog/{operIds} */
export function deleteOperLog(operIds: number | number[]) {
  const ids = Array.isArray(operIds) ? operIds.join(',') : operIds
  return request.delete<AjaxResult>(`/monitor/operlog/${ids}`)
}

/** DELETE /monitor/operlog/clean — wipes the whole table, confirm first */
export function cleanOperLog() {
  return request.delete<AjaxResult>('/monitor/operlog/clean')
}

/* ============================== 登录日志 ============================== */

export interface SysLogininfor {
  infoId?: number
  userName?: string
  status?: string
  ipaddr?: string
  loginLocation?: string
  browser?: string
  os?: string
  msg?: string
  loginTime?: string
}

/** GET /monitor/logininfor/list */
export function listLoginLog(
  query: PageQuery & { userName?: string; ipaddr?: string; status?: string },
) {
  return request.get<TableDataInfo<SysLogininfor>>('/monitor/logininfor/list', query)
}

/** DELETE /monitor/logininfor/{infoIds} */
export function deleteLoginLog(infoIds: number | number[]) {
  const ids = Array.isArray(infoIds) ? infoIds.join(',') : infoIds
  return request.delete<AjaxResult>(`/monitor/logininfor/${ids}`)
}

/** DELETE /monitor/logininfor/clean */
export function cleanLoginLog() {
  return request.delete<AjaxResult>('/monitor/logininfor/clean')
}

/** GET /monitor/logininfor/unlock/{userName} — clears the password error counter */
export function unlockAccount(userName: string) {
  return request.get<AjaxResult>(`/monitor/logininfor/unlock/${encodeURIComponent(userName)}`)
}

/* ============================== 在线用户 ============================== */

export interface SysUserOnline {
  tokenId?: string
  deptName?: string
  userName?: string
  ipaddr?: string
  loginLocation?: string
  browser?: string
  os?: string
  /** epoch millis, NOT a formatted string — format on the client */
  loginTime?: number
}

/**
 * GET /monitor/online/list
 * Wrapped in TableDataInfo but the backend scans Redis and filters in memory,
 * so pageNum/pageSize have no effect. Treat as a full snapshot.
 */
export function listOnlineUser(query?: { ipaddr?: string; userName?: string }) {
  return request.get<TableDataInfo<SysUserOnline>>('/monitor/online/list', query)
}

/** DELETE /monitor/online/{tokenId} */
export function forceLogout(tokenId: string) {
  return request.delete<AjaxResult>(`/monitor/online/${encodeURIComponent(tokenId)}`)
}

/* ============================== 服务监控 ============================== */

export interface ServerCpu {
  cpuNum?: number
  used?: number
  sys?: number
  free?: number
}

export interface ServerMem {
  total?: number
  used?: number
  free?: number
  usage?: number
}

export interface ServerJvm {
  total?: number
  used?: number
  free?: number
  version?: string
  home?: string
  runTime?: string
  startTime?: string
}

export interface ServerSys {
  computerName?: string
  computerIp?: string
  osName?: string
  osArch?: string
  userDir?: string
}

export interface ServerFile {
  dirName?: string
  sysTypeName?: string
  typeName?: string
  total?: string
  free?: string
  used?: string
  usage?: number
}

export interface ServerInfo {
  cpu?: ServerCpu
  mem?: ServerMem
  jvm?: ServerJvm
  sys?: ServerSys
  sysFiles?: ServerFile[]
}

/** GET /monitor/server */
export function getServerInfo() {
  return request.get<AjaxResult<ServerInfo>>('/monitor/server')
}

/* ============================== 缓存监控 ============================== */

export interface SysCache {
  cacheName?: string
  cacheKey?: string
  cacheValue?: string
  remark?: string
}

export interface CacheOverview {
  info?: Record<string, string>
  dbSize?: number
  commandStats?: Array<{ name: string; value: string }>
}

/** GET /monitor/cache */
export function getCacheOverview() {
  return request.get<AjaxResult<CacheOverview>>('/monitor/cache')
}

/** GET /monitor/cache/getNames — 7 fixed cache categories (name + remark only) */
export function listCacheNames() {
  return request.get<AjaxResult<SysCache[]>>('/monitor/cache/getNames')
}

/** GET /monitor/cache/getKeys/{cacheName} — returns FULL keys including prefix */
export function listCacheKeys(cacheName: string) {
  return request.get<AjaxResult<string[]>>(`/monitor/cache/getKeys/${encodeURIComponent(cacheName)}`)
}

/** GET /monitor/cache/getValue/{cacheName}/{cacheKey} — cacheKey must be the full key */
export function getCacheValue(cacheName: string, cacheKey: string) {
  return request.get<AjaxResult<SysCache>>(
    `/monitor/cache/getValue/${encodeURIComponent(cacheName)}/${encodeURIComponent(cacheKey)}`,
  )
}

/** DELETE /monitor/cache/clearCacheName/{cacheName} */
export function clearCacheName(cacheName: string) {
  return request.delete<AjaxResult>(`/monitor/cache/clearCacheName/${encodeURIComponent(cacheName)}`)
}

/** DELETE /monitor/cache/clearCacheKey/{cacheKey} */
export function clearCacheKey(cacheKey: string) {
  return request.delete<AjaxResult>(`/monitor/cache/clearCacheKey/${encodeURIComponent(cacheKey)}`)
}

/** DELETE /monitor/cache/clearCacheAll — high risk: keys("*") then delete */
export function clearCacheAll() {
  return request.delete<AjaxResult>('/monitor/cache/clearCacheAll')
}

/* ============================== 定时任务（qdata-quartz） ============================== */

export interface SysJob {
  jobId?: number
  jobName?: string
  jobGroup?: string
  invokeTarget?: string
  cronExpression?: string
  misfirePolicy?: string
  concurrent?: string
  status?: string
  createTime?: string
  remark?: string
}

export interface SysJobLog {
  jobLogId?: number
  jobName?: string
  jobGroup?: string
  invokeTarget?: string
  jobMessage?: string
  status?: string
  exceptionInfo?: string
  startTime?: string
  stopTime?: string
}

/** GET /monitor/job/list */
export function listJob(query: PageQuery & { jobName?: string; jobGroup?: string; status?: string }) {
  return request.get<TableDataInfo<SysJob>>('/monitor/job/list', query)
}

/** GET /monitor/job/{jobId} */
export function getJob(jobId: number) {
  return request.get<AjaxResult<SysJob>>(`/monitor/job/${jobId}`)
}

/** POST /monitor/job */
export function addJob(data: SysJob) {
  return request.post<AjaxResult>('/monitor/job', data)
}

/** PUT /monitor/job */
export function updateJob(data: SysJob) {
  return request.put<AjaxResult>('/monitor/job', data)
}

/** PUT /monitor/job/changeStatus — body { jobId, status } */
export function changeJobStatus(jobId: number, status: string) {
  return request.put<AjaxResult>('/monitor/job/changeStatus', { jobId, status })
}

/** PUT /monitor/job/run — body { jobId, jobGroup } */
export function runJobOnce(jobId: number, jobGroup: string) {
  return request.put<AjaxResult>('/monitor/job/run', { jobId, jobGroup })
}

/** DELETE /monitor/job/{jobIds} */
export function deleteJob(jobIds: number | number[]) {
  const ids = Array.isArray(jobIds) ? jobIds.join(',') : jobIds
  return request.delete<AjaxResult>(`/monitor/job/${ids}`)
}

/** GET /monitor/jobLog/list */
export function listJobLog(
  query: PageQuery & { jobName?: string; jobGroup?: string; status?: string },
) {
  return request.get<TableDataInfo<SysJobLog>>('/monitor/jobLog/list', query)
}

/** DELETE /monitor/jobLog/{jobLogIds} */
export function deleteJobLog(jobLogIds: number | number[]) {
  const ids = Array.isArray(jobLogIds) ? jobLogIds.join(',') : jobLogIds
  return request.delete<AjaxResult>(`/monitor/jobLog/${ids}`)
}

/** DELETE /monitor/jobLog/clean */
export function cleanJobLog() {
  return request.delete<AjaxResult>('/monitor/jobLog/clean')
}
