# 联调实测校正（2026-10-30）

对**运行中的后端**逐接口验证后的结论。凡与 [system-api-spec.md](./system-api-spec.md) 推断冲突处，以本文为准。

- 后端：`http://127.0.0.1:8080`（既有实例，profile=dev）
- Redis：`127.0.0.1:16379`（requirepass，用于读取验证码答案完成自动登录）
- MySQL：`127.0.0.1:3306/qdata`（184 张表）
- 验证方式：`qdata-console/scripts/` 下的三个探针脚本，经 Vite 代理 `/api` 发起，等价于浏览器调用

---

## A.1 `AjaxResult extends HashMap` 导致字段平铺（最易踩的坑）

后端 `AjaxResult extends HashMap`，`AjaxResult.success().put("k", v)` 会产出 `{ code, msg, k }`，**没有 `data` 包裹**。实测确认：

| 接口 | 实测顶层字段 | 原推断 | 前端处理 |
| --- | --- | --- | --- |
| `GET /getInfo` | `msg, code, permissions, roles, user` | `data.{user,roles,permissions}` | `flatPayload()` |
| `GET /system/user/{userId}` | `msg, code, data`，且 **data 就是 SysUser** | `data.{user,roles}` | 直接读 `data` |
| `GET /system/user/authRole/{id}` | `msg, code, user, roles`（无 data） | `data.{user,roles}` | `flatPayload()` |
| `GET /system/role/deptTree/{id}` | `msg, code, depts, checkedKeys`（无 data） | `data.{...}` | `flatPayload()` |
| `GET /system/menu/roleMenuTreeselect/{id}` | `msg, code, checkedKeys, menus`（无 data） | `data.{...}` | `flatPayload()` |
| `GET /system/user/profile` | `data` 就是 SysUser，无 `roleGroup`/`postGroup` | `data.{user,roleGroup,postGroup}` | 直接读 `data`，角色名由 `roles` 派生 |
| `GET /system/config/configKey/{key}` | 值存在时 `data` 为字符串；键不存在时无 `data` | — | 需判空 |

> 统一用 `src/api/types.ts` 的 `flatPayload<T>()` 读取，它对两种形态都安全。

## A.2 树接口返回 `{id,label,children}` 而非实体

- `GET /system/user/deptTree` → `data = [{id,label,children}]`（TreeSelect 节点），**不是 SysDept**。
  实测样例：`{id:875,label:"虚拟应用公司",children:[{id:876,label:"项目研发部"}]}`。
- `GET /system/menu/treeselect` → `data = [{id,label,children}]`，与清单一致。
- `GET /system/role/deptTree/{id}` 的 `depts` 同样按 TreeSelect 处理更稳妥（前端已做双形态兼容）。

## A.3 列表接口的返回形态（实测）

| 接口 | 形态 |
| --- | --- |
| `/system/user/list`、`/system/post/list`、`/system/role/list`、`/system/dict/type/list`、`/system/config/list`、`/system/notice/list`、`/monitor/operlog/list`、`/monitor/logininfor/list`、`/monitor/job/list`、`/monitor/jobLog/list`、`/tool/gen/list`、`/tool/gen/db/list`、`/system/dict/data/list` | `TableDataInfo{ total, rows, code, msg }` |
| `/system/dept/list`、`/system/menu/list`、`/system/dict/data/type/{type}`、`/system/menu/treeselect`、`/system/user/deptTree`、`/system/role/optionselect`、`/system/post/optionselect`、`/monitor/cache/getNames` | `AjaxResult.data = 数组` |
| `/monitor/online/list` | `TableDataInfo`，但**不做 SQL 分页**（实测 total = rows 长度） |

实测数据量：用户 3、角色 9、字典类型 108、菜单 440、操作日志 676、登录日志 271。

行字段补充（前端类型已覆盖，此处留档）：

- `/system/user/list` 行含 `password`、`dept`、`roles[]`、`roleStr`、`roleIds`、`postIds`、`admin`
- `/system/role/list` 行含 `dataScope`、`menuCheckStrictly`、`deptCheckStrictly`、`projectId`、`admin`
- `/system/menu/list` 行含 `parentName`、`component`、`perms`、`isFrame`、`isCache`、`visible`、`children`
- `/system/dict/type/list` 行含 `sysDictData`（通常为 null，仅批量导出时填充）
- `/system/dict/data/type/{type}` 行含 `params`、`default`、`cssClass`、`listClass`、`isDefault`

## A.4 `/monitor/server` 实际字段（原 U8 已确认）

```
cpu: cpuNum, total, sys, used, wait, free
mem: total, used, free, usage
jvm: total, max, free, version, home, name, usage, startTime, runTime, inputArgs, used
sys: computerName, computerIp, userDir, osName, osArch
sysFiles[]: dirName, sysTypeName, typeName, total, free, used, usage
```

## A.5 `/monitor/cache` 实际字段（原 U9 已确认）

`data = { commandStats: [{name, value}], info: {...154 个 INFO 键...}, dbSize }`

`info` 含 `redis_version`、`uptime_in_days`、`connected_clients`、`used_memory_human`、
`keyspace_hits`、`keyspace_misses` 等，可直接算命中率。

## A.6 鉴权与错误码实测补充

- **401 与 403 的 HTTP 状态都是 200**，只有响应体 `code` 区分；403 body 为 `{ code: 403, msg }`。
- 演示账号 `qData` 仅 297 个权限点；`admin` 为 `*:*:*`（`permissions` 长度 1、`roles=['admin']`）。
  逐页冒烟必须用 `admin`，否则大量 403 会掩盖真实的形状问题。
- `POST /system/user {}` → `code=500, msg=用户账号不能为空`：参数校验也走 500 分支，
  前端错误提示必须展示后端 `msg`，不能固定文案。

## A.7 菜单实测：`component` 与注册表完全对应

`GET /getRouters` 实测返回 **10 个顶级路由、66 个叶子页面、66 个不同 component**。
与 `qdata-console/src/router/view-registry.ts` 的 17 个键做集合比对：

- 注册表键**全部存在于**后端返回的 component 中（0 个拼错 / 0 个多余）；
- 未迁移 49 个，分布：`att` 11、`dpp` 9、`dp` 8、`da` 7、`ds` 4、`dm` 4、`ai` 2、`mc` 2、`meta` 2。

即：**system 模块 17 个菜单页已全部命中真实菜单**，剩余工作全部在 system 之外的业务模块。

## A.8 逐页冒烟结果

经 Vite 代理（`http://127.0.0.1:82/api`）按页面挂载顺序发请求：

```
PASS 用户管理(5) 部门管理(2) 岗位管理(2) 角色管理(6) 菜单管理(2) 字典管理(2)
PASS 参数设置(1) 通知公告(1) 操作日志(1) 登录日志(1) 在线用户(1) 定时任务(3)
PASS 服务监控(1) 缓存监控(1) 缓存列表(1) 代码生成(2) 个人中心(2)
合计 17/17 页面冒烟通过
```

复跑命令（需后端在 8080、Redis 在 16379、Vite 在 82）：

```bash
node qdata-console/scripts/smoke-pages.mjs
node qdata-console/scripts/probe-api.mjs - - admin qData123     # 全量契约
node qdata-console/scripts/probe-detail.mjs                      # 明细接口
```

## A.9 两个已踩过的坑（务必不要再踩）

### 坑一：列表表格不能用 `flex-height`

`<NDataTable flex-height class="h-full">` 要求**父容器有确定高度**。放在 `NCard` 里时父容器高度是
`auto`，Naive UI 会把表体高度算成 0：**DOM 里行是存在的，但视觉上整片空白**（分页条还能显示
"共 9 条"）。角色管理"有 9 条数据但不显示"就是这个原因。

正确写法：给表格一个上界而不是拉伸。

```vue
<NDataTable :max-height="'calc(100vh - 320px)'" ... />
```

### 坑二：不要用 PowerShell 改源码

本机 `pwsh` 实际是 **Windows PowerShell 5.1**，`Get-Content` / `Set-Content` 默认按 ANSI(GBK)
处理无 BOM 的 UTF-8 文件。用它做批量替换会把中文字符串写成乱码，并吞掉紧随其后的引号/`<`/`$`
等标记字符（本次一次性损坏了 6 个 SFC，恢复成本很高）。

**源码一律用编辑/写入工具修改**，需要批量处理时用 Node 脚本（UTF-8 安全）。

### 已加入的回归防线

| 手段 | 命令 | 防的是什么 |
| --- | --- | --- |
| 渲染测试（vitest + happy-dom） | `npx vitest run` | 页面拿到真实数据后**渲染不出内容**（用真实接口响应当夹具） |
| 夹具抓取 | `node scripts/capture-fixtures.mjs` | 夹具与后端真实结构脱节 |
| 路由接缝 | `node scripts/check-routes.mjs` | component→页面映射错位 |
| 契约形状 | `node scripts/verify-shapes.mjs` | 平铺/包裹、树节点形态读错 |
| 逐页冒烟 | `node scripts/smoke-pages.mjs` | 页面挂载时的整串请求失败 |

夹具目录：`qdata-console/src/__tests__/fixtures/`（由 `capture-fixtures.mjs` 从真实后端生成，
共 17 个接口响应）。

