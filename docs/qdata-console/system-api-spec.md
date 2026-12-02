# qData 数据中台 · `system` 模块「接口 → 页面」设计规格

> 用途：供前端开发（qdata-console）直接按页面实现。
> 统计基线：`docs/api-inventory.csv`（UTF-8 with BOM，1121 行表头 + 1080 条接口记录，其中 `模块 = system` 共 **162** 条）。
> 后端源码：`qdata-module-system/**`（只读分析，未修改任何文件）。
> 菜单/权限码基线：`sql/mysql/initialization/latest初始化.sql` 中 `system_menu` 表的 `REPLACE INTO` 语句（共 440 条，`menu_id` 1/2/3 三个目录及其子树）。
> 旧前端参考：`qdata-ui/src/api/system/**`（仅用于确认参数传递方式，不沿用其页面布局）。

---

## 1. 概述

### 1.1 总量

| 指标 | 数值 | 依据 |
| --- | --- | --- |
| `模块 = system` 接口数 | 162 | `api-inventory.csv` 过滤 `模块=system` |
| 涉及 Controller 数 | 28 | 同上，按 `Controller` 列去重（含 `CaCertController`、`MessageTemplateController` 等） |
| 页面（本文档组织）数 | 21 | 见 1.2；`system_menu` 子树内 `menu_type='C'` 共 20 个，其中「应用管理」(2026)、「模型管理」(2732) 的接口分别属 att / ai 模块，未纳入本文档 |
| 覆盖权限码前缀 | `system:*` / `monitor:*` / `tool:*` / `ca:*` | `system_menu.perms` 列 |

> 口径说明：`/logout` 不属于任何 Controller（由 Spring Security `LogoutFilter` 提供，见 `SecurityConfig.java:166`），因此不在 162 条清单内，但登录页必须调用，故在第 2 节单独列出；第 2 节系统接口数为 6（含根路径 `/`），`/logout` 不计入 162。
> 定时任务、代码生成、系统接口（Swagger）三个页面的接口**不在 `模块 = system`**（分别属 `framework/qdata-quartz`、`framework/qdata-generator`、无后端接口），本文档按要求给出页面规格，但接口数单列为 0，不计入 162。

### 1.2 页面清单

| # | 页面名 | 后端 component 路径 | 权限码前缀 | 接口数（本模块） | 备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | 认证与首页 | （无菜单，登录页/布局层） | 无（`permitAll`） | 6（另 `/logout` 不在 162 清单内） | 含 `captchaImage`、`/` 欢迎页 |
| 2 | 个人中心 | （无菜单，右上角下拉） | 无 | 4 | 免权限码 |
| 3 | 用户管理 | `sys/system/user/index` | `system:user` | 17 | 含导入导出、部门树、角色分配 |
| 4 | 角色管理 | `sys/system/role/index` | `system:role` | 15 | 含数据权限、已分配/未分配用户；`sys/system/role/authUser` 为弹窗而非独立菜单 |
| 5 | 菜单管理 | `sys/system/menu/index` | `system:menu` | 11 | 含菜单树、角色菜单树 |
| 6 | 部门管理 | `sys/system/dept/index` | `system:dept` | 7 | |
| 7 | 岗位管理 | `sys/system/post/index` | `system:post` | 7 | |
| 8 | 字典管理 | `sys/system/dict/index` | `system:dict` | 16 | 含字典数据 `dict/data` |
| 9 | 参数设置 | `sys/system/config/index` | `system:config` | 8 | |
| 10 | 通知公告 | `sys/system/notice/index` | `system:notice` | 7 | 含置顶/弹窗公告 |
| 11 | 操作日志 | `sys/monitor/operlog/index` | `monitor:operlog` | 4 | 菜单父级为「日志管理」(menu_id=108) |
| 12 | 登录日志 | `sys/monitor/logininfor/index` | `monitor:logininfor` | 5 | |
| 13 | 在线用户 | `sys/monitor/online/index` | `monitor:online` | 2 | |
| 14 | 定时任务 | `sys/monitor/job/index` | `monitor:job` | 0（跨模块 13） | 属 `framework/qdata-quartz` |
| 15 | 服务监控 | `sys/monitor/server/index` | `monitor:server` | 1 | |
| 16 | 缓存监控 | `sys/monitor/cache/index` | `monitor:cache` | 2 | |
| 17 | 缓存列表 | `sys/monitor/cache/list` | `monitor:cache` | 5 | 与缓存监控共用 `monitor:cache:list` |
| 18 | 代码生成 | `sys/tool/gen/index` | `tool:gen` | 0（跨模块 13） | 属 `framework/qdata-generator` |
| 19 | 系统接口 | `sys/tool/swagger/index` | `tool:swagger:list` | 0 | 纯前端 iframe，无后端接口 |
| 20 | 消息中心 | `sys/message/message/index` | `system:message:message` | 11 | 菜单 `visible='1'`（隐藏）但 `status='1'`（停用） |
| 21 | 未归属接口 | — | `ca:*`、`system:system:content:*`、`system:message:messageTemplate:*` 等 | 34 | 见第 22 节 |

**合计 162 条**（6+4+17+15+11+7+7+16+8+7+4+5+2+0+1+2+5+0+0+4+11+34 = 162）。

> 未纳入本表的菜单：`system_menu` 子树中「应用管理」(menu_id=2026, component `sys/auth/client/index`, perms `auth:client:list`) 与「模型管理」(2732, `ai/model/index`, `ai:model:list`)，其接口在 `att` / `ai` 模块，不属本文档范围；「消息」(2062) 的菜单 `status='1'` 表示已停用，但接口仍可用，故保留在第 21 节。

### 1.3 分组与判定规则

1. 页面归属以 `system_menu.component` 为准；一个 Controller 若跨页面（如 `CacheController` 同时服务「缓存监控」与「缓存列表」，`SysDictTypeController` + `SysDictDataController` 同属「字典管理」），在页面节内拆分并注明。
2. 一个处理方法映射多个路径时（如 `SysUserController.getInfo` 同时映射 `/system/user/` 与 `/system/user/{userId}`，`SysUserController.java:114`），按清单行数各计一条。
3. 路径变量以 `{...}` 标注；数组型路径变量（`{userIds}`、`{roleIds}`、`{ids}`）后端声明为 `Long[]`，前端按逗号分隔拼接，如 `/system/user/1,2,3`。
4. 所有「依据」均给出 `文件名:行号`，行号以当前工作区源码为准。
5. 读不出来的字段一律写「未确认（源码中未找到对应 DTO/实体）」，并在第 24 节汇总。

---

## 2. 认证与首页（登录 / 验证码 / getInfo / getRouters / logout）

### 2.1 接口明细

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| POST | `/login` | `SysLoginController.login` | 账号密码 + 验证码登录，返回 token | `SysLoginController.java:66-81` |
| GET | `/captchaImage` | `CaptchaController.getCode` | 生成图形验证码（base64）+ uuid | `CaptchaController.java:64-112` |
| GET | `/getInfo` | `SysLoginController.getInfo` | 当前登录用户 + 角色集合 + 权限集合 | `SysLoginController.java:88-100` |
| GET | `/getRouters` | `SysLoginController.getRouters` | 当前用户动态路由树 | `SysLoginController.java:107-112` |
| GET | `/getRoutersDpp/{id}` | `SysLoginController.getRoutersDpp` | 按 projectId 取路由树（数据开发模块） | `SysLoginController.java:119-127` |
| POST | `/logout` | Spring Security `LogoutFilter` | 退出登录（**不在 162 条清单内**） | `SecurityConfig.java:166` + `LogoutSuccessHandlerImpl.java:onLogoutSuccess` |
| ANY | `/` | `SysIndexController.index` | 根路径返回欢迎字符串（非 JSON） | `SysIndexController.java:42-46` |

### 2.2 参数与返回结构推断

**POST /login**
- 请求体（`@RequestBody LoginBody`，`SysLoginController.java:67`）：`username`、`password`、`code`、`uuid`。字段定义见 `LoginBody.java:26-46`；四个字段均**无 `@NotBlank` 校验**（`LoginBody.java` 全文无校验注解），是否必填由 `SysLoginService.loginPreCheck` 内部判定（未确认具体校验文案）。
- 返回：`AjaxResult`，成功时 `data.token` 为 JWT（`SysLoginController.java:77-80`，`Constants.TOKEN = "token"`，`Constants.java:120`）。
- 形状：`{ "code": 200, "msg": "操作成功", "token": "eyJ..." }` —— `msg` 实际取 i18n key `common.operation.success`（`AjaxResult.java:87-91`），中文文案随语言包变化；注意 token 直接放在 **顶层** `token` 键（`ajax.put(Constants.TOKEN, ...)`），而非 `data.token`。

**GET /captchaImage**
- 请求参数：无（仅 `HttpServletResponse`）。
- 返回：`AjaxResult`，键为 `captchaEnabled`(boolean)、`uuid`(string)、`img`(base64 字符串，**不含** `data:image/jpeg;base64,` 前缀)。
- 证据：`CaptchaController.java:67-72`（`captchaEnabled`）、`:109-110`（`uuid`/`img`）。当 `captchaEnabled=false` 时仅返回 `{code,msg,captchaEnabled:false}`（`:70-73`），前端必须处理该分支（隐藏验证码输入框）。
- 开关来源：`configService.selectCaptchaEnabled()`（`:68`），对应参数键 `sys.account.captchaEnabled`（未确认，源码中仅见方法名）。

**GET /getInfo**
- 请求参数：无（从 token 取 `LoginUser`）。
- 返回：`AjaxResult` 平铺多键：`user`(SysUser)、`roles`(Set&lt;String&gt;)、`permissions`(Set&lt;String&gt;)。
- 证据：`SysLoginController.java:96-98`。`user` 为 `SysUser` 全字段（见 4.2 字段表）。

**GET /getRouters**
- 请求参数：无。
- 返回：`AjaxResult.data = RouterVo[]`，节点字段：`name`、`path`、`hidden`、`redirect`、`component`、`query`、`alwaysShow`、`meta{title,icon,noCache,link}`、`children`。
- 证据：`SysLoginController.java:110-111`（`buildMenus`）、`RouterVo.java`（字段）、`MetaVo.java:33-48`（meta 字段）、`ISysMenuService.java:99`（返回 `List<RouterVo>`）。

**GET /getRoutersDpp/{id}**
- 路径参数：`id`（projectId）。返回同 `/getRouters`。
- 证据：`SysLoginController.java:120-126`。

**POST /logout**
- 请求参数：无（携带 token 头）。
- 返回：`AjaxResult.success()`（`LogoutSuccessHandlerImpl` 内 `ServletUtils.renderString` 输出 JSON）。旧前端以 `method: 'post'` 调用（`qdata-ui/src/api/system/login.js`）。
- 证据：`SecurityConfig.java:166`（`logoutUrl("/logout")`）。

### 2.3 数据依赖（进入页面/应用启动顺序）

1. `GET /captchaImage` → 拿 `uuid`+`img`，同时读 `captchaEnabled`。
2. `POST /login` → 拿 `token`，写入本地并设置请求头 `Authorization: Bearer <token>`。
3. `GET /getInfo` → 拿 `user`/`roles`/`permissions`，作为按钮级权限判定来源（`v-hasPermi` 等）。
4. `GET /getRouters` → 生成侧边栏与动态路由。
> 顺序证据：`getInfo` 与 `getRouters` 均从 `SecurityUtils.getLoginUser()` 取上下文（`SysLoginController.java:90,109`），必须先有 token；`/getRoutersDpp/{id}` 依赖 `/getRouters` 返回的 projectId（未确认 projectId 来源字段，见第 24 节 U3）。

### 2.4 状态与操作枚举

| 字段/概念 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `captchaEnabled` | `true` / `false` | 是否启用验证码 | `CaptchaController.java:68-73` |
| 验证码类型 | `math` / `char` | 算术题 / 字符（配置项 `AniviaConfig.getCaptchaType()`） | `CaptchaController.java:83-95` |
| 验证码有效期 | 2 | 分钟（`Constants.CAPTCHA_EXPIRATION = 2`） | `Constants.java:115`、`CaptchaController.java:97` |
| token 头 | `Authorization` + 前缀 `Bearer ` | JWT 传递方式 | `application.yml:119`、`Constants.java:125`、`TokenService.java:239-241` |
| token 有效期 | 600 | 分钟（`token.expireTime`） | `application.yml:125` |
| `user.status` | `0` / `1` | 0 正常 / 1 停用 | `SysUser.java:84-86` |
| `user.sex` | `0` / `1` / `2` | 0 男 / 1 女 / 2 未知 | `SysUser.java:74-76` |
| `user.delFlag` | `0` / `2` | 0 存在 / 2 删除 | `SysUser.java:88-89` |

### 2.5 权限码

- 本节接口全部**不需要权限码**：`SecurityConfig.java:132` 显式对 `/login`、`/register`、`/captchaImage` 等 `permitAll()`；`/getInfo`、`/getRouters` 仅要求已认证（`SecurityConfig.java:163` `anyRequest().authenticated()`）。
- 警告：`SecurityConfig.java:132` 的 `permitAll` 列表中包含 `"/**"`，即 URL 级鉴权实际被放开，真正生效的是方法级 `@PreAuthorize`（`@ss.hasPermi(...)`）。因此**未加 `@PreAuthorize` 的接口对所有访问者开放**，前端不能仅依赖「未登录跳转」来保证数据安全。

---

## 3. 个人中心

### 3.1 接口明细

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/user/profile` | `SysProfileController.profile` | 当前用户资料 + 角色组 + 岗位组 | `SysProfileController.java:75-84` |
| PUT | `/system/user/profile` | `SysProfileController.updateProfile` | 修改昵称/邮箱/手机号/性别 | `SysProfileController.java:90-114` |
| PUT | `/system/user/profile/updatePwd` | `SysProfileController.updatePwd` | 修改本人密码 | `SysProfileController.java:120-143` |
| POST | `/system/user/profile/avatar` | `SysProfileController.avatar` | 上传头像 | `SysProfileController.java:149-168` |

### 3.2 参数与返回结构推断

**GET /system/user/profile**
- 请求参数：无。
- 返回：`AjaxResult`，`data` = 当前 `SysUser`（`AjaxResult.success(user)`，`:80`），并平铺 `roleGroup`(String，角色名逗号拼接)、`postGroup`(String，岗位名逗号拼接)。
- 证据：`:78-82`；`roleGroup`/`postGroup` 由 `selectUserRoleGroup`/`selectUserPostGroup` 返回（方法签名见 `ISysUserService`，返回 String）。

**PUT /system/user/profile**
- 请求体：`SysUser`（`@RequestBody`，`:91`）。后端**只取 4 个字段**：`nickName`、`email`、`phonenumber`、`sex`（`:95-98`），其余字段传入无效。
- 校验：手机号/邮箱唯一性（`:99-106`），失败返回 `AjaxResult.error(msg)`，`code=500`。
- 返回：`AjaxResult`，成功无 data。

**PUT /system/user/profile/updatePwd**
- 请求参数：**Query，不是 Body**（`updatePwd(String oldPassword, String newPassword)`，`:121` 无 `@RequestBody`）。
- 调用方式：`/system/user/profile/updatePwd?oldPassword=x&newPassword=y`（旧前端 `params` 传参，`qdata-ui/src/api/system/system/user.js` 的 `updateUserPwd`）。
- 返回：`AjaxResult`；旧密码错误、新旧密码相同均返回 `code=500` + 文案（`:126-133`）。

**POST /system/user/profile/avatar**
- 请求体：`multipart/form-data`，字段名 **`avatarfile`**（`@RequestParam("avatarfile") MultipartFile file`，`:150`）。
- 返回：`AjaxResult`，成功时 `imgUrl` 为相对路径（`/profile/...`，`Constants.RESOURCE_PREFIX = "/profile"`，`Constants.java:160`）。
- 证据：`:155-160`。

### 3.3 数据依赖

- 进入个人中心先 `GET /system/user/profile`；若页面要展示角色/岗位下拉则无需额外请求（后端已给 `roleGroup`/`postGroup` 字符串）。
- 头像上传后必须刷新 `imgUrl` 并同步本地 `getInfo().user.avatar`（后端 `tokenService.setLoginUser` 已刷新缓存，`:162`）。

### 3.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `sex` | `0/1/2` | 男/女/未知 | `SysUser.java:74-76` |
| 头像路径前缀 | `/profile` | 静态资源映射前缀 | `Constants.java:160`、`SysProfileController.java:156` |

### 3.5 权限码

- 无。四个接口均无 `@PreAuthorize`（`SysProfileController.java:75-168` 全文无该注解），登录即可访问。

---

## 4. 用户管理

页面：`sys/system/user/index`，权限码前缀 `system:user`。
额外子视图：用户详情抽屉、重置密码弹窗、导入弹窗、部门树侧栏、分配角色弹窗。

### 4.1 接口明细（17 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/user/list` | `list` | 分页查询用户列表 | `SysUserController.java:72-79` |
| GET | `/system/user/` | `getInfo` | 新增页初始化（无 userId 时只返回角色/岗位） | `SysUserController.java:113-132` |
| GET | `/system/user/{userId}` | `getInfo` | 用户详情（含 roles/posts/postIds/roleIds） | `SysUserController.java:114-132` |
| POST | `/system/user` | `add` | 新增用户 | `SysUserController.java:137-159` |
| PUT | `/system/user` | `edit` | 修改用户 | `SysUserController.java:164-187` |
| DELETE | `/system/user/{userIds}` | `remove` | 批量删除用户 | `SysUserController.java:192-202` |
| PUT | `/system/user/resetPwd` | `resetPwd` | 重置密码 | `SysUserController.java:207-217` |
| PUT | `/system/user/changeStatus` | `changeStatus` | 启用/停用 | `SysUserController.java:222-231` |
| GET | `/system/user/authRole/{userId}` | `authRole` | 查询用户已授权角色 | `SysUserController.java:236-246` |
| PUT | `/system/user/authRole` | `insertAuthRole` | 保存用户角色授权 | `SysUserController.java:251-260` |
| GET | `/system/user/deptTree` | `deptTree` | 左侧部门树（`system:user:list`） | `SysUserController.java:265-270` |
| GET | `/system/user/noPermi/deptTree` | `deptTreeNoPermi` | 同上但**无权限码** | `SysUserController.java:275-279` |
| GET | `/system/user/userDeptTree` | `userDeptTreeSelect` | 返回**启用用户列表**（非树） | `SysUserController.java:284-288` |
| POST | `/system/user/export` | `export` | 导出 Excel | `SysUserController.java:81-89` |
| POST | `/system/user/importData` | `importData` | 导入 Excel | `SysUserController.java:91-101` |
| POST | `/system/user/importTemplate` | `importTemplate` | 下载导入模板 | `SysUserController.java:103-108` |
| GET | `/system/user/testLang` | `testLang` | 国际化自测（可忽略） | `SysUserController.java:290-295` |

### 4.2 参数与返回结构推断

**GET /system/user/list —— 分页**
- 依据 `SysUserController.java:72` 的 `@PreAuthorize("@ss.hasPermi('system:user:list')")` + `:73` 的 `@GetMapping("/list")` + `:76` 的 `startPage()`，判定为分页列表，返回 `TableDataInfo{total, rows, code, msg}`（`TableDataInfo.java:29-44`，`BaseController.java:103-111`）。
- Query 参数（`SysUser` 对象绑定 + Mapper 条件）：

| 参数 | 类型 | 必填 | 说明 | 依据 |
| --- | --- | --- | --- | --- |
| `pageNum` | int | 否，默认 1 | 页码 | `TableSupport.java:34,62` |
| `pageSize` | int | 否，默认 10 | 每页条数 | `TableSupport.java:39,63` |
| `orderByColumn` / `isAsc` | string | 否 | 排序字段与方向 | `TableSupport.java:44-49`、`PageDomain.java:86-105` |
| `userName` | string | 否 | 登录名（模糊） | `SysUserMapper.xml:112` |
| `nickName` | string | 否 | 昵称（模糊） | `SysUserMapper.xml:109` |
| `phonenumber` | string | 否 | 手机号（模糊） | `SysUserMapper.xml:115` |
| `status` | string | 否 | `0`/`1` | `SysUserMapper.xml:103` |
| `deptId` | long | 否 | 部门过滤（含子部门） | `SysUserMapper.xml:126` |
| `params[beginTime]` | string | 否 | 创建时间起 | `SysUserMapper.xml:118-120` |
| `params[endTime]` | string | 否 | 创建时间止 | `SysUserMapper.xml:122-124` |

- 返回行字段：`SysUser`（`SysUser.java:43-124`）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `userId` | long | 用户 ID |
| `deptId` | long | 部门 ID |
| `userName` | string | 登录名（`@NotBlank`，≤30） |
| `nickName` | string | 昵称（≤30） |
| `email` | string | 邮箱（`@Email`，≤50） |
| `phonenumber` | string | 手机号（≤11） |
| `sex` | string | `0`男 `1`女 `2`未知 |
| `avatar` | string | 头像路径 |
| `password` | string | **密码哈希，前端不得渲染** |
| `status` | string | `0`正常 `1`停用 |
| `delFlag` | string | `0`存在 `2`删除 |
| `loginIp` / `loginDate` | string / datetime | 最后登录 IP/时间 |
| `dept` | object | 嵌套 `SysDept`（含 `deptName`/`leader`） |
| `roleStr` | string | 角色串 |
| `roles` | array | 角色对象数组 |
| `roleIds` / `postIds` | long[] | 角色/岗位 ID 数组 |
| `roleId` | long | 单角色 ID（查询条件用） |
| `createBy`/`createTime`/`updateBy`/`updateTime`/`remark` | — | 继承 `BaseEntity`（`BaseEntity.java:56-94`） |

> 风险提示：`SysUser.password` 与 `delFlag` 未加 `@JsonIgnore`（`SysUser.java:82,89`），列表/详情可能回传密码哈希；前端不得使用，后端建议脱敏（本条为提示，非接口契约）。

**GET /system/user/{userId} —— 详情（含新增页下拉）**
- 依据 `:113-115`（`@GetMapping(value = {"/", "/{userId}"})` + `AjaxResult` 返回 + `:118` `AjaxResult.success()`）判定为**非分页对象**，返回 `AjaxResult` 平铺多键。
- 返回键（`:118-130`）：

| 键 | 类型 | 何时出现 | 说明 |
| --- | --- | --- | --- |
| `roles` | array | 恒有 | 可选角色（admin 用户看到全部；非 admin 过滤掉 `roleId=1`，`:122`；并按 `projectId=0` 过滤，`:120-121`） |
| `posts` | array | 恒有 | 全部岗位（`selectPostAll`，`:123`） |
| `data` | object | 传了 `userId` | 用户实体 |
| `postIds` | long[] | 传了 `userId` | 已选岗位 |
| `roleIds` | long[] | 传了 `userId` | 已选角色（`:129`） |

- 注意：详情走 `getByUserIdAndProjectId(userId, 0L)`（`:126`），即只查 `projectId=0` 的用户。

**POST /system/user（新增）**
- 请求体 `@RequestBody @Validated SysUser`（`:140`）→ `application/json`。
- 必填/校验（来自 getter 注解）：`userName` `@NotBlank`（`SysUser.java:195`）；`nickName` ≤30（`:183`）；`email` 需合法且 ≤50（`:207-208`）；`phonenumber` ≤11（`:219`）。
- 业务必填（源码逻辑但无注解）：`password`（`:157` 直接 `encryptPassword`，为空会得到空密码哈希）、`deptId`（`:142` 做数据权限校验）、`roleIds`/`postIds`（`:143`、`insertUser` 内部落库）。
- 唯一性校验：`userName`、`phonenumber`、`email` 重复时返回 `code=500` + 英文文案（`:144-155`）。
- 返回：`AjaxResult`（`toAjax`，1→成功，0→500）。

**PUT /system/user（修改）**
- 请求体同上（`:167`）。额外校验：当前用户不可被自己停用/删除（`checkUserAllowed`，`:169`）、数据权限（`:170-172`）。
- 返回：`AjaxResult`。

**DELETE /system/user/{userIds}**
- 路径参数 `Long[] userIds`（`:195`），逗号分隔。删除自己时返回 `code=500`（`:197-200`）。
- 返回：`AjaxResult`。

**PUT /system/user/resetPwd**
- 请求体：`{ "userId": 1, "password": "明文新密码" }`（`@RequestBody SysUser`，`:210`；后端加密后落库，`:214`）。
- 证据：旧前端 `resetUserPwd(userId, password)` 组装同结构（`qdata-ui/src/api/system/system/user.js`）。
- 返回：`AjaxResult`。

**PUT /system/user/changeStatus**
- 请求体：`{ "userId": 1, "status": "0" }`（`:225`）。
- 返回：`AjaxResult`。

**GET /system/user/authRole/{userId}**
- 路径参数 `userId`。返回 `AjaxResult` 平铺 `user`(SysUser)、`roles`(带 `flag` 标记的候选角色，`SysRole.flag`，`SysRole.java:76-77`)。
- 证据：`:238-245`。

**PUT /system/user/authRole**
- 请求参数：**Query/Form，不是 JSON Body**（`insertAuthRole(Long userId, Long[] roleIds)`，`:254` 无 `@RequestBody`）。
- 调用：`/system/user/authRole?userId=1&roleIds=2,3`。
- 返回：`AjaxResult`（`:259`）。角色会先做数据权限校验（`:257`）。

**GET /system/user/deptTree**
- Query：`SysDept`（`deptName`/`status` 可过滤，`SysDeptMapper` 条件）。
- 返回：`AjaxResult.data = TreeSelect[]`，节点 `{id, label, children}`。
- 证据：`:267-269`；`ISysDeptService.java:47`（`List<TreeSelect> selectDeptTreeList`）、`TreeSelect.java`（字段）。

**GET /system/user/noPermi/deptTree**
- 同上，但无 `@PreAuthorize`（`:275`），用于无权限场景（如注册/外部选择器）。

**GET /system/user/userDeptTree**
- 返回：`AjaxResult.data = SysUser[]`（**扁平列表，不是树**）。
- 重要证据：`SysUserServiceImpl.selectDeptUserTreeList` 中构树代码整段被注释，实际实现为 `SysUser{status="0"}` 查全量后直接返回（`SysUserServiceImpl.java` 该方法体）；接口声明返回 `List<SysUser>`（`ISysUserService.java:242`）。
- 前端提示：方法名含 `Tree` 但**不可当树组件数据源**，只能当「启用用户候选列表」。

**POST /system/user/export**
- 入参：`SysUser` 查询对象（**Query/Form 参数**，`:84` 无 `@RequestBody`），与 `/list` 同字段。
- 返回：二进制 Excel（`Content-Disposition: attachment`），非 JSON。`ExcelUtil.exportExcel`，`:87-88`。

**POST /system/user/importData**
- 入参：`multipart/form-data`，字段 `file`（`MultipartFile file`）+ `updateSupport`(boolean，是否覆盖更新)，`:94`。
- 返回：`AjaxResult`，`data` 为导入结果字符串（`success(message)`，`:100`）。
- 证据：`:96-100`。

**POST /system/user/importTemplate**
- 入参：无。返回：Excel 二进制模板（`:106-107`）。无 `@PreAuthorize`。

**GET /system/user/testLang**
- 返回：`AjaxResult.data` 为国际化文案字符串（`:293-294`）。前端可忽略。

### 4.3 数据依赖

1. 首屏：`GET /system/user/deptTree`（左侧部门树）+ `GET /system/user/list`（右侧表格，带 `deptId`）。
2. 打开「新增」抽屉：`GET /system/user/`（拿 `roles`、`posts`）+ 复用已加载的部门树。
3. 打开「修改」抽屉：`GET /system/user/{userId}`（拿 `data`、`postIds`、`roleIds`、`roles`、`posts`）。
4. 打开「分配角色」弹窗：`GET /system/user/authRole/{userId}`。
5. 导入：先 `POST /system/user/importTemplate` 下模板，再 `POST /system/user/importData`。
- 依据：`SysUserController.java:118-130`（详情一次返回 roles/posts 供下拉）、`:267-269`（部门树独立接口）。

### 4.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `status` | `0` / `1` | 正常 / 停用 | `SysUser.java:84-86` |
| `delFlag` | `0` / `2` | 存在 / 删除 | `SysUser.java:88-89` |
| `sex` | `0` / `1` / `2` | 男 / 女 / 未知 | `SysUser.java:74-76` |
| `dept.status` | `0` / `1` | 正常 / 停用（`UserConstants.DEPT_DISABLE` 参与校验，`SysDeptController.java:123`） | `SysDept.java:65-66` |
| `roles[].flag` | `true` / `false` | 该用户是否已拥有此角色（默认 false） | `SysRole.java:76-77` |
| 后门开关 | — | 源码存在「万能密码」注释代码（已注释） | `SysLoginController.java:69-73` |

### 4.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:user:list` | 列表、部门树 | 菜单 100；`SysUserController.java:72,265` |
| `system:user:query` | 详情、授权角色查询 | 菜单 1000；`:113,236` |
| `system:user:add` | 新增 | 菜单 1001；`:137` |
| `system:user:edit` | 修改、改状态、分配角色 | 菜单 1002；`:164,222,251` |
| `system:user:remove` | 删除 | 菜单 1003；`:192` |
| `system:user:export` | 导出 | 菜单 1004；`:82` |
| `system:user:import` | 导入 | 菜单 1005；`:92` |
| `system:user:resetPwd` | 重置密码 | 菜单 1006；`:207` |
| （无） | `/noPermi/deptTree`、`/userDeptTree`、`/importTemplate`、`/testLang`(有 list) | `:275,284,103,290` |

---

## 5. 角色管理

页面：`sys/system/role/index`，权限码前缀 `system:role`。
子视图：数据权限弹窗（`/system/role/dataScope`）、菜单权限树（`/system/role/authUser` 及 `sys/system/role/authUser`）、已分配/未分配用户列表。

### 5.1 接口明细（15 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/role/list` | `list` | 分页查询角色 | `SysRoleController.java:70-77` |
| GET | `/system/role/{roleId}` | `getInfo` | 角色详情 | `SysRoleController.java:92-98` |
| POST | `/system/role` | `add` | 新增角色（可带 menuIds） | `SysRoleController.java:103-119` |
| PUT | `/system/role` | `edit` | 修改角色 | `SysRoleController.java:124-154` |
| PUT | `/system/role/dataScope` | `dataScope` | 保存数据权限（含 deptIds） | `SysRoleController.java:159-167` |
| PUT | `/system/role/changeStatus` | `changeStatus` | 启用/停用 | `SysRoleController.java:172-181` |
| DELETE | `/system/role/{roleIds}` | `remove` | 批量删除 | `SysRoleController.java:186-192` |
| GET | `/system/role/optionselect` | `optionselect` | 角色下拉（全量） | `SysRoleController.java:197-202` |
| GET | `/system/role/authUser/allocatedList` | `allocatedList` | 已分配用户（分页） | `SysRoleController.java:207-214` |
| GET | `/system/role/authUser/unallocatedList` | `unallocatedList` | 未分配用户（分页） | `SysRoleController.java:219-226` |
| PUT | `/system/role/authUser/cancel` | `cancelAuthUser` | 取消单个用户授权 | `SysRoleController.java:231-237` |
| PUT | `/system/role/authUser/cancelAll` | `cancelAuthUserAll` | 批量取消授权 | `SysRoleController.java:242-248` |
| PUT | `/system/role/authUser/selectAll` | `selectAuthUserAll` | 批量授权 | `SysRoleController.java:253-260` |
| GET | `/system/role/deptTree/{roleId}` | `deptTree` | 角色数据权限部门树 | `SysRoleController.java:265-273` |
| POST | `/system/role/export` | `export` | 导出 Excel | `SysRoleController.java:79-87` |

### 5.2 参数与返回结构推断

**GET /system/role/list**
- 依据 `:70` `@PreAuthorize` + `:71` `@GetMapping("/list")` + `:74` `startPage()`，判定为分页，返回 `TableDataInfo{total,rows}`。
- Query 参数：

| 参数 | 类型 | 必填 | 说明 | 依据 |
| --- | --- | --- | --- | --- |
| `pageNum`/`pageSize` | int | 否 | 分页 | `TableSupport.java:34,39` |
| `roleName` | string | 否 | 角色名（模糊） | `SysRoleMapper.xml` `<if test="roleName...">` |
| `roleKey` | string | 否 | 权限字符（模糊） | `SysRoleMapper.xml` |
| `status` | string | 否 | `0`/`1` | `SysRoleMapper.xml` |
| `projectId` | long | 否 | 项目 ID（新增，普通角色为 0） | `SysRoleMapper.xml`、`SysRole.java:99-110` |
| `params[beginTime]`/`params[endTime]` | string | 否 | 创建时间范围 | `SysRoleMapper.xml` |

- 行字段（`SysRole.java:39-110`）：`roleId`、`roleName`、`roleKey`、`roleSort`、`dataScope`、`menuCheckStrictly`、`deptCheckStrictly`、`status`、`delFlag`、`flag`、`menuIds`、`deptIds`、`permissions`、`oldRoleId`、`projectId` + `BaseEntity` 字段。

**GET /system/role/{roleId}**
- 路径参数 `roleId`。返回 `AjaxResult.data = SysRole`（`:97`），非分页。

**POST /system/role 与 PUT /system/role**
- 请求体 `@RequestBody @Validated SysRole`（`:106`、`:127`）。
- 校验：`roleName` `@NotBlank` ≤30（`SysRole.java:142-143`）；`roleKey` `@NotBlank` ≤100 且 `^[a-zA-Z0-9_:]+$`（`:154-156`）；`roleSort` `@NotNull` ≥0（`:167-168`）。
- `menuIds`（`Long[]`）用于同时写角色-菜单关联（`SysRole.java:79-80`）。
- 唯一性：名称/权限字符重复 → `code=500`（`:108-115`、`:131-138`）。
- 返回：`AjaxResult`。

**PUT /system/role/dataScope**
- 请求体 `@RequestBody SysRole`（`:162`），关键字段 `roleId`、`dataScope`（`1`~`5`）、`deptIds`（自定义时为部门 ID 数组）、`deptCheckStrictly`。
- 返回：`AjaxResult`（`authDataScope` 行数）。
- 证据：`:162-166`、`SysRole.java:59-67,82-83`。

**PUT /system/role/changeStatus**
- 请求体：`{ "roleId": 2, "status": "0" }`（`:175`）。返回 `AjaxResult`。

**DELETE /system/role/{roleIds}**
- 路径 `Long[] roleIds`（`:189`），逗号分隔。返回 `AjaxResult`。

**GET /system/role/optionselect**
- 无参数。返回 `AjaxResult.data = SysRole[]`（`selectRoleAll`，`:201`）。

**GET /system/role/authUser/allocatedList 与 unallocatedList**
- 依据 `:208-213`、`:220-225` 的 `startPage()` + `getDataTable`，判定为分页，返回 `TableDataInfo`。
- Query：`SysUser` 过滤字段 + **`roleId`**（必须，来自当前角色）+ `userName`/`phonenumber`（`SysUser.roleId`，`SysUser.java:123-124`；旧前端 `allocatedUserList(query)` 传 `{ roleId, pageNum, pageSize, userName, phonenumber }`）。
- 行字段同用户列表（`SysUser`）。

**PUT /system/role/authUser/cancel**
- 请求体 `@RequestBody SysUserRole`（`:234`），字段 `userId`、`roleId`（`SysUserRole.java:字段 userId/roleId`）。
- 返回：`AjaxResult`。

**PUT /system/role/authUser/cancelAll 与 selectAll**
- 参数：**Query/Form**（`Long roleId, Long[] userIds`，`:245`、`:256`），不是 JSON。
- 调用：`/system/role/authUser/cancelAll?roleId=2&userIds=1,2`。
- 返回：`AjaxResult`；`selectAll` 会先校验 `roleId` 数据权限（`:258`）。

**GET /system/role/deptTree/{roleId}**
- 返回 `AjaxResult` 平铺：`checkedKeys`(Long[]，已选部门 ID)、`depts`(TreeSelect[]，全量部门树)。
- 证据：`:269-272`；`ISysDeptService.java:47`。

**POST /system/role/export**
- 入参 `SysRole`（Query/Form，`:82`）。返回 Excel 二进制。

### 5.3 数据依赖

1. 列表：`GET /system/role/list`。
2. 新增/修改抽屉：`GET /system/role/{roleId}`（修改）+ `GET /system/menu/treeselect`（菜单权限树，见第 6 节）。
3. 「菜单权限」确定时：`GET /system/menu/roleMenuTreeselect/{roleId}`（返回 `checkedKeys` + `menus`，见 6.2）。
4. 「数据权限」弹窗：`GET /system/role/deptTree/{roleId}`（`checkedKeys`+`depts`），保存走 `PUT /system/role/dataScope`。
5. 「分配用户」页签：`GET /system/role/authUser/allocatedList`（已分配）与 `unallocatedList`（未分配），两者都要带 `roleId`。
- 依据：`SysRoleController.java:266-272`、`SysMenuController.java:102-110`。

### 5.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `status` | `0` / `1` | 正常 / 停用 | `SysRole.java:69-71` |
| `delFlag` | `0` / `2` | 存在 / 删除 | `SysRole.java:73-74` |
| `dataScope` | `1` | 所有数据权限 | `SysRole.java:59-61`（原文注释逐条） |
| `dataScope` | `2` | 自定义数据权限 |
| `dataScope` | `3` | 本部门数据权限 |
| `dataScope` | `4` | 本部门及以下数据权限 |
| `dataScope` | `5` | 仅本人数据权限 |
| `menuCheckStrictly` | `true` / `false` | 菜单树父子联动（1 联动 / 0 不联动；Java 为 boolean，DB 注释 0/1） | `SysRole.java:63-64` |
| `deptCheckStrictly` | `true` / `false` | 部门树父子联动 | `SysRole.java:66-67` |
| `flag` | `true`/`false` | 用户是否已拥有该角色 | `SysRole.java:76-77` |
| 内置管理员 | `roleId = 1` | `SysRole.isAdmin` 判定 | `SysRole.java:131-140` |

### 5.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:role:list` | 列表、已分配/未分配用户 | 菜单 101；`SysRoleController.java:70,207,219` |
| `system:role:query` | 详情、下拉、部门树 | 菜单 1007；`:92,197,265` |
| `system:role:add` | 新增 | 菜单 1008；`:103` |
| `system:role:edit` | 修改、数据权限、改状态、授权用户 | 菜单 1009；`:124,159,172,231,242,253` |
| `system:role:remove` | 删除 | 菜单 1010；`:186` |
| `system:role:export` | 导出 | 菜单 1011；`:80` |

## 6. 菜单管理

页面：`sys/system/menu/index`，权限码前缀 `system:menu`。
子视图：菜单树表格（非分页）、角色菜单权限树（`sys/system/role/authUser` 的菜单树部分）。

### 6.1 接口明细（11 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/menu/list` | `list` | 菜单列表（**不分页**，树） | `SysMenuController.java:51-57` |
| GET | `/system/menu/{menuId}` | `getInfo` | 菜单详情 | `SysMenuController.java:62-67` |
| GET | `/system/menu/treeselect` | `treeselect` | 菜单下拉树 | `SysMenuController.java:72-77` |
| GET | `/system/menu/treeselectNoDpp` | `treeselectNoDpp` | 菜单树（排除数据开发模块） | `SysMenuController.java:82-87` |
| GET | `/system/menu/treeselectDpp` | `treeselectDpp` | 菜单树（仅数据开发模块） | `SysMenuController.java:92-97` |
| GET | `/system/menu/roleMenuTreeselect/{roleId}` | `roleMenuTreeselect` | 角色已选菜单 + 全量菜单树 | `SysMenuController.java:102-110` |
| GET | `/system/menu/roleMenuTreeselectNoDpp/{roleId}` | `roleMenuTreeselectNoDpp` | 同上（排除 dpp） | `SysMenuController.java:115-123` |
| GET | `/system/menu/roleMenuTreeselectDpp/{roleId}` | `roleMenuTreeselectDpp` | 同上（仅 dpp，`path=dpp`） | `SysMenuController.java:128-138` |
| POST | `/system/menu` | `add` | 新增菜单/按钮 | `SysMenuController.java:143-158` |
| PUT | `/system/menu` | `edit` | 修改菜单 | `SysMenuController.java:163-182` |
| DELETE | `/system/menu/{menuId}` | `remove` | 删除菜单 | `SysMenuController.java:187-201` |

### 6.2 参数与返回结构推断

**GET /system/menu/list**
- 依据：返回 `AjaxResult`（`:53`）而非 `TableDataInfo`，且**无** `startPage()`（`:55`），判定为**不分页**，前端用树表而非分页表格。
- Query：`SysMenu` 字段（`menuName`、`status`、`visible` 等）；实际过滤还叠加了当前用户可见范围（`getUserId()`，`:55`）。
- 返回：`AjaxResult.data = SysMenu[]`（平铺或含 `children`；`SysMenu.children` 默认空数组，`SysMenu.java:91-92`）。
- 行字段（`SysMenu.java:40-92`）：`menuId`、`menuName`、`parentId`、`parentName`、`orderNum`、`path`、`component`、`query`、`routeName`、`isFrame`、`isCache`、`menuType`、`visible`、`status`、`perms`、`icon`、`projectId`、`children`。

**GET /system/menu/{menuId}**
- 返回 `AjaxResult.data = SysMenu`（`:66`）。注意：`parentId` 为 0 时前端需显示为「主类目」（数据库默认 0，`system_menu` DDL `parent_id BIGINT DEFAULT 0`）。

**GET /system/menu/treeselect / treeselectNoDpp / treeselectDpp**
- 返回：`AjaxResult.data = TreeSelect[]`，节点 `{id, label, children}`。
- 证据：`SysMenuController.java:76` → `ISysMenuService.java:115`（`List<TreeSelect> buildMenuTreeSelect`）、`TreeSelect.java`。
- `treeselectDpp` 固定以 `userId=1L` 查菜单（`:95`），`treeselectNoDpp` 用 `buildMenuTreeNoSelectDpp`（`:86`）。

**GET /system/menu/roleMenuTreeselect/{roleId}**
- 返回 `AjaxResult` 平铺两键：`checkedKeys`(List&lt;Long&gt;，该角色已勾选菜单 ID)、`menus`(TreeSelect[]，全量菜单树)。
- 证据：`:105-109`；`ISysMenuService.java:91`（`List<Long> selectMenuListByRoleId`）。
- 前端提示：`checkedKeys` 只含叶子（按钮/菜单）ID；父级半选需前端自行回填。

**POST /system/menu**
- 请求体 `@RequestBody @Validated SysMenu`（`:146`）。
- 校验：`menuName` `@NotBlank` ≤50（`SysMenu.java:104-105`）；`orderNum` `@NotNull`（`:136-137`）；`path` ≤200（`:147`）；`component` ≤200（`:158`）。
- 业务校验：名称重复 → 500（`:148-151`）；`isFrame=0`（是外链）时 `path` 必须以 `http(s)://` 开头（`:152-155`，`UserConstants.YES_FRAME`）。
- 返回：`AjaxResult`。

**PUT /system/menu**
- 请求体同上（`:166`）。额外校验：`menuId != parentId`（`:176-179`）。
- 返回：`AjaxResult`。

**DELETE /system/menu/{menuId}**
- 有子菜单返回 `code=601`（warn，`"存在子菜单,不允许删除"`，`:192-195`）；已被角色引用返回 `code=601`（`:196-199`）。
- 返回：`AjaxResult`。

### 6.3 数据依赖

1. 列表：`GET /system/menu/list`（一次拿全树，前端本地过滤）。
2. 新增/修改抽屉的「上级菜单」：`GET /system/menu/treeselect`。
3. 角色管理的「菜单权限」：`GET /system/menu/roleMenuTreeselect/{roleId}`（勾选态 + 树一次给全）。
4. 若角色属于数据开发项目：用 `treeselectDpp` / `treeselectNoDpp` 及对应 `roleMenuTreeselect*` 变体（`:82-138`）。
- 依据：`SysMenuController.java:102-110`。

### 6.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `menuType` | `M` | 目录 | `SysMenu.java:73-74` |
| `menuType` | `C` | 菜单 | 同上 |
| `menuType` | `F` | 按钮 | 同上 |
| `isFrame` | `0` / `1` | 0 是外链 / 1 否 | `SysMenu.java:67-68` |
| `isCache` | `0` / `1` | 0 缓存 / 1 不缓存 | `SysMenu.java:70-71` |
| `visible` | `0` / `1` | 0 显示 / 1 隐藏 | `SysMenu.java:76-77` |
| `status` | `0` / `1` | 0 正常 / 1 停用 | `SysMenu.java:79-80` |
| `parentId` | `0` | 顶级 | `system_menu` DDL `parent_id DEFAULT 0` |

### 6.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:menu:list` | 列表 | 菜单 102；`SysMenuController.java:51` |
| `system:menu:query` | 详情 | 菜单 1012；`:62` |
| `system:menu:add` | 新增 | 菜单 1013；`:143` |
| `system:menu:edit` | 修改 | 菜单 1014；`:163` |
| `system:menu:remove` | 删除 | 菜单 1015；`:187` |
| （无） | `treeselect*`、`roleMenuTreeselect*` 全部无 `@PreAuthorize` | `:72,82,92,102,115,128` |

---

## 7. 部门管理

页面：`sys/system/dept/index`，权限码前缀 `system:dept`。

### 7.1 接口明细（7 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/dept/list` | `list` | 部门列表（**不分页**，树） | `SysDeptController.java:57-63` |
| GET | `/system/dept/list/exclude/{deptId}` | `excludeChild` | 排除某节点及其子孙的部门列表 | `SysDeptController.java:68-76` |
| GET | `/system/dept/{deptId}` | `getInfo` | 部门详情 | `SysDeptController.java:81-87` |
| POST | `/system/dept` | `add` | 新增部门 | `SysDeptController.java:92-103` |
| PUT | `/system/dept` | `edit` | 修改部门 | `SysDeptController.java:108-129` |
| DELETE | `/system/dept/{deptId}` | `remove` | 删除部门 | `SysDeptController.java:134-149` |
| GET | `/system/dept/test` | `test` | 连通性自测（可忽略） | `SysDeptController.java:49-52` |

### 7.2 参数与返回结构推断

**GET /system/dept/list**
- 依据：返回 `AjaxResult`（`:62`）+ 无 `startPage()`，判定**不分页**。
- Query：`deptName`、`status`（`SysDeptMapper.xml` `<if test="deptName">`、`<if test="status">`）。
- 返回 `AjaxResult.data = SysDept[]`（含 `children`）。
- 行字段（`SysDept.java:41-75`）：`deptId`、`parentId`、`ancestors`、`deptName`、`orderNum`、`leader`、`phone`、`email`、`status`、`delFlag`、`parentName`、`children`。

**GET /system/dept/list/exclude/{deptId}**
- 返回 `SysDept[]`，已剔除 `deptId` 自身与其所有子孙（通过 `ancestors` 判断，`:72-75`）。
- 用途：修改部门时选「上级部门」不能选自己或自己的子部门。

**GET /system/dept/{deptId}**
- 返回 `AjaxResult.data = SysDept`；会先做数据权限校验（`:85`）。

**POST /system/dept 与 PUT /system/dept**
- 请求体 `@RequestBody @Validated SysDept`（`:95`、`:111`）。
- 校验：`deptName` `@NotBlank` ≤30（`SysDept.java:107-108`）；`orderNum` `@NotNull`（`:119-120`）；`phone` ≤11（`:140`）。
- 业务校验：名称重复 → 500（`:97-100`、`:115-118`）；父部门不能是自己（`:119-122`）；停用时若存在正常子部门 → 500（`:123-126`）。
- 返回：`AjaxResult`。

**DELETE /system/dept/{deptId}**
- 存在子部门 → `code=601`（`:139-142`）；存在用户 → `code=601`（`:143-146`）。
- 返回：`AjaxResult`。

### 7.3 数据依赖

- 列表：`GET /system/dept/list`（一次拿全树）。
- 新增/修改「上级部门」：`GET /system/dept/list/exclude/{deptId}`（修改场景）；新增场景直接用 `list`。
- 用户管理左侧树与本页同源（复用 `/system/user/deptTree` 或本页 `list`，二选一，字段一致）。

### 7.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `status` | `0` / `1` | 正常 / 停用 | `SysDept.java:65-66` |
| `delFlag` | `0` / `2` | 存在 / 删除 | `SysDept.java:68-69` |
| `ancestors` | 逗号分隔 ID 串 | 祖级列表（如 `0,100,101`） | `SysDept.java:47-48`、`SysDeptController.java:74` |

### 7.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:dept:list` | 列表、exclude | 菜单 103；`SysDeptController.java:57,68` |
| `system:dept:query` | 详情 | 菜单 1016；`:81` |
| `system:dept:add` | 新增 | 菜单 1017；`:92` |
| `system:dept:edit` | 修改 | 菜单 1018；`:108` |
| `system:dept:remove` | 删除 | 菜单 1019；`:134` |
| （无） | `/system/dept/test` | `:49` |

---

## 8. 岗位管理

页面：`sys/system/post/index`，权限码前缀 `system:post`。

### 8.1 接口明细（7 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/post/list` | `list` | 分页查询岗位 | `SysPostController.java:52-59` |
| GET | `/system/post/{postId}` | `getInfo` | 岗位详情 | `SysPostController.java:74-79` |
| POST | `/system/post` | `add` | 新增岗位 | `SysPostController.java:84-99` |
| PUT | `/system/post` | `edit` | 修改岗位 | `SysPostController.java:104-119` |
| DELETE | `/system/post/{postIds}` | `remove` | 批量删除 | `SysPostController.java:124-130` |
| GET | `/system/post/optionselect` | `optionselect` | 岗位下拉（全量） | `SysPostController.java:135-140` |
| POST | `/system/post/export` | `export` | 导出 Excel | `SysPostController.java:61-69` |

### 8.2 参数与返回结构推断

**GET /system/post/list**
- 依据 `:54` 返回 `TableDataInfo` + `:56` `startPage()`，判定分页。
- Query：`postCode`、`postName`、`status`（`SysPostMapper.xml` 三个 `<if>`）+ 分页参数。
- 行字段（`SysPost.java`）：`postId`、`postCode`、`postName`、`postSort`、`status`、`flag` + `BaseEntity`。

**GET /system/post/{postId}** → `AjaxResult.data = SysPost`。

**POST/PUT /system/post**
- 请求体 `@RequestBody @Validated SysPost`（`:87`、`:107`）。
- 逐字段校验：`SysPost.java` 无 `@NotBlank`（仅 `@Excel`），因此**仅 `@Validated` 不会拦截空值**；实际必填靠 `checkPostNameUnique`/`checkPostCodeUnique`（`:89-96`）与 DB 非空。
- 重复校验失败 → `code=500`（`:89-96`、`:109-116`）。
- 返回：`AjaxResult`。

**DELETE /system/post/{postIds}** → 路径 `Long[]`，逗号分隔；返回 `AjaxResult`。

**GET /system/post/optionselect** → `AjaxResult.data = SysPost[]`（`:138-139`）。

**POST /system/post/export** → 入参 `SysPost`（Query），返回 Excel 二进制（`:66-68`）。

### 8.3 数据依赖

- 列表 `GET /system/post/list`。
- 用户管理/个人中心的岗位下拉：`GET /system/post/optionselect`（也可从 `/system/user/` 的 `posts` 取）。

### 8.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `status` | `0` / `1` | 正常 / 停用 | `SysPost.java:状态注释`（`0=normal, 1=disabled`） |
| `flag` | `true`/`false` | 用户是否拥有该岗位（默认 false） | `SysPost.java` |

### 8.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:post:list` | 列表 | 菜单 104；`SysPostController.java:52` |
| `system:post:query` | 详情 | 菜单 1020；`:74` |
| `system:post:add` | 新增 | 菜单 1021；`:84` |
| `system:post:edit` | 修改 | 菜单 1022；`:104` |
| `system:post:remove` | 删除 | 菜单 1023；`:124` |
| `system:post:export` | 导出 | 菜单 1024；`:62` |
| （无） | `optionselect` 无 `@PreAuthorize` | `:135` |

---

## 9. 字典管理（含字典数据）

页面：`sys/system/dict/index`（字典类型）+ 字典数据 `dict/data`（弹窗/子页），权限码前缀 `system:dict`。

### 9.1 接口明细（16 条 = 类型 9 + 数据 7）

**字典类型 `/system/dict/type`**

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/dict/type/list` | `list` | 分页查询字典类型 | `SysDictTypeController.java:57-64` |
| GET | `/system/dict/type/{dictId}` | `getInfo` | 类型详情 | `SysDictTypeController.java:79-84` |
| POST | `/system/dict/type` | `add` | 新增类型 | `SysDictTypeController.java:89-100` |
| PUT | `/system/dict/type` | `edit` | 修改类型 | `SysDictTypeController.java:105-116` |
| DELETE | `/system/dict/type/{dictIds}` | `remove` | 批量删除 | `SysDictTypeController.java:121-128` |
| DELETE | `/system/dict/type/refreshCache` | `refreshCache` | 刷新字典缓存 | `SysDictTypeController.java:133-140` |
| GET | `/system/dict/type/optionselect` | `optionselect` | 类型下拉（全量） | `SysDictTypeController.java:145-150` |
| GET | `/system/dict/type/batchDictData` | `batchGenCode` | 按类型批量导出枚举代码 zip | `SysDictTypeController.java:152-159` |
| POST | `/system/dict/type/export` | `export` | 导出 Excel | `SysDictTypeController.java:66-74` |

**字典数据 `/system/dict/data`**

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/dict/data/list` | `list` | 分页查询字典数据 | `SysDictDataController.java:55-62` |
| GET | `/system/dict/data/{dictCode}` | `getInfo` | 数据详情 | `SysDictDataController.java:77-82` |
| GET | `/system/dict/data/type/{dictType}` | `dictType` | 按类型取全部字典项（**最常用**） | `SysDictDataController.java:87-96` |
| POST | `/system/dict/data` | `add` | 新增字典项 | `SysDictDataController.java:101-108` |
| PUT | `/system/dict/data` | `edit` | 修改字典项 | `SysDictDataController.java:113-120` |
| DELETE | `/system/dict/data/{dictCodes}` | `remove` | 批量删除 | `SysDictDataController.java:125-132` |
| POST | `/system/dict/data/export` | `export` | 导出 Excel | `SysDictDataController.java:64-72` |

### 9.2 参数与返回结构推断

**GET /system/dict/type/list**
- 依据 `:59` 返回 `TableDataInfo` + `:61` `startPage()`，分页。
- Query：`dictName`、`dictType`、`status`、`params[beginTime]`、`params[endTime]`（`SysDictTypeMapper.xml`）。
- 行字段（`SysDictType.java`）：`dictId`、`dictName`、`dictType`、`status`、`sysDictData`（`List<SysDictData>`，仅批量导出时填充）+ `BaseEntity`。

**GET /system/dict/type/{dictId}** → `AjaxResult.data = SysDictType`。

**POST/PUT /system/dict/type** → `@RequestBody @Validated SysDictType`（`:92`、`:108`）；重复校验 `checkDictTypeUnique`（`:94-97`、`:110-113`）；返回 `AjaxResult`。

**DELETE /system/dict/type/{dictIds}** → 路径 `Long[]`；无论成败均 `success()`（`:126-127` 未判返回值，失败也不会报错——前端需以列表刷新结果为准）。

**DELETE /system/dict/type/refreshCache** → 无参，返回 `AjaxResult.success()`（`:138-139`）。

**GET /system/dict/type/optionselect** → `AjaxResult.data = SysDictType[]`。

**GET /system/dict/type/batchDictData**
- Query：`dictTypes`（**逗号分隔字符串**，`:153` `String dictTypes`，后端 `Convert.toStrArray` 拆分，`:155`）。
- 返回：`application/octet-stream` 的 zip（`qdata.zip`，`:169-171`），非 JSON。

**GET /system/dict/data/list**
- 依据 `:57` `TableDataInfo` + `:59` `startPage()`，分页。
- Query：`dictType`（必传，父页面字典类型）、`dictLabel`、`status`（`SysDictDataMapper.xml`）+ 分页。
- 行字段（`SysDictData.java`）：`dictCode`、`dictSort`、`dictLabel`、`dictValue`、`dictType`、`cssClass`、`listClass`、`isDefault`、`status` + `BaseEntity`。

**GET /system/dict/data/type/{dictType}**
- 返回 `AjaxResult.data = SysDictData[]`；查不到时返回空数组而非 null（`:91-95`）。
- 该接口**无 `@PreAuthorize`**（`:87`），可供全站下拉复用一个字典。

**POST/PUT /system/dict/data** → `@RequestBody @Validated SysDictData`（`:104`、`:116`）；`SysDictData` 无 `@NotBlank`（仅 `@Excel`），实体级校验不拦截空值；返回 `AjaxResult`。

**DELETE /system/dict/data/{dictCodes}** → 路径 `Long[]`；恒 `success()`（`:130-131`）。

### 9.3 数据依赖

1. 字典类型列表：`GET /system/dict/type/list`。
2. 点击「字典数据」进入子页：先 `GET /system/dict/type/{dictId}`（拿 `dictType` 显示）再 `GET /system/dict/data/list?dictType=xxx`。
3. 全站下拉枚举：`GET /system/dict/data/type/{dictType}`（建议前端做内存缓存，键为 dictType）。
4. 新增/修改后的缓存一致性：`DELETE /system/dict/type/refreshCache`（`:133-140`）；`DELETE /system/config/refreshCache` 是参数缓存，勿混用。

### 9.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `status`（类型/数据） | `0` / `1` | 正常 / 停用 | `SysDictType.java`、`SysDictData.java` |
| `isDefault` | `Y` / `N` | 是 / 否 默认 | `SysDictData.java`（`readConverterExp="Y=是,N=否"`） |
| `listClass` | 字符串 | 表格回显样式（如 `default`/`primary`/`danger`），源码无数值枚举 | `SysDictData.java:listClass` |
| `cssClass` | 字符串 | 自定义样式类 | `SysDictData.java:cssClass` |

### 9.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:dict:list` | 类型列表 + 数据列表 | 菜单 105；`SysDictTypeController.java:57`、`SysDictDataController.java:55` |
| `system:dict:query` | 类型/数据详情 | 菜单 1025；`:79`、`:77` |
| `system:dict:add` | 新增类型/数据 | 菜单 1026；`:89`、`:101` |
| `system:dict:edit` | 修改类型/数据 | 菜单 1027；`:105`、`:113` |
| `system:dict:remove` | 删除类型/数据、刷新缓存 | 菜单 1028；`:121`、`:133`、`:125` |
| `system:dict:export` | 导出 | 菜单 1029；`:67`、`:65` |
| （无） | `optionselect`、`batchDictData`、`/data/type/{dictType}` | `:145`、`:152`、`:87` |

---

## 10. 参数设置

页面：`sys/system/config/index`，权限码前缀 `system:config`。

### 10.1 接口明细（8 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/config/list` | `list` | 分页查询参数 | `SysConfigController.java:52-59` |
| GET | `/system/config/{configId}` | `getInfo` | 参数详情 | `SysConfigController.java:74-79` |
| GET | `/system/config/configKey/{configKey}` | `getConfigKey` | 按键名取参数值 | `SysConfigController.java:84-88` |
| POST | `/system/config` | `add` | 新增参数 | `SysConfigController.java:93-104` |
| PUT | `/system/config` | `edit` | 修改参数 | `SysConfigController.java:109-120` |
| DELETE | `/system/config/{configIds}` | `remove` | 批量删除 | `SysConfigController.java:125-132` |
| DELETE | `/system/config/refreshCache` | `refreshCache` | 刷新参数缓存 | `SysConfigController.java:137-144` |
| POST | `/system/config/export` | `export` | 导出 Excel | `SysConfigController.java:61-69` |

### 10.2 参数与返回结构推断

**GET /system/config/list**
- 依据 `:54` `TableDataInfo` + `:56` `startPage()`，分页。
- Query：`configName`、`configKey`、`configType`、`params[beginTime]`、`params[endTime]`（`SysConfigMapper.xml`）。
- 行字段（`SysConfig.java`）：`configId`、`configName`、`configKey`、`configValue`、`configType` + `BaseEntity`。

**GET /system/config/{configId}** → `AjaxResult.data = SysConfig`。

**GET /system/config/configKey/{configKey}**
- 返回 `AjaxResult.data = String`（参数值本身，不是对象）；无 `@PreAuthorize`（`:84`）。
- 证据：`:87` `success(configService.selectConfigByKey(configKey))`。

**POST/PUT /system/config** → `@RequestBody @Validated SysConfig`（`:96`、`:112`）；`checkConfigKeyUnique` 重复 → 500（`:98-101`、`:114-117`）；返回 `AjaxResult`。

**DELETE /system/config/{configIds}** → 恒 `success()`（`:130-131`）。

**DELETE /system/config/refreshCache** → 无参；`AjaxResult.success()`。

**POST /system/config/export** → 入参 `SysConfig`（Query），Excel 二进制（`:66-68`）。

### 10.3 数据依赖

- 列表 `GET /system/config/list`。
- 单值读取（如页脚版权、注册开关）用 `GET /system/config/configKey/{configKey}`。
- 参数键示例（源码中真实出现）：`sys.account.registerUser`（`SysRegisterController.java:46`）；`sys.account.captchaEnabled` 未确认（`CaptchaController.java:68` 只调方法）。

### 10.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `configType` | `Y` / `N` | 系统内置 / 否 | `SysConfig.java`（`readConverterExp="Y=yes,N=no"`） |

### 10.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:config:list` | 列表 | 菜单 106；`SysConfigController.java:52` |
| `system:config:query` | 详情 | 菜单 1030；`:74` |
| `system:config:add` | 新增 | 菜单 1031；`:93` |
| `system:config:edit` | 修改 | 菜单 1032；`:109` |
| `system:config:remove` | 删除、刷新缓存 | 菜单 1033；`:125`、`:137` |
| `system:config:export` | 导出 | 菜单 1034；`:62` |
| （无） | `configKey/{configKey}` | `:84` |

---

## 11. 通知公告

页面：`sys/system/notice/index`，权限码前缀 `system:notice`。
子视图：公告详情、首页弹窗公告（`alertNotice`）。

### 11.1 接口明细（7 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/notice/list` | `list` | 分页查询公告 | `SysNoticeController.java:71-77` |
| GET | `/system/notice/sortList` | `sortList` | 分页+置顶优先排序 | `SysNoticeController.java:84-95` |
| GET | `/system/notice/alertNotice` | `alertNotice` | 取当前生效的弹窗公告 | `SysNoticeController.java:102-114` |
| GET | `/system/notice/one` | `getInfo` | 按 `noticeId` 取详情 | `SysNoticeController.java:121-125` |
| POST | `/system/notice` | `add` | 新增公告（同时 WebSocket 广播） | `SysNoticeController.java:131-144` |
| PUT | `/system/notice` | `edit` | 修改公告 | `SysNoticeController.java:151-175` |
| DELETE | `/system/notice/{noticeIds}` | `remove` | 批量删除 | `SysNoticeController.java:182-186` |

### 11.2 参数与返回结构推断

**GET /system/notice/list**
- 依据 `:72` `TableDataInfo` + `:74` `startPage()`，分页。
- Query：`noticeTitle`、`noticeType`、`createBy`（`SysNoticeMapper.xml` 条件）+ 分页。
- 行字段（`SysNotice.java`）：`noticeId`、`noticeTitle`、`noticeType`、`noticeContent`、`status`、`topFlag`、`alertFlag`、`alertStartTime`、`alertEndTime`、`noticeContentText` + `BaseEntity`。

**GET /system/notice/sortList**
- 分页，但排序被**硬编码**为 `top_flag desc, create_time desc`（`:90-92`），前端传 `orderByColumn` 无效。
- Query 同 `/list`。注意 `@PreAuthorize('system:notice:list')` 已被注释（`:83`），即**无权限码**。
- 返回 `TableDataInfo`。

**GET /system/notice/alertNotice**
- 无参。后端固定条件：`alertFlag=1`、`status="1"`、`params.efftectTime = now`（`:105-109`，注意源码拼写 `efftectTime`）。
- 返回 `AjaxResult.data = SysNotice`（取第一条），无匹配时 `AjaxResult.success()` 无 data（`:110-113`）→ 前端必须判空 `data` 是否为 undefined。
- **重要**：`status` 取 `"1"`。按 `SysNotice.status` 注释 `0=正常,1=关闭`，即该接口实际取的是「已关闭」状态公告，疑似历史遗留；前端联调需与后端确认（本条列入未确认清单）。

**GET /system/notice/one**
- 参数名是 **`noticeId`**（`@RequestParam Long noticeId`，`:122`），**不是**路径参数。
- 调用：`/system/notice/one?noticeId=1`（旧前端一致，`qdata-ui/src/api/system/system/notice.js`）。
- 返回 `AjaxResult.data = SysNotice`。

**POST/PUT /system/notice**
- 请求体 `@RequestBody @Validated SysNotice`（`:132`、`:152`）；`SysNotice` 无 `@NotBlank`（仅字段注释），实体校验不拦截空值。
- 副作用：新增/修改都会 `webSocketMessageServer.broadcastMessage(...)`（`:135-140`、`:155-160`）；修改还会额外 `messageService.save(...)` 插入一条测试消息（`:162-172`，硬编码标题 `"Test"`、内容 `"Test content"`）——**联调会看到脏数据**。
- 返回：`AjaxResult`。

**DELETE /system/notice/{noticeIds}** → 路径 `Long[]`；返回 `AjaxResult`。

### 11.3 数据依赖

- 列表 `GET /system/notice/list`（或置顶优先用 `/sortList`）。
- 详情 `GET /system/notice/one?noticeId=`。
- 登录后首页弹窗：`GET /system/notice/alertNotice`（无权限码，登录后即可调用）。

### 11.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `noticeType` | `1` / `2` | 通知 / 公告 | `SysNotice.java`（`Announcement Type (1=notification, 2=announcement)`） |
| `status` | `0` / `1` | 正常 / 关闭 | `SysNotice.java`（`0=normal, 1=closed`） |
| `topFlag` | `0` / `1` | 不置顶 / 置顶 | `SysNotice.java` |
| `alertFlag` | `0` / `1` | 不弹窗 / 弹窗 | `SysNotice.java` |
| `alertStartTime`/`alertEndTime` | datetime | 弹窗生效区间 | `SysNotice.java` |

### 11.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:notice:list` | 列表（`/list` 实际无注解，`/sortList` 注解被注释） | 菜单 107；`SysNoticeController.java:71`（无注解） |
| `system:notice:query` | 详情 | 菜单 1035；`:120` |
| `system:notice:add` | 新增 | 菜单 1036；`:129` |
| `system:notice:edit` | 修改 | 菜单 1037；`:149` |
| `system:notice:remove` | 删除 | 菜单 1038；`:180` |
| （无） | `list`、`sortList`、`alertNotice` | `:71,84,102` |

---

## 12. 操作日志

页面：`sys/monitor/operlog/index`（菜单 500，父级「日志管理」menu_id=108），权限码前缀 `monitor:operlog`。

### 12.1 接口明细（4 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/monitor/operlog/list` | `list` | 分页查询操作日志 | `SysOperlogController.java:49-56` |
| DELETE | `/monitor/operlog/{operIds}` | `remove` | 批量删除 | `SysOperlogController.java:68-74` |
| DELETE | `/monitor/operlog/clean` | `clean` | 清空全部 | `SysOperlogController.java:76-83` |
| POST | `/monitor/operlog/export` | `export` | 导出 Excel | `SysOperlogController.java:58-66` |

### 12.2 参数与返回结构推断

**GET /monitor/operlog/list**
- 依据 `:51` `TableDataInfo` + `:53` `startPage()`，分页。
- Query：

| 参数 | 类型 | 说明 | 依据 |
| --- | --- | --- | --- |
| `title` | string | 操作模块（模糊） | `SysOperLogMapper.xml` |
| `operName` | string | 操作人（模糊） | 同上 |
| `operIp` | string | 操作 IP | 同上 |
| `businessType` | int | 单个业务类型 | 同上 |
| `businessTypes` | int[] | 多业务类型（前端传数组，序列化为 `businessTypes[]=`? 见备注） | 同上 `<if test="businessTypes != null and businessTypes.length > 0">` |
| `status` | int | `0` 正常 / `1` 异常 | `SysOperLog.java` |
| `params[beginTime]` / `params[endTime]` | string | 操作时间范围 | `SysOperLogMapper.xml` |

- 行字段（`SysOperLog.java`）：`operId`、`title`、`businessType`、`businessTypes`、`method`、`requestMethod`、`operatorType`、`operName`、`deptName`、`operUrl`、`operIp`、`operLocation`、`operParam`、`jsonResult`、`status`、`errorMsg`、`operTime`、`costTime`。
- 备注：`businessTypes` 为数组，旧前端 `tansParams` 只处理一层嵌套对象（`qdata-ui/src/utils/anivia.js`），数组会走 `String(value)` 分支（`1,2`），后端 Spring 对 `businessTypes=1,2` 的 `Integer[]` 绑定可用，但清单未给出实际调用样例——以联调为准（列入未确认清单）。

**DELETE /monitor/operlog/{operIds}** → 路径 `Long[]`，逗号分隔；返回 `AjaxResult`。

**DELETE /monitor/operlog/clean** → 无参；`AjaxResult.success()`。

**POST /monitor/operlog/export** → 入参 `SysOperLog`（Query），返回 Excel 二进制（`:63-65`）。

### 12.3 数据依赖

- 单接口页面：`GET /monitor/operlog/list` 即可渲染。
- 「详情」抽屉直接用列表行数据（无单条详情接口，清单中 `/monitor/operlog/{id}` 仅 DELETE）。

### 12.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `businessType` | `0` 其它 | | `SysOperLog.java` `readConverterExp` 原文 |
| | `1` 新增 | |
| | `2` 修改 | |
| | `3` 删除 | |
| | `4` 授权 | |
| | `5` 导出 | |
| | `6` 导入 | |
| | `7` 强退 | |
| | `8` 生成代码 | |
| | `9` 清空数据 | |
| `operatorType` | `0` 其它 / `1` 后台用户 / `2` 手机端用户 | | 同上 |
| `status` | `0` 正常 / `1` 异常 | | 同上 |
| `costTime` | long（ms） | 耗时 | 同上 |

### 12.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `monitor:operlog:list` | 列表 | 菜单 500；`SysOperlogController.java:49` |
| `monitor:operlog:query` | 详情（本控制器未使用，仅菜单 1039 存在） | 菜单 1039 |
| `monitor:operlog:remove` | 删除、清空 | 菜单 1040；`:69,77` |
| `monitor:operlog:export` | 导出 | 菜单 1041；`:59` |

---

## 13. 登录日志

页面：`sys/monitor/logininfor/index`，权限码前缀 `monitor:logininfor`。

### 13.1 接口明细（5 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/monitor/logininfor/list` | `list` | 分页查询登录日志 | `SysLogininforController.java:53-60` |
| DELETE | `/monitor/logininfor/{infoIds}` | `remove` | 批量删除 | `SysLogininforController.java:72-78` |
| DELETE | `/monitor/logininfor/clean` | `clean` | 清空 | `SysLogininforController.java:80-87` |
| GET | `/monitor/logininfor/unlock/{userName}` | `unlock` | 账户解锁（清密码错误计数） | `SysLogininforController.java:89-96` |
| POST | `/monitor/logininfor/export` | `export` | 导出 Excel | `SysLogininforController.java:62-70` |

### 13.2 参数与返回结构推断

**GET /monitor/logininfor/list**
- 依据 `:55` `TableDataInfo` + `:57` `startPage()`，分页。
- Query：`userName`、`ipaddr`、`status`、`params[beginTime]`、`params[endTime]`（`SysLogininforMapper.xml`）。
- 行字段（`SysLogininfor.java`）：`infoId`、`userName`、`status`、`ipaddr`、`loginLocation`、`browser`、`os`、`msg`、`loginTime`。

**DELETE /monitor/logininfor/{infoIds}** → 路径 `Long[]`；返回 `AjaxResult`。

**DELETE /monitor/logininfor/clean** → 无参；`AjaxResult.success()`。

**GET /monitor/logininfor/unlock/{userName}**
- 路径参数 `userName`（登录名，不是 userId）。副作用：`passwordService.clearLoginRecordCache(userName)`（`:94`）。
- 返回 `AjaxResult.success()`。无请求体。

**POST /monitor/logininfor/export** → 入参 `SysLogininfor`（Query），Excel 二进制。

### 13.3 数据依赖

- 单接口页面：`GET /monitor/logininfor/list`。
- 「解锁」按钮仅在 `status='1'`（失败）行出现，调用后刷新列表。

### 13.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `status` | `0` / `1` | 成功 / 失败 | `SysLogininfor.java`（`0=success, 1=failure`） |

### 13.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `monitor:logininfor:list` | 列表 | 菜单 501；`SysLogininforController.java:53` |
| `monitor:logininfor:query` | 详情（本控制器未使用） | 菜单 1042 |
| `monitor:logininfor:remove` | 删除、清空 | 菜单 1043；`:72,80` |
| `monitor:logininfor:export` | 导出 | 菜单 1044；`:63` |
| `monitor:logininfor:unlock` | 账户解锁 | 菜单 1045；`:89` |

---

## 14. 在线用户

页面：`sys/monitor/online/index`，权限码前缀 `monitor:online`。

### 14.1 接口明细（2 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/monitor/online/list` | `list` | 在线会话列表（**分页包装但无 SQL 分页**） | `SysUserOnlineController.java:56-85` |
| DELETE | `/monitor/online/{tokenId}` | `forceLogout` | 强退单个会话 | `SysUserOnlineController.java:90-97` |

### 14.2 参数与返回结构推断

**GET /monitor/online/list**
- 参数：`ipaddr`（string，可选）、`userName`（string，可选），均为 **Query**（`list(String ipaddr, String userName)`，`:58`）。
- 返回：`TableDataInfo`（`getDataTable(userOnlineList)`，`:84`）→ `{total, rows, code, msg}`。
- **关键**：数据来自 Redis 全量 `LOGIN_TOKEN_KEY*` 扫描（`:60`）后在内存过滤，**没有** `startPage()`（`:58-84` 无分页调用），因此 `total` = 当前内存列表长度，`pageNum/pageSize` 参数**无效**，前端应做一次性全量展示或本地分页。
- 行字段（`SysUserOnline.java`）：`tokenId`、`deptName`、`userName`、`ipaddr`、`loginLocation`、`browser`、`os`、`loginTime`（**Long 时间戳，不是格式化字符串**）。

**DELETE /monitor/online/{tokenId}**
- 路径参数 `tokenId`（会话 ID，即列表行的 `tokenId`）。
- 返回 `AjaxResult.success()`。
- 注意：菜单 1047 存在 `monitor:online:batchLogout`（批量强退）权限码，但**后端未实现批量接口**（仅有单条），批量只能前端循环调用（列入未确认清单）。

### 14.3 数据依赖

- 单接口页面：`GET /monitor/online/list`。
- 行内 `tokenId` 是强退的唯一入参，必须列在表格列（可隐藏）。

### 14.4 状态与操作枚举

- 无枚举字段。`loginTime` 为 `Long` 毫秒时间戳（`SysUserOnline.java`），前端需自行格式化。

### 14.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `monitor:online:list` | 列表 | 菜单 109；`SysUserOnlineController.java:56` |
| `monitor:online:query` | 查询（本控制器未使用） | 菜单 1046 |
| `monitor:online:forceLogout` | 单条强退 | 菜单 1048；`:90` |
| `monitor:online:batchLogout` | 批量强退（**后端无对应接口**） | 菜单 1047 |

---

## 15. 定时任务（跨模块页面）

页面：`sys/monitor/job/index`（菜单 110），任务日志子页 `job/log`（实际路径 `/monitor/jobLog`）。
**接口不在 `模块 = system`**：控制器位于 `qdata-framework/qdata-quartz`，清单中 `模块 = framework/qdata-quartz`，共 13 条（任务 8 + 日志 5）。本节接口数记为 **0（system 模块）**，下列明细供页面实现时直接使用。

### 15.1 接口明细（跨模块 13 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/monitor/job/list` | `SysJobController.list` | 分页查询任务 | `SysJobController.java:57-59` |
| GET | `/monitor/job/{jobId}` | `getInfo` | 任务详情 | `SysJobController.java:82-84` |
| POST | `/monitor/job` | `add` | 新增任务 | `SysJobController.java:92-95` |
| PUT | `/monitor/job` | `edit` | 修改任务 | `SysJobController.java:133-136` |
| PUT | `/monitor/job/changeStatus` | `changeStatus` | 启用/暂停 | `SysJobController.java:174-177` |
| PUT | `/monitor/job/run` | `run` | 立即执行一次 | `SysJobController.java:187-190` |
| DELETE | `/monitor/job/{jobIds}` | `remove` | 批量删除 | `SysJobController.java:200-203` |
| POST | `/monitor/job/export` | `export` | 导出 Excel | `SysJobController.java:69-72` |
| GET | `/monitor/jobLog/list` | `SysJobLogController.list` | 分页查询任务日志 | `SysJobLogController.java:51-53` |
| GET | `/monitor/jobLog/{jobLogId}` | `getInfo` | 日志详情 | `SysJobLogController.java:76-78` |
| DELETE | `/monitor/jobLog/{jobLogIds}` | `remove` | 批量删除 | `SysJobLogController.java:87-90` |
| DELETE | `/monitor/jobLog/clean` | `clean` | 清空 | `SysJobLogController.java:98-101` |
| POST | `/monitor/jobLog/export` | `export` | 导出 Excel | `SysJobLogController.java:63-66` |

### 15.2 参数与返回结构推断

**GET /monitor/job/list**
- 依据 `TableDataInfo` 返回 + `startPage()`（`SysJobController.java:58-60`），分页。
- Query：`jobName`、`jobGroup`、`status`（`SysJob` 字段，`qdata-quartz` 的 `SysJobMapper`）。
- 行字段（`SysJob.java`）：`jobId`、`jobName`、`jobGroup`、`invokeTarget`、`cronExpression`、`misfirePolicy`、`concurrent`、`status` + `BaseEntity`。

**POST/PUT /monitor/job**
- 请求体 `@RequestBody SysJob`（`:95`、`:136`），**无 `@Validated`**，必填由业务逻辑与 `TaskException` 抛出。
- 返回 `AjaxResult`；`changeStatus` 与 `run` 同样是 `@RequestBody SysJob`（`:177`、`:190`），请求体只需 `{jobId, status}` / `{jobId, jobGroup}`。

**DELETE /monitor/job/{jobIds}** → 路径 `Long[]`；返回 `AjaxResult`。

**GET /monitor/jobLog/list**
- 依据 `TableDataInfo` + `startPage()`（`SysJobLogController.java:52-54`），分页。
- Query：`jobName`、`jobGroup`、`status`、`params[beginTime]`/`params[endTime]`（时间字段 `startTime`/`stopTime`）。
- 行字段（`SysJobLog.java`）：`jobLogId`、`jobName`、`jobGroup`、`invokeTarget`、`jobMessage`、`status`、`exceptionInfo`、`startTime`、`stopTime`。

### 15.3 数据依赖

1. 任务列表：`GET /monitor/job/list`。
2. 新增/修改弹窗：`GET /monitor/job/{jobId}`（修改）。
3. 日志页签：`GET /monitor/jobLog/list`（可按 `jobName` 过滤）。
4. 任务组下拉：无独立接口，取 `SysJob.jobGroup` 字典值（默认 `DEFAULT`/`SYSTEM`，源码未给枚举，见第 24 节 U20）。

### 15.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `status` | `0` / `1` | 正常 / 暂停 | `SysJob.java`（`0=正常,1=暂停`） |
| `misfirePolicy` | `0` 默认 / `1` 立即触发执行 / `2` 触发一次执行 / `3` 不触发立即执行 | 计划策略 | `SysJob.java` `readConverterExp` 原文 |
| `concurrent` | `0` 允许 / `1` 禁止 | 是否并发执行 | `SysJob.java` |
| 日志 `status` | `0` 正常 / `1` 失败 | 执行状态 | `SysJobLog.java` |

### 15.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `monitor:job:list` | 任务列表、任务日志列表 | 菜单 110；`SysJobController.java:57`、`SysJobLogController.java:51` |
| `monitor:job:query` | 任务/日志详情 | 菜单 1049；`:82`、`:76` |
| `monitor:job:add` | 新增 | 菜单 1050；`:92` |
| `monitor:job:edit` | 修改 | 菜单 1051；`:133` |
| `monitor:job:remove` | 删除、清空日志 | 菜单 1052；`:200`、`:87,98` |
| `monitor:job:changeStatus` | 改状态、立即执行 | 菜单 1053；`:174,187` |
| `monitor:job:export` | 导出任务/日志 | 菜单 1054；`:69`、`:63` |

## 16. 服务监控

页面：`sys/monitor/server/index`，权限码前缀 `monitor:server`。

### 16.1 接口明细（1 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/monitor/server` | `ServerController.getInfo` | 服务器 CPU/内存/JVM/磁盘信息 | `ServerController.java:37-44` |

### 16.2 参数与返回结构推断

- 请求参数：无（方法无入参，`:39`）。
- 返回：`AjaxResult.data = Server`（`com.tech.qiantong.qdata.config.web.domain.Server`，`:41-43`）。
- `Server` 结构（`Server.copyTo()` 填充，字段名以该类为准，**未逐个确认**）：通常包含 `cpu{cpuNum,used,sys,free}`、`mem{total,used,free}`、`jvm{total,used,free,version,home,runTime,startTime}`、`sys{computerName,computerIp,osName,osArch,userDir}`、`sysFiles[{dirName,sysTypeName,typeName,total,free,used,usage}]`。
- 风险：本章字段结构未在本次只读分析中逐字段核对 `Server.java`，前端应以实际响应为准（列入未确认清单）。

### 16.3 数据依赖

- 单接口页面：进入即 `GET /monitor/server`；无下拉依赖。建议 30s 轮询（源码无缓存/无刷新接口）。

### 16.4 状态与操作枚举

- 无枚举字段。单位说明：源码未在接口层做单位换算，数值多为字节/百分比原值（未确认 `Server.java` 具体换算）。

### 16.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `monitor:server:list` | 唯一接口 | 菜单 112；`ServerController.java:37` |

---

## 17. 缓存监控

页面：`sys/monitor/cache/index`（菜单 113），权限码前缀 `monitor:cache`。

### 17.1 接口明细（2 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/monitor/cache` | `CacheController.getInfo` | Redis 概况 + 命令统计 | `CacheController.java:56-78` |
| DELETE | `/monitor/cache/clearCacheAll` | `clearCacheAll` | 清空全部缓存 | `CacheController.java:121-128` |

### 17.2 参数与返回结构推断

**GET /monitor/cache**
- 依据 `:57` `@GetMapping()`（无子路径）+ 返回 `AjaxResult.success(result)`（`:77`），判定为对象接口，非分页。
- 参数：无。返回 `AjaxResult.data` 为 `Map`，三个键（`:64-76`）：

| 键 | 类型 | 说明 | 依据 |
| --- | --- | --- | --- |
| `info` | object | `redisTemplate.execute(connection.info())` 的 Properties 全量（redis_version、uptime_in_days、used_memory 等） | `:60,65` |
| `dbSize` | number | key 总数 | `:62,66` |
| `commandStats` | array | `[{name, value}]`，`name` 去掉 `cmdstat_` 前缀，`value` 为 calls 次数（字符串） | `:68-75` |

- 前端映射建议：卡片区读 `info`，饼图直接吃 `commandStats`（`name`/`value` 已是 ECharts 友好结构）。

**DELETE /monitor/cache/clearCacheAll**
- 无参。返回 `AjaxResult.success()`；实际执行 `keys("*")` 后删除（`:125-126`），**高危**，需二次确认。

### 17.3 数据依赖

- 页面首屏：`GET /monitor/cache`。
- 「缓存列表」子页依赖 `GET /monitor/cache/getNames`（见第 18 节）。

### 17.4 状态与操作枚举

- 无枚举字段。缓存名与展示名固定映射见 18.4（`CacheController.java:45-54`）。

### 17.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `monitor:cache:list` | 本页两个接口 | 菜单 113；`CacheController.java:56,121` |

---

## 18. 缓存列表

页面：`sys/monitor/cache/list`（菜单 114），与「缓存监控」共用 `monitor:cache:list`。

### 18.1 接口明细（5 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/monitor/cache/getNames` | `cache` | 缓存分类列表（固定 7 项） | `CacheController.java:80-85` |
| GET | `/monitor/cache/getKeys/{cacheName}` | `getCacheKeys` | 某分类下的 key 集合 | `CacheController.java:87-93` |
| GET | `/monitor/cache/getValue/{cacheName}/{cacheKey}` | `getCacheValue` | 某 key 的值 | `CacheController.java:95-102` |
| DELETE | `/monitor/cache/clearCacheName/{cacheName}` | `clearCacheName` | 按分类清空 | `CacheController.java:104-111` |
| DELETE | `/monitor/cache/clearCacheKey/{cacheKey}` | `clearCacheKey` | 按 key 删除 | `CacheController.java:113-119` |

### 18.2 参数与返回结构推断

**GET /monitor/cache/getNames**
- 无参。返回 `AjaxResult.data = SysCache[]`，**只有 `cacheName` 与 `remark` 有值**（`new SysCache(key, 展示名)`，`:47-53`）。
- 固定 7 项（顺序即数组顺序，`:47-53`）：

| cacheName（Redis 前缀） | remark（展示名，源码原文） |
| --- | --- |
| `login_tokens:`（`CacheConstants.LOGIN_TOKEN_KEY`） | `User Info` |
| `sys_config:` | `Config Info` |
| `sys_dict:` | `Data Dictionary` |
| `captcha_codes:` | `Captcha` |
| `repeat_submit:` | `Repeat Submit` |
| `rate_limit:` | `Rate Limit` |
| `pwd_err_cnt:` | `Password Error Count` |

> 说明：`CacheConstants` 常量实际值未逐个核对源码（列入未确认清单），下表值取自 RuoYi 同名常量约定；前端应直接用接口返回的 `cacheName`，**不要硬编码**。

**GET /monitor/cache/getKeys/{cacheName}**
- 路径参数 `cacheName`（上一次 `getNames` 返回值）。
- 返回 `AjaxResult.data = string[]`（`TreeSet` 有序，`:92`）。注意后端用 `redisTemplate.keys(cacheName + "*")`（`:91`），返回值是**完整 key**（含前缀）。

**GET /monitor/cache/getValue/{cacheName}/{cacheKey}**
- 路径参数：`cacheName`（分类前缀）+ `cacheKey`（完整 key）。**两个都必须传**。
- 返回 `AjaxResult.data = SysCache{cacheName, cacheKey, cacheValue}`（`:99-101`）。
- 注意：取值用 `redisTemplate.opsForValue().get(cacheKey)`（`:99`），即 `cacheKey` 必须是完整 key（`getKeys` 返回的元素原样回传）。

**DELETE /monitor/cache/clearCacheName/{cacheName}** → 返回 `AjaxResult.success()`；按前缀批量删（`:108-109`）。
**DELETE /monitor/cache/clearCacheKey/{cacheKey}** → 返回 `AjaxResult.success()`；需完整 key（`:117`）。

### 18.3 数据依赖

1. `GET /monitor/cache/getNames` → 左侧分类树/表格。
2. 点击分类 → `GET /monitor/cache/getKeys/{cacheName}` → key 列表。
3. 点击 key → `GET /monitor/cache/getValue/{cacheName}/{cacheKey}` → 键值详情。
- 依据：`CacheController.java:82-102`（三级联动，无其他接口）。

### 18.4 状态与操作枚举

- 无状态字段。`SysCache` 字段：`cacheName`、`cacheKey`、`cacheValue`、`remark`（`SysCache.java:字段`）。

### 18.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `monitor:cache:list` | 本节 5 个接口全部使用 | 菜单 114；`CacheController.java:80,87,95,104,113` |

---

## 19. 代码生成（跨模块页面）

页面：`sys/tool/gen/index`（菜单 116），权限码前缀 `tool:gen`。
**接口不在 `模块 = system`**：`qdata-framework/qdata-generator`，清单 13 条。本节接口数记为 **0（system 模块）**。

### 19.1 接口明细（跨模块 13 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/tool/gen/list` | `genList` | 分页查询已导入表 | `GenController.java:69-71` |
| GET | `/tool/gen/{tableId}` | `getInfo` | 表配置详情 | `GenController.java:81-83` |
| GET | `/tool/gen/db/list` | `dataList` | 分页查询数据库表（未导入） | `GenController.java:103-105` |
| GET | `/tool/gen/column/{tableId}` | `columnList` | 字段列表（分页包装） | `GenController.java:115-117` |
| POST | `/tool/gen/importTable` | `importTableSave` | 导入表（可多张） | `GenController.java:129-132` |
| POST | `/tool/gen/createTable` | `createTableSave` | 执行建表 SQL（仅 admin） | `GenController.java:144-147` |
| PUT | `/tool/gen` | `editSave` | 保存生成配置 | `GenController.java:182-185` |
| DELETE | `/tool/gen/{tableIds}` | `remove` | 批量删除 | `GenController.java:195-198` |
| GET | `/tool/gen/preview/{tableId}` | `preview` | 预览生成代码 | `GenController.java:207-209` |
| GET | `/tool/gen/download/{tableName}` | `download` | 下载生成代码 zip | `GenController.java:218-221` |
| GET | `/tool/gen/genCode/{tableName}` | `genCode` | 生成到自定义路径 | `GenController.java:230-233` |
| GET | `/tool/gen/synchDb/{tableName}` | `synchDb` | 同步表结构 | `GenController.java:242-245` |
| GET | `/tool/gen/batchGenCode` | `batchGenCode` | 批量生成 zip | `GenController.java:254-257` |

### 19.2 参数与返回结构推断

- `/tool/gen/list`、`/db/list`、`/column/{tableId}` 返回 `TableDataInfo{rows,total}`（`:71`、`:105`、`:117`），其余返回 `AjaxResult` 或二进制流。
- 查询参数来自 `GenTable`（`GenTable.java`）：`tableName`、`tableComment`、`className`、`tplCategory`、`tplWebType`、`packageName`、`moduleName`、`businessName`、`functionName`、`functionAuthor`、`genType`、`genPath`。
- `/tool/gen/importTable` 与 `/tool/gen/createTable` 的入参为 **Query/Form 字符串**：`String tables`（逗号分隔，`:132`）、`String sql`（`:147`），**不是 JSON Body**。
- `/tool/gen/batchGenCode` 入参 `String tables`（逗号分隔，`:257`）。
- `/tool/gen/editSave` 入参 `@RequestBody @Validated GenTable`（`:185`）。
- 返回二进制：`download`、`batchGenCode` 直接写 `response` 流（`:220-221`、`:256-257`）。

### 19.3 数据依赖

1. 列表：`GET /tool/gen/list`。
2. 「导入表」弹窗：`GET /tool/gen/db/list`（库表清单）→ 勾选后 `POST /tool/gen/importTable?tables=a,b`。
3. 「编辑」抽屉：`GET /tool/gen/{tableId}` + `GET /tool/gen/column/{tableId}`（字段配置）。
4. 「预览」：`GET /tool/gen/preview/{tableId}`（返回 `Map<模板名, 代码字符串>`，源码 `:209`，具体键名未确认）。

### 19.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `tplCategory` | `crud` / `tree` / `sub` | 单表 / 树表 / 主子表（源码注释：crud single table, tree tree table, sub main-sub table） | `GenTable.java`（`Template used` 注释） |
| `tplWebType` | `element-ui` / `element-plus` | 前端模板类型 | `GenTable.java` |
| `genType` | `0` / `1` | 0 zip 压缩包 / 1 自定义路径 | `GenTable.java`（`Code generation method` 注释） |

### 19.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `tool:gen:list` | 列表、库表列表、字段列表 | 菜单 116；`GenController.java:69,103,115` |
| `tool:gen:query` | 表配置详情 | 菜单 1055；`:81` |
| `tool:gen:edit` | 保存配置、同步表结构 | 菜单 1056；`:182,242` |
| `tool:gen:remove` | 删除 | 菜单 1057；`:195` |
| `tool:gen:import` | 导入表 | 菜单 1058；`:129` |
| `tool:gen:preview` | 预览 | 菜单 1059；`:207` |
| `tool:gen:code` | 下载/生成/批量生成 | 菜单 1060；`:218,230,254` |
| `admin` 角色 | 执行建表 SQL | 无菜单码；`@ss.hasRole('admin')`，`GenController.java:144` |

---

## 20. 系统接口（Swagger）

页面：`sys/tool/swagger/index`（菜单 117），权限码 `tool:swagger:list`。

### 20.1 接口明细（0 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| — | — | — | **后端无对应 Controller**：`api-inventory.csv` 中无 `swagger` 相关记录；`system_menu` 仅有一条 `tool:swagger:list` 菜单（menu_id=117） | `api-inventory.csv` 全表检索无匹配 |

### 20.2 参数与返回结构推断

- 该页面不是数据接口页，实现为**内嵌 Swagger UI 的 iframe**，本身不产生接口调用。
- 可访问的静态/文档地址（Spring Security 白名单，`SecurityConfig.java:148-161`）：
  - `/swagger-ui.html`
  - `/swagger-resources/**`
  - `/webjars/**`
  - `/*/api-docs`
  - `/v3/api-docs/**`
- 因此 iframe `src` 建议使用 `/swagger-ui.html` 或 `/swagger-ui/index.html`（**具体可用路径未确认**：需在运行环境验证 springdoc 版本对应的默认页，列入未确认清单）。
- 返回：HTML，非 `AjaxResult`。

### 20.3 数据依赖

- 无。仅需保证登录态/白名单可访问（上述路径已 `permitAll`，见 `SecurityConfig.java:148-161`）。

### 20.4 状态与操作枚举

- 无。

### 20.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `tool:swagger:list` | 菜单可见性 | 菜单 117（`system_menu.perms`） |
| — | **无后端 `@PreAuthorize` 校验**（无 Controller） | 全源码检索无 `tool:swagger:` 注解 |

---

## 21. 消息中心

页面：`sys/message/message/index`（菜单 2062，`visible='1'` 隐藏、`status='1'` 停用），权限码前缀 `system:message:message`。

### 21.1 接口明细（11 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/message/list` | `list` | 分页查询消息 | `MessageController.java:68-75` |
| GET | `/system/message/{id}` | `getInfo` | 消息详情 | `MessageController.java:87-93` |
| POST | `/system/message` | `add` | 新增消息 | `MessageController.java:95-111` |
| PUT | `/system/message` | `edit` | 修改消息 | `MessageController.java:113-130` |
| DELETE | `/system/message/{ids}` | `remove` | 批量删除 | `MessageController.java:132-140` |
| GET | `/system/message/getNum` | `getNum` | 未读消息数（当前用户） | `MessageController.java:142-149` |
| POST | `/system/message/read` | `read` | 标记单条已读 | `MessageController.java:151-155` |
| POST | `/system/message/readAll` | `readAll` | 标记全部已读 | `MessageController.java:157-161` |
| POST | `/system/message/send` | `send` | 按模板发送消息 | `MessageController.java:171-179` |
| GET | `/system/message/test` | `test` | 测试发送（可忽略） | `MessageController.java:163-169` |
| POST | `/system/message/export` | `export` | 导出 Excel | `MessageController.java:77-85` |

### 21.2 参数与返回结构推断

**GET /system/message/list**
- 依据 `:71` 返回 `CommonResult<PageResult<MessageRespVO>>` + `:72` `startPage()`，判定为分页，但**包装为 `CommonResult`**：
  `{ "code": 200, "msg": "操作成功", "data": { "rows": [...], "total": 0 } }`（`msg` 取 i18n `common.operation.success`）
- 证据：`MessageController.java:71-74`、`CommonResult.java`（code/data/msg）、`PageResult.java`（rows/total）。
- Query（`MessagePageReqVO`）：`id`、`senderId`、`receiverId`、`title`、`content`、`category`、`msgLevel`、`module`、`entityType`、`entityId`、`entityUrl`、`hasRead`、`hasRetraction`、`validFlag`、`delFlag`、`startTime`、`endTime` + 分页参数。
- 行字段（`MessageRespVO`）：`id`、`senderId`、`receiverId`、`title`、`content`、`category`、`msgLevel`、`module`、`entityType`、`entityId`、`entityUrl`、`hasRead`、`hasRetraction`、`validFlag`、`delFlag`、`createBy`、`creatorId`、`createTime`、`updateBy`、`updaterId`、`updateTime`、`remark`。
- 注意：无 `@PreAuthorize`（`：69` 注解被注释），所有登录用户可查全量消息。

**GET /system/message/{id}** → `CommonResult<MessageRespVO>`，`data` 为对象（`:90-92`）。

**POST /system/message（add）/ PUT /system/message（edit）**
- 请求体 `@Valid @RequestBody MessageSaveReqVO`（`:99`、`:117`）。
- 必填：`module` `@NotNull`（`MessageSaveReqVO.java`）。其余字段（`senderId`、`receiverId`、`entityType`、`entityId`、`entityUrl`、`hasRead`、`delFlag`）可选。
- 返回 `CommonResult<Boolean>`。

**DELETE /system/message/{ids}** → 路径 `Long[]`（`:136`）；返回 `CommonResult<Boolean>`。

**GET /system/message/getNum**
- Query：`MessagePageReqVO`（可带 `category`、`module` 等过滤）；后端强制覆写 `hasRead=未读`、`receiverId=当前用户`（`:146-147`）。
- 返回 `CommonResult<Long>`，`data` 为数字。

**POST /system/message/read**
- 参数：**Query/Form**（`read(Long id)`，`:153` 无 `@RequestBody`），调用 `/system/message/read?id=1`。
- 返回 `CommonResult<Boolean>`。

**POST /system/message/readAll**
- 参数：**Query/Form**（`readAll(Integer category, Integer module)`，`:159`）。
- 返回 `CommonResult<Boolean>`。

**POST /system/message/send**
- 请求体 `@RequestBody @Valid MessageSend`（`:173`），必填：`templateId`、`receiverId`、`data`（Map），均 `@NotNull`（`MessageSend.java`）。
- 返回 `CommonResult<Boolean>`。

**POST /system/message/export** → 入参 `MessagePageReqVO`（Query），Excel 二进制（`:81-84`）。

### 21.3 数据依赖

- 列表 `GET /system/message/list`。
- 顶栏未读角标：`GET /system/message/getNum`（建议 30s 轮询）。
- 点开消息：`POST /system/message/read?id=` → 再用 `GET /system/message/{id}` 取详情。
- 「全部已读」：`POST /system/message/readAll`。
- 模板发送：需先有模板 ID（模板管理接口见第 22 节「未归属」的 `MessageTemplateController`）。

### 21.4 状态与操作枚举

| 字段 | 取值 | 含义 | 依据 |
| --- | --- | --- | --- |
| `hasRead` | `0` / `1` | 未读 / 已读（枚举 `MessageHasReadEnums.WD`） | `MessageController.java:146`、`MessageHasReadEnums` |
| `validFlag` | `true` / `false` | 是否有效 | `MessageRespVO.java` |
| `delFlag` | int | 删除标记（值为 0/1/2 语义**未确认**） | `MessageRespVO.java`、`MessageDO` |
| `category` / `msgLevel` / `module` / `entityType` | int | 业务分类，**源码未给枚举字典**（第 24 节 U11） | `MessageSaveReqVO.java` |

### 21.5 权限码

| 权限码 | 用途 | 来源 |
| --- | --- | --- |
| `system:message:message:list` | 列表（注解被注释，实际无校验） | 菜单 2062；`MessageController.java:69` |
| `system:message:message:query` | 详情 | 菜单 2063；`:88` |
| `system:message:message:add` | 新增 | 菜单 2064；`:96` |
| `system:message:message:edit` | 修改 | 菜单 2065；`:114` |
| `system:message:message:remove` | 删除 | 菜单 2066；`:133` |
| `system:message:message:export` | 导出 | 菜单 2067；`:78` |
| （无） | `getNum`、`read`、`readAll`、`send`、`test` | `:144,152,158,172,164` |

## 22. 未归属接口（34 条）

以下接口属 `模块 = system`，但在 `system_menu` 中找不到对应页面菜单（或仅有权限码无菜单行），无法归入上述页面。按 Controller 分组，供后续补页面或直接做功能组件。

### 22.1 消息模板 `MessageTemplateController`（6 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/messageTemplate/list` | `list` | 分页查询模板 | `MessageTemplateController.java:61-68` |
| GET | `/system/messageTemplate/{id}` | `getInfo` | 模板详情 | `MessageTemplateController.java:80-86` |
| POST | `/system/messageTemplate` | `add` | 新增模板 | `MessageTemplateController.java:88-97` |
| PUT | `/system/messageTemplate` | `edit` | 修改模板 | `MessageTemplateController.java:99-109` |
| DELETE | `/system/messageTemplate/{ids}` | `remove` | 批量删除 | `MessageTemplateController.java:111-117` |
| POST | `/system/messageTemplate/export` | `export` | 导出 Excel | `MessageTemplateController.java:70-78` |

- 返回包装：`CommonResult<PageResult<MessageTemplateRespVO>>`（`:64`），即 `{code,msg,data:{rows,total}}`。
- 请求体：`@Valid @RequestBody MessageTemplateSaveReqVO`（`:92`、`:103`），必填 `category`、`msgLevel`（均 `@NotNull`，`MessageTemplateSaveReqVO.java`）。
- 行字段：`id`、`title`、`content`、`category`、`msgLevel`、`validFlag`、`delFlag`、`createBy`、`creatorId`、`createTime`、`updateBy`、`updaterId`、`updateTime`、`remark`。
- 权限码：`system:message:messageTemplate:list/query/add/edit/remove/export`（`:62,81,89,100,112,71`）。
- 页面归属：**未确认**——`system_menu` 440 条中无 `messageTemplate` 菜单行，但权限码齐全，推测为「消息中心」内的子页签（列入未确认清单 U12）。

### 22.2 CA 主体管理 `CaSubjectController`（6 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/ca/subject/list` | `list` | 分页查询主体 | `CaSubjectController.java:75-82` |
| GET | `/ca/subject/{id}` | `getInfo` | 主体详情 | `CaSubjectController.java:100-105` |
| POST | `/ca/subject` | `add` | 新增主体（生成根证书） | `CaSubjectController.java:110-134` |
| PUT | `/ca/subject` | `edit` | 修改主体 | `CaSubjectController.java:139-145` |
| DELETE | `/ca/subject/{ids}` | `remove` | 批量删除 | `CaSubjectController.java:150-156` |
| POST | `/ca/subject/export` | `export` | 导出 Excel | `CaSubjectController.java:87-95` |

- 返回：`TableDataInfo`（列表，`:77`）/`AjaxResult`（其余）。
- 请求体：`@RequestBody CaSubject`（`:113`、`:142`，**无 `@Validated`**）；实体字段：`id`、`name`、`cn`、`ou`、`o`、`l`、`st`、`c`、`certificate`、`privateKey`、`validFlag`、`delFlag`、`creatorId`（`CaSubject.java`）。
- 枚举：`validFlag` `0` 无效 / `1` 有效；`delFlag` `1` 已删除 / `0` 未删除（`CaSubject.java` 注释原文，注意与 `SysUser.delFlag` 的 `0/2` 不同）。
- 副作用：新增会用 `cn/ou/o/l/st/c` 拼 DN 生成根证书并上传文件，返回体只给影响行数（`:116-133`）。
- 权限码：`ca:subject:list/query/add/edit/remove/export`（`:75,100,110,139,150,87`）。
- 页面归属：**未确认**——`system_menu` 无 `ca/*` 菜单行（列入未确认清单 U13）。

### 22.3 CA 证书管理 `CaCertController`（6 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/ca/cert/list` | `list` | 分页查询证书 | `CaCertController.java:82-89` |
| GET | `/ca/cert/{id}` | `getInfo` | 证书详情 | `CaCertController.java:107-112` |
| POST | `/ca/cert` | `add` | 签发证书 | `CaCertController.java:117-145` |
| PUT | `/ca/cert` | `edit` | 修改证书 | `CaCertController.java:150-156` |
| DELETE | `/ca/cert/{ids}` | `remove` | 批量删除 | `CaCertController.java:161-167` |
| POST | `/ca/cert/export` | `export` | 导出 Excel | `CaCertController.java:94-102` |

- 返回同 22.2；请求体 `@RequestBody CaCert`（`:120`、`:153`）。
- 关键字段（来自 `add` 方法用法）：`subjectId`（必须，`:121` 直接取主体）、`possessor`（证书持有者，`:124`）、`validTime`（有效期，`Convert.toLong` 转换，`:133`）。
- 其余字段名**未确认**（`CaCert` 实体未逐字段读取，列入未确认清单 U13 备注）。
- 权限码：`ca:cert:list/query/add/edit/remove/export`（`:82,107,117,150,161,94`）。

### 22.4 系统内容/Logo `SystemContentController`（3 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/system/content/list` | `list` | 分页查询系统配置内容 | `SystemContentController.java:55-61` |
| GET | `/sys/content/{id}` | `getInfo` | 取系统配置详情（免登录，用于登录页 Logo） | `SystemContentController.java:63-70` |
| POST | `/system/content/edit` | `edit` | 修改系统配置 | `SystemContentController.java:83-92` |

- **包装类型不同**：返回 `CommonResult<T>`，不是 `AjaxResult`（`:58`、`:67`、`:87`）。
- 分页：`CommonResult<PageResult<SystemContentRespVO>>`，`data.rows`/`data.total`。
- 请求体：`@Valid @RequestBody SystemContentSaveReqVO`（`:87`）；字段**未确认**（VO 未逐字段读取，列入未确认清单 U14）。
- 路径注意：`getInfo` 的映射是 `"sys/content/{id}"`（无 `/system` 前缀，`：66`），实际 URL 为 `/sys/content/{id}`；且 `@PreAuthorize` 被注释（`:64-65`），**匿名可访问**——登录页展示 Logo 就靠它。
- 权限码：`system:system:content:list`（`:56`）、`system:system:content:edit`（`:84`）；`query` 码被注释。
- 页面归属：**未确认**——无对应菜单行（列入 U14）。

### 22.5 通用上传下载 `CommonController`（6 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/common/download` | `fileDownload` | 下载上传目录文件 | `CommonController.java:83-101` |
| GET | `/common/download/resource` | `resourceDownload` | 下载 `/profile` 资源 | `CommonController.java:160-179` |
| POST | `/common/upload` | `uploadFile` | 单文件上传 | `CommonController.java:106-123` |
| POST | `/common/uploads` | `uploadFiles` | 多文件上传 | `CommonController.java:128-155` |
| POST | `/common/getExcelColumn` | `getExcelColumn` | 解析 Excel 表头并转 CSV 上传 HDFS | `CommonController.java:187-207` |
| POST | `/common/getCsvColumn` | `getCsvColumn` | 解析 CSV 表头并上传 HDFS | `CommonController.java:214-232` |

- `/common/upload`：`multipart/form-data` 字段名 **`file`**（`:107`）；返回 `AjaxResult`，键 `url`、`fileName`、`newFileName`、`originalFilename`（`:114-119`）。
- `/common/uploads`：字段名 **`files`**（`:129`）；返回键 `urls`、`fileNames`、`newFileNames`、`originalFilenames`，均为**逗号拼接的字符串**（`:147-150`）。
- `/common/download`：Query `fileName`、`delete`(Boolean)；返回文件流，异常仅记录日志不抛错（`:98-100`），前端需自行判断是否 0 字节。
- `/common/getExcelColumn`：`@RequestBody ExcelColumnReqVO{excelFile, startColumn, startData}`（`:188-193`）；返回 `AjaxResult.data = ColumnRespVO{csvFile, columnList}`（`:204-206`）。
- `/common/getCsvColumn`：`@RequestBody CsvColumnReqVO{file}`（`:215-216`）；返回同上。
- 权限码：**无**（全类无 `@PreAuthorize`）。
- 页面归属：通用组件接口（头像、Excel 导入前置、ETL 取列），不单独成页。

### 22.6 OAuth2 / SSO `AuthController`（3 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| ANY | `/oauth2/codeLogin` | `codeLogin` | 授权码换 token 并免密登录 | `AuthController.java:84-158` |
| ANY | `/oauth2/getUserinfo` | `getUserinfo` | 用 accessToken 换用户信息 | `AuthController.java:231-249` |
| ANY | `/oauth2/sso/logout` | `loginOut` | 单点登出 | `AuthController.java:256-275` |

- 类级 `@RequestMapping("/oauth2")`（`AuthController.java:48-49`），方法级无 method 限定（`@RequestMapping`，故 ANY）。
- `/oauth2/codeLogin` 入参 `code`（Query，`:86`）；返回 `AjaxResult.data = String`（**裸 token 字符串**，`:157`），与 `/login` 的顶层 `token` 键不同。
- `/oauth2/getUserinfo` 入参 `accessToken`（Query）；返回 **`SoMap`（裸 Map，未包 `AjaxResult`/`CommonResult`）**（`:232-248`），前端需按 `{code,...}` 自行判断。
- `/oauth2/sso/logout` 入参 `userId`（Query）；返回 `AjaxResult.success(so)`，`data` 为上游平台响应体（`:274`）。
- 依赖配置：`oauth2.clientId/clientSecret/serverUrl/redis-prefix`（`AuthController.java:68-81`）。
- 权限码：无（`/oauth2/**` 在 `SecurityConfig.java:158` 白名单内）。
- 页面归属：登录页/SSO 回跳，无独立管理页。

### 22.7 注册 `SysRegisterController`（1 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| POST | `/register` | `register` | 自助注册 | `SysRegisterController.java:46-53` |

- 请求体 `@RequestBody RegisterBody`（`:47`），字段**未确认**（`RegisterBody` 未逐字段读取，列入 U1 备注）。
- 开关：`sys.account.registerUser != "true"` 时直接返回 `code=500`（`：46-49`）。
- 返回 `AjaxResult`（成功无 data；失败含后端 msg）。
- 权限码：无（`SecurityConfig.java:132` 白名单）。

### 22.8 认证平台数据同步 `SysSyncDataController`（1 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| POST | `/syncData` | `syncData` | 接收统一认证平台推送的数据 | `SysSyncDataController.java:51-55` |

- 请求体 `@RequestBody JSONObject`（`:52`）；返回 `AjaxResult`（由 `sysSyncDataService.syncData` 决定，`:54`）。
- 权限码：无（`SecurityConfig.java:156` 白名单 `/syncData/**`）。
- 页面：无（服务端对接接口）。

### 22.9 版本更新 `UpdaterController`（2 条）

| 方法 | 路径 | 处理方法 | 说明 | 源码位置 |
| --- | --- | --- | --- | --- |
| GET | `/updater/getLocalVersion` | `getLocalVersion` | 当前实例版本 | `UpdaterController.java:33-40` |
| GET | `/updater/getCurrentAppVersion` | `getCurrentAppVersion` | 比对远端最新版本 | `UpdaterController.java:44-...` |

- 包装：`CommonResult<T>`（`:35`、`:45`）。
- `/updater/getLocalVersion` → `data = {latestVersion: "<当前版本>"}`（`:37-39`，键名易误解）。
- `/updater/getCurrentAppVersion` → `data = VersionInfo{currentVersion, latestVersion, needUpdate}`（`VersionInfo.java`）；内部请求远端 `https://qdata-pro.qiantong.tech/prod-api/updater/getLocalVersion`（源码硬编码），失败时 `needUpdate=true` 兜底。
- 权限码：无（`SecurityConfig.java:132` 白名单 `/updater/**`）。

> 补充：`SysIndexController` 的 `ANY /`（`SysIndexController.java:42-46`）已在第 2 节「认证与首页」列出，不在此重复计入。

---

## 23. 全局契约

### 23.1 三种响应包装（并存，必须按接口区分）

| 包装 | 形状 | 分页形态 | 出现位置（示例） | 证据 |
| --- | --- | --- | --- | --- |
| `AjaxResult` | `{code, msg, data?}`，可额外平铺业务键 | 无（列表接口改用 `TableDataInfo`） | `/login`、`/getInfo`、`/system/user/{id}`、`/system/role/deptTree` | `AjaxResult.java:33-80`（继承 `HashMap`，`data` 仅在非 null 时写入）、`:233-238`（`put` 支持平铺） |
| `TableDataInfo` | `{total, rows, code, msg}` | `rows` + `total` 平铺在顶层 | 几乎所有 `/list` | `TableDataInfo.java:29-44`；`BaseController.java:103-111`（`code=200`、`msg` 取 i18n key `common.query.success`） |
| `CommonResult<T>` | `{code, data, msg}`，成功 `code=200`、失败 `code=500` | `data = PageResult{rows, total}` | 消息中心、消息模板、系统内容、版本更新 | `CommonResult.java`（字段 code/data/msg）；`GlobalErrorCodeConstants.java:36-37`（SUCCESS=200 / ERROR=500）；`PageResult.java`（rows/total） |

判别技巧：
- 看 Controller 方法签名返回类型（`AjaxResult` / `TableDataInfo` / `CommonResult<...>`）。
- 若响应顶层出现 `rows`/`total` → `TableDataInfo`；若出现 `data.rows`/`data.total` → `CommonResult + PageResult`。

### 23.2 `AjaxResult` 的状态码

| code | 含义 | 常量 | 证据 |
| --- | --- | --- | --- |
| `200` | 成功 | `HttpStatus.SUCCESS` | `HttpStatus.java:SUCCESS = 200` |
| `500` | 失败 | `HttpStatus.ERROR` | `HttpStatus.java:ERROR = 500` |
| `601` | 警告（存在子节点/已被引用等） | `HttpStatus.WARN` | `HttpStatus.java:WARN = 601`；`SysDeptController.java:141,145`、`SysMenuController.java:194,198` |
| `401` | 未登录/登录失效 | `HttpStatus.UNAUTHORIZED` | `HttpStatus.java:UNAUTHORIZED = 401` |
| `403` | 无权限 | `HttpStatus.FORBIDDEN` | `GlobalExceptionHandler.java:62`（`AccessDeniedException` 统一转 403） |

### 23.3 分页参数与排序

| 参数 | 默认 | 说明 | 证据 |
| --- | --- | --- | --- |
| `pageNum` | `1` | 页码 | `TableSupport.java:34,62`（`Convert.toInt(..., 1)`） |
| `pageSize` | `10` | 每页条数 | `TableSupport.java:39,63` |
| `orderByColumn` | 空 | 排序字段（驼峰会被转下划线） | `TableSupport.java:44,64`；`PageDomain.java:45-52` |
| `isAsc` | `asc` | `asc`/`desc`，兼容 `ascending`/`descending` | `PageDomain.java:40,89-104` |
| `reasonable` | `true` | 页码合理化（越界回退） | `PageDomain.java:42-43,106-113`；`PageUtils.startPage` |

- 生效条件：Controller 内显式调用 `startPage()`（`BaseController.java:73-76` → `PageUtils.startPage()`）。
- **例外**：`/system/user/userDeptTree`、`/system/dept/list`、`/system/menu/list`、`/monitor/online/list` 无 `startPage()`；`/monitor/online/list` 虽返回 `TableDataInfo` 但**不分页**（`SysUserOnlineController.java:58-84`）。

### 23.4 日期与时间

| 场景 | 约定 | 证据 |
| --- | --- | --- |
| 出参日期格式 | `yyyy-MM-dd HH:mm:ss` | `BaseEntity.java:66,87`（`@JsonFormat(pattern = "yyyy-MM-dd HH:mm:ss")`）；`SysUser.java:96`、`SysLogininfor.java`（`dateFormat`） |
| 入参日期解析 | 支持 `yyyy-MM-dd`、`yyyy-MM-dd HH:mm:ss`、`yyyy-MM-dd HH:mm`、`yyyy-MM`、`yyyy/MM/dd`、`yyyy.MM.dd` 等 12 种 | `BaseController.java:56-68`（`@InitBinder` + `DateUtils.parseDate`）；`DateUtils.java:parsePatterns` |
| 日期范围传参 | `params[beginTime]` / `params[endTime]` | `BaseEntity.java:99-102`（`params` 为 `Map<String,Object>`）；`SysUserMapper.xml:118-124`；旧前端 `tansParams` 把嵌套对象序列化为 `params[key]=`（`qdata-ui/src/utils/anivia.js`） |
| 特殊：公告弹窗时间参数 | `params.efftectTime`（源码拼写如此，非 `effect`） | `SysNoticeController.java:108`；`SysNoticeMapper.xml` |
| 特殊：`SysUserOnline.loginTime` | `Long` 毫秒时间戳（非字符串） | `SysUserOnline.java` |

### 23.5 认证头与 Token

- 请求头名：`Authorization`（`application.yml:119` `token.header: Authorization`）。
- 前缀：`Bearer `（`Constants.java:125` `TOKEN_PREFIX`）。
- 解析逻辑：`request.getHeader(header)` 且 `startsWith("Bearer ")` 后截取（`TokenService.java:237-241`）。
- 登录返回位置不同，务必区分：
  - `POST /login` → 响应**顶层** `token`（`SysLoginController.java:79`）。
  - `POST /oauth2/codeLogin` → 响应 `data`（裸字符串）（`AuthController.java:157`）。
- token 有效期：`600` 分钟（`application.yml:125`）。

### 23.6 401 处理约定（重要）

1. **HTTP 状态码始终是 200**：`AuthenticationEntryPointImpl.commence` 调用 `ServletUtils.renderString`，内部 `response.setStatus(200)`（`ServletUtils.java:renderString`），仅响应体 `code=401`。
   - 响应体：`{"code":401,"msg":"请求访问：<uri>，认证失败，无法访问系统资源"}`（`AuthenticationEntryPointImpl.java:commence`，i18n key `sys.error.authentication.fail`）。
2. **业务层 401**：`SecurityUtils.getUserId()/getLoginUser()` 失败抛 `ServiceException(msg, 401)`（`SecurityUtils.java:50-56`），经 `GlobalExceptionHandler.handleServiceException` 输出 `AjaxResult.error(401, msg)`（`GlobalExceptionHandler.java:84-91`），HTTP 仍为 200。
3. **前端约定**：不能靠 `response.status === 401` 判断登录失效，必须解析响应体 `code === 401` 后清 token 并跳登录页。
4. **403**：`AccessDeniedException` → `AjaxResult.error(403, "…")`（`GlobalExceptionHandler.java:56-63`），HTTP 200。
5. **URL 级鉴权实际放开**：`SecurityConfig.java:132` 的 `permitAll` 列表包含 `"/**"`，因此未加 `@PreAuthorize` 的接口对匿名请求也可执行（真正生效的是方法级注解）。前端不可把「接口能调通」当作「已授权」。

### 23.7 导出/文件类接口约定

- 导出（`/export`）与模板下载（`/importTemplate`）返回二进制流，`Content-Type` 为 Excel/octet-stream，无 JSON 包装；前端需以 `responseType: 'blob'` 请求。
- 证据：`ExcelUtil.exportExcel`（`SysUserController.java:87-88`）、`importTemplateExcel`（`:106-107`）；`CommonController.fileDownload`（`CommonController.java:92-94`）。
- 批量代码生成（`/system/dict/type/batchDictData`、`/tool/gen/download/{tableName}`、`/tool/gen/batchGenCode`）同样是 zip 流（`SysDictTypeController.java:164-172`）。

### 23.8 权限码校验机制

- 注解形式：`@PreAuthorize("@ss.hasPermi('system:user:list')")`，由 `ss` Bean 判定（`SysUserController.java:72` 等）。
- 角色判定：`@ss.hasRole('admin')`（`GenController.java:144`）。
- 超级管理员：`userId == 1L` 视为 admin（`SysUser.java:159-162`）；`roleId == 1L` 视为 admin 角色（`SysRole.java:137-140`）。
- 前端权限来源：`GET /getInfo` 的 `permissions` 集合（`SysLoginController.java:94-98`）。

---

## 24. 未确认清单（21 项）

> 以下条目在源码中**没有找到**可直接定论的 DTO/枚举/常量，或源码行为与命名/注释矛盾。已在正文对应位置标注，此处汇总便于复核。

| # | 未确认项 | 已查位置 | 现状 / 影响 |
| --- | --- | --- | --- |
| U1 | `LoginBody` / `RegisterBody` 的必填规则与校验文案 | `LoginBody.java`（26-46，无校验注解）、`SysRegisterController.java:47` | 后端无 `@NotBlank`，必填由 `SysLoginService.loginPreCheck` 内部判定（未读其实现）；前端需自行做必填+提示 |
| U2 | 验证码开关的参数键名 | `CaptchaController.java:68`（仅 `selectCaptchaEnabled()`） | 源码只见方法调用，键名疑似 `sys.account.captchaEnabled`，**未确认** |
| U3 | `GET /getRoutersDpp/{id}` 中 `id` 的语义与来源字段 | `SysLoginController.java:119-126` | 入参名为 `id`，服务层方法为 `selectMenuTreeByUserIdAndProjectId(userId, id)`，但 `/getRouters` 返回的 `RouterVo` 无 projectId 字段（`RouterVo.java`）→ 前端拿不到该 id，**未确认** |
| U4 | `/monitor/operlog/list` 的 `businessTypes` 数组传参格式 | `SysOperLogMapper.xml`（`businessTypes.length > 0`）、`qdata-ui/src/utils/anivia.js`（`tansParams` 只展开一层对象） | 数组会被序列化为 `businessTypes=1,2`，Spring 可绑定 `Integer[]`，但无实际调用样例，**未确认** |
| U5 | 在线用户「批量强退」后端接口 | `SysUserOnlineController.java`（仅 `forceLogout` 单条）、菜单 1047 `monitor:online:batchLogout` | 权限码存在但**无对应接口**，批量需前端循环调用 |
| U6 | `/system/notice/alertNotice` 使用 `status="1"` 的语义 | `SysNoticeController.java:107`、`SysNotice.java`（`0=normal,1=closed`） | 接口取「已关闭」公告作弹窗，与直觉矛盾，**未确认**是否有意为之 |
| U7 | 公告新增/修改插入硬编码测试消息 | `SysNoticeController.java:162-172`（`title="Test"`、`content="Test content"`、`category=0`、`msgLevel=0`） | 每次改公告会写一条脏消息，属源码现状（非契约），**未确认**是否该清理 |
| U8 | `/monitor/server` 的 `Server` 字段结构 | `ServerController.java:41-43`（`config/web/domain/Server`） | 本次未逐字段读取 `Server.java`，`cpu/mem/jvm/sys/sysFiles` 为 RuoYi 惯例，**未确认** |
| U9 | `CacheConstants` 各缓存前缀的真实字符串 | `CacheController.java:47-53`（常量引用）、`CacheConstants.java`（未读取） | 文档 18.2 表格中的前缀为 RuoYi 同名约定值，**未逐个核对**；前端应直接用 `getNames` 返回值 |
| U10 | Swagger UI 实际可访问路径 | `SecurityConfig.java:148-153`（`/swagger-ui.html`、`/v3/api-docs/**` 白名单） | 白名单已给，但 springdoc 版本对应的默认首页路径**未验证**（`/swagger-ui.html` vs `/swagger-ui/index.html`） |
| U11 | 消息 `category` / `msgLevel` / `module` / `entityType` / `delFlag` 的枚举字典 | `MessageSaveReqVO.java`、`MessageRespVO.java`、`MessageDO` | 均只声明为 `Integer`，无字典表也无枚举类，**未确认** |
| U12 | 消息模板（`MessageTemplateController`）的页面归属 | `system_menu` 440 条（无 `messageTemplate` 菜单）、`MessageTemplateController.java:62` | 权限码齐全但无菜单行，**未确认**是隐藏页签还是待接入 |
| U13 | CA 证书/主体（`/ca/**`）的页面归属与 `CaCert` 字段 | `system_menu` 440 条（无 `ca/*` 菜单）、`CaCertController.java:120-144`、`CaSubject.java` | 无菜单行；`CaCert` 实体仅从 `add` 用法反推出 `subjectId/possessor/validTime/certificate/privateKey`，其余字段**未确认** |
| U14 | 系统内容（`SystemContentController`）的页面归属与 VO 字段 | `system_menu`（无 content 菜单）、`SystemContentController.java:58-92` | 无菜单行；`SystemContentPageReqVO/SystemContentSaveReqVO/SystemContentRespVO` 未逐字段读取，**未确认** |
| U15 | 角色授权用户页 `sys/system/role/authUser` 的组件路径 | `system_menu`（仅有 `sys/system/role/index`，menu_id=101） | 无 `role/authUser` 菜单行，`authUser` 应为独立路由或弹窗，**未确认** |
| U16 | 字典数据子页 `sys/system/dict/data` 的组件路径 | `system_menu`（仅有 `sys/system/dict/index`，menu_id=105） | 无 `dict/data` 菜单行，**未确认**其路由来源 |
| U17 | 定时任务日志的组件路径 `sys/monitor/job/log` | `system_menu`（仅有 `sys/monitor/job/index`，menu_id=110） | 无 job/log 菜单行；接口实际为 `/monitor/jobLog/**`，**未确认**前端路由约定 |
| U18 | `SysUser.password` 未脱敏 | `SysUser.java:82`（无 `@JsonIgnore`）、`SysUserController.java:74-78`（返回实体） | 列表/详情可能回传密码哈希，属**风险**（非契约），需后端确认 |
| U19 | `/tool/gen/preview/{tableId}` 返回 Map 的键名 | `GenController.java:207-209`（返回 `AjaxResult`，内容为 `genTableService.previewCode`） | 键名（模板文件名？）**未确认** |
| U20 | `SysJob.jobGroup` 的取值集合 | `SysJob.java`（仅注释「任务组名」）、`SysJobController.java` | 无枚举/常量，默认值来自 `ScheduleConstants`（未读取），**未确认** |
| U21 | `SysDictData.listClass` / `cssClass` 的取值集合 | `SysDictData.java`（仅字符串字段 + 注释） | 无枚举，字典数据里可能有 `default/primary/success/info/warning/danger`，**未确认** |

---

## 25. 附录：证据索引

### 25.1 清单与源码

| 用途 | 路径 |
| --- | --- |
| 接口清单基线 | `docs/api-inventory.csv`（1080 行记录，`模块=system` 162 条） |
| 菜单与权限码 | `sql/mysql/initialization/latest初始化.sql`（`system_menu` 440 条 `REPLACE INTO`，起始行 229927 附近） |
| system 模块 Controller | `qdata-module-system/qdata-module-system-biz/src/main/java/tech/qiantong/qdata/module/system/controller/admin/**` |
| system 实体 | `qdata-module-system/qdata-module-system-api/.../domain/**`、`qdata-framework/qdata-common/.../core/domain/entity/**` |
| Mapper 条件 | `qdata-module-system/qdata-module-system-biz/src/main/resources/mapper/system/*.xml` |
| 统一响应 | `qdata-framework/qdata-common/.../core/domain/AjaxResult.java`、`core/page/TableDataInfo.java`、`core/page/PageResult.java`、`core/domain/CommonResult.java` |
| 分页 | `qdata-framework/qdata-common/.../core/page/TableSupport.java`、`PageDomain.java`、`utils/PageUtils.java` |
| 鉴权/401 | `qdata-framework/qdata-security/.../config/SecurityConfig.java`、`handle/AuthenticationEntryPointImpl.java`、`web/exception/GlobalExceptionHandler.java` |
| 旧前端调用样例 | `qdata-ui/src/api/system/**`（`system/user.js`、`system/role.js`、`monitor/*.js` 等） |

### 25.2 页面 ↔ Controller 速查

| 页面 | Controller |
| --- | --- |
| 认证与首页 | `SysLoginController`、`CaptchaController`、`SysIndexController`、`SecurityConfig`(logout) |
| 个人中心 | `SysProfileController` |
| 用户管理 | `SysUserController` |
| 角色管理 | `SysRoleController` |
| 菜单管理 | `SysMenuController` |
| 部门管理 | `SysDeptController` |
| 岗位管理 | `SysPostController` |
| 字典管理 | `SysDictTypeController`、`SysDictDataController` |
| 参数设置 | `SysConfigController` |
| 通知公告 | `SysNoticeController` |
| 操作日志 | `SysOperlogController` |
| 登录日志 | `SysLogininforController` |
| 在线用户 | `SysUserOnlineController` |
| 定时任务 | `SysJobController`、`SysJobLogController`（跨模块） |
| 服务监控 | `ServerController` |
| 缓存监控 / 缓存列表 | `CacheController` |
| 代码生成 | `GenController`（跨模块） |
| 系统接口 | 无（Swagger UI） |
| 消息中心 | `MessageController`（+ `MessageTemplateController` 待定） |
| 未归属 | `MessageTemplateController`、`CaSubjectController`、`CaCertController`、`SystemContentController`、`CommonController`、`AuthController`、`SysRegisterController`、`SysSyncDataController`、`UpdaterController` |

### 25.3 复现统计口径的命令（可选）

```powershell
# 162 条 system 接口
Import-Csv '.\docs\api-inventory.csv' | Where-Object { $_.模块 -eq 'system' } |
  Group-Object Controller | Sort-Object Count -Descending
```

---

*文档结束。全部结论来自只读分析；未修改 `qdata-*` 目录下任何文件。*
