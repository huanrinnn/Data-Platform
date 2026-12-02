import { request } from '@/api/client'
import type { AjaxResult } from '@/api/types'

/** 任务类目 / 数据开发类目 / 基础配置各类目共用的实体（后端各表结构一致） */
export interface CatNode {
  id?: number
  projectId?: number
  projectCode?: string
  name?: string
  parentId?: number
  sortOrder?: number
  code?: string
  description?: string
  validFlag?: boolean
  delFlag?: boolean
  createBy?: string
  createTime?: string
  updateBy?: string
  updateTime?: string
  remark?: string
  children?: CatNode[]
}

/**
 * 类目接口的形状。
 *
 * 后端只有两类：
 *  - 任务类目（`/att/taskCat`、`/att/dataDevCat`）：多出"名称查重 / 是否被任务占用 / 任务数"
 *  - 基础配置类目（`/att/cleanCat` 等 6 个）：只有基础 CRUD
 * 所以后三个方法都是可选的，页面按能力降级（没有就不做查重、不探测占用）。
 */
export interface CatApi {
  /** 列表：返回 AjaxResult.data = 扁平数组（不分页） */
  list: () => Promise<AjaxResult<CatNode[]>>
  get: (id: number) => Promise<AjaxResult<CatNode>>
  add: (data: CatNode) => Promise<AjaxResult>
  update: (data: CatNode) => Promise<AjaxResult>
  remove: (ids: number | number[]) => Promise<AjaxResult>
  /** 名称查重：?name=&id=（仅任务类目提供） */
  nameUsed?: (name: string, id?: number) => Promise<AjaxResult<boolean>>
  /** 该类目下是否已有任务（仅任务类目提供） */
  hasTask?: (id: number) => Promise<AjaxResult<boolean>>
  /** 该类目下的任务数量（仅任务类目提供） */
  taskCount?: (id: number) => Promise<AjaxResult<number>>
}

function baseCrud(base: string): CatApi {
  return {
    list: () => request.get<AjaxResult<CatNode[]>>(`${base}/list`),
    get: (id) => request.get<AjaxResult<CatNode>>(`${base}/${id}`),
    add: (data) => request.post<AjaxResult>(base, data),
    update: (data) => request.put<AjaxResult>(base, data),
    remove: (ids) => {
      const value = Array.isArray(ids) ? ids.join(',') : ids
      return request.delete<AjaxResult>(`${base}/${value}`)
    },
  }
}

function buildTaskCatApi(base: string, hasTaskPath: string, countPath: string): CatApi {
  return {
    ...baseCrud(base),
    nameUsed: (name, id) =>
      request.get<AjaxResult<boolean>>(`${base}/nameUsed`, { name, id }, { headers: { hideErrorMessage: true } }),
    hasTask: (id) => request.get<AjaxResult<boolean>>(`${base}/${hasTaskPath}/${id}`),
    taskCount: (id) => request.get<AjaxResult<number>>(`${base}/${countPath}/${id}`),
  }
}

/** 集成任务类目 /att/taskCat */
export const taskCatApi = buildTaskCatApi('/att/taskCat', 'hasIntegrationTask', 'integrationTaskCount')

/** 数据开发类目 /att/dataDevCat */
export const dataDevCatApi = buildTaskCatApi('/att/dataDevCat', 'hasDataDevelopmentTask', 'dataDevelopmentTaskCount')

// ---- 基础配置 → 类目管理（只有基础 CRUD，没有查重/占用探测） ----

/** 清洗规则类目 /att/cleanCat */
export const cleanCatApi = baseCrud('/att/cleanCat')

/** 逻辑模型类目 /att/modelCat */
export const modelCatApi = baseCrud('/att/modelCat')

/** 数据资产类目 /att/assetCat */
export const assetCatApi = baseCrud('/att/assetCat')

/** 标准数据元类目 /att/dataElemCat */
export const dataElemCatApi = baseCrud('/att/dataElemCat')

/** 数据质量类目 /att/qualityCat */
export const qualityCatApi = baseCrud('/att/qualityCat')

/** 标签类目 /att/tagCat */
export const tagCatApi = baseCrud('/att/tagCat')

/** 数据服务类目 /att/apiCat */
export const apiCatApi = baseCrud('/att/apiCat')
