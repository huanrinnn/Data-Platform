# archive / 归档区

这里放的是**没有明确归属、但暂时不想删**的文件。仓库主目录只保留工程本体（各 Maven 模块、`qdata-console`、`docker`、`sql`、`docs` 等），
一次性产物、临时排查日志、历史数据库备份统一挪到这里，按用途分目录，方便以后决定是彻底删掉还是转成正式文档。

## 目录说明

| 目录 | 放什么 | 说明 |
|---|---|---|
| `backup/` | 数据库备份 `.sql` | 都是某次改造前的快照（`postclean`、`before_demo_cleanup`、`rule_categories` 等），恢复前请先确认对应的改造是否已合入 |
| `reports/` | 一次性 HTML 报告 | 架构说明、部署指引、结构总览、MySQL 修复记录；如果内容还有用，建议整理进 `docs/` 后删除 |
| `legacy/` | 从工程主目录挪出来的杂项 | 旧前端 `qdata-ui`（只作参考，不再加功能）、排查用的 `tmp-l.txt`、jar 解包目录（`inspectjar/`、`tmpjar/`）、Python 缓存 |
| `temp/` | 本地临时文件（不入库） | 启动日志 `.tmp-*.log`、`.DS_Store`、各服务的运行日志、质量任务的执行日志、npm 缓存、旧前端的 `node_modules`/`dist` |
| `temp/logs/` | 各服务的运行日志 | `root`（仓库根旧日志）、`qdata-server`、`docker-*`（容器内日志） |
| `temp/job-log/` | 数据质量任务执行日志 | 原先在 `qdata-quality/job-log/`，共 130 个 `.txt`，已从版本库移除（文件仍在本地） |
| `temp/devtools/`、`temp/esbuild-cache/`、`temp/acl-recovery/` | 开发/构建缓存 | 可随时删除 |

## 约定

- `temp/` 已在 `.gitignore` 中忽略，不会进版本库；
- `backup/`、`reports/`、`legacy/` 仍在版本库中，需要长期保留的话再决定是否迁移到 `docs/` 或外部存储；
- 确认无用后可以直接删除整个 `archive/` 目录，不影响构建和启动。
