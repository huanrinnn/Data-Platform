# 数据加工「执行安全性」验证脚本
#
# 覆盖四件事（每轮都用带随机后缀的临时表，跑完清理）：
#   1. DELETE + INSERT 失败时事务回滚，目标表原有数据不丢
#   2. 执行前预校验：目标列缺失 / 源文本→目标 datetime / 必填列没人填 → 拦在 DELETE 之前
#   3. 正常任务不被误拦（列类型一致、必填列都有输出）
#   4. 清洗规则模板改动在执行时自动生效（按 cleanSteps 现场重编译）
#
# 后端必须已用新 jar 启动（8080）。

$ErrorActionPreference = 'Continue'
$mysql = 'D:\MySQL\MySQL Server 8.0\bin\mysql.exe'
$db = 'qdata_platform_ods'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$probe = Join-Path $here 'probe-process-safety.mjs'
$outFile = Join-Path $here (".probe-result-{0}.json" -f (Get-Date -Format 'HHmmssfff'))
$suffix = -join ((1..6) | ForEach-Object { Get-Random -Maximum 10 })
$global:fails = 0
$global:tasks = @()
$global:tables = @()

function Invoke-Sql([string]$q) {
    $res = & $mysql --host=127.0.0.1 --port=3306 --user=root --password=o5KjnPYxswsiURZHCPwd --protocol=TCP --database=$db --skip-column-names -e $q 2>$null
    return ($res | Where-Object { $_ -ne '' })
}

function Check([string]$label, [bool]$ok, [string]$detail = '') {
    if ($ok) {
        Write-Host ("PASS  " + $label + $(if ($detail) { " — " + $detail } else { '' }))
    } else {
        Write-Host ("FAIL  " + $label + $(if ($detail) { " — " + $detail } else { '' }))
        $global:fails++
    }
}

function New-Config([string]$src, [string]$dst, $fields) {
    $cfg = @{
        sourceTable = $src
        targetMode  = 'existing'
        targetTable = $dst
        distinct    = $false
        rowFilters  = @()
        rowWindows  = @()
        fields      = $fields
    }
    return ($cfg | ConvertTo-Json -Depth 8 -Compress)
}

function PlainField([string]$s, [string]$t) {
    return @{ key = $t; enabled = $true; sourceName = $s; targetName = $t; kind = 'plain' }
}

function Invoke-Probe([string]$name, [string]$sql, [string]$config) {
    $env:PROBE_NAME = $name
    $env:PROBE_SQL = $sql
    $env:PROBE_CONFIG = $config
    $env:PROBE_OUT = $outFile
    $env:KEEP_TASK = '0'
    if (Test-Path $outFile) { Remove-Item $outFile -Force }
    $null = & node $probe 2>&1
    if (-not (Test-Path $outFile)) {
        return [pscustomobject]@{ status = 'NO_RESULT'; remark = '探针没产出结果，见控制台输出'; log = ''; taskId = $null }
    }
    $obj = (Get-Content $outFile -Raw -Encoding UTF8) | ConvertFrom-Json
    if ($obj.taskId) { $global:tasks += $obj.taskId }
    return $obj
}

function Table([string]$name, [string]$createAndSeed) {
    $global:tables += $name
    $null = Invoke-Sql $createAndSeed
}

Write-Host ("=== 数据加工执行安全性验证（后缀 {0}）===" -f $suffix)

# ---------------------------------------------------------------------------
# 用例 1：INSERT 失败 → 事务回滚，目标表数据保留
# ---------------------------------------------------------------------------
Write-Host "`n--- 用例1：DELETE+INSERT 失败时的回滚 ---"
$c1src = "vfy1_src_$suffix"
$c1dst = "vfy1_dst_$suffix"
Table $c1src @"
DROP TABLE IF EXISTS ``$c1src``; DROP TABLE IF EXISTS ``$c1dst``;
CREATE TABLE ``$c1src`` (id INT NULL, name VARCHAR(50) NULL);
INSERT INTO ``$c1src`` VALUES (1,'a'),(2,NULL);
CREATE TABLE ``$c1dst`` (id INT NOT NULL, name VARCHAR(50) NOT NULL);
INSERT INTO ``$c1dst`` VALUES (900,'keep1'),(901,'keep2');
"@
$r1 = Invoke-Probe "vfy_rollback_$suffix" @"
DELETE FROM ``$c1dst``;
INSERT INTO ``$c1dst`` (``id``, ``name``) SELECT ``id``, ``name`` FROM ``$c1src``;
"@ (New-Config $c1src $c1dst @((PlainField 'id' 'id'), (PlainField 'name' 'name')))
$rowsAfter1 = [int](Invoke-Sql "SELECT COUNT(*) FROM ``$c1dst``;" | Select-Object -First 1)
Check '任务按预期失败（源有空值写入 NOT NULL 列）' ($r1.status -eq '6') "status=$($r1.status)"
Check '失败已整体回滚，目标表原有 2 行仍在' ($rowsAfter1 -eq 2) "rows=$rowsAfter1"
Check '失败备注提示的是「空值」而不是「缺列」' ($r1.remark -match '空值替换') ($r1.remark -replace "`n", ' | ')

# ---------------------------------------------------------------------------
# 用例 2：目标列缺失 → 预校验拦截，目标表不动
# ---------------------------------------------------------------------------
Write-Host "`n--- 用例2：目标表缺少输出列 ---"
$c2src = "vfy2_src_$suffix"
$c2dst = "vfy2_dst_$suffix"
Table $c2src @"
DROP TABLE IF EXISTS ``$c2src``; DROP TABLE IF EXISTS ``$c2dst``;
CREATE TABLE ``$c2src`` (id INT NULL, name VARCHAR(50) NULL, extra VARCHAR(10) NULL);
INSERT INTO ``$c2src`` VALUES (1,'a','x'),(2,'b','y');
CREATE TABLE ``$c2dst`` (id INT NULL, name VARCHAR(50) NULL);
INSERT INTO ``$c2dst`` VALUES (900,'keep');
"@
$r2 = Invoke-Probe "vfy_missing_$suffix" @"
DELETE FROM ``$c2dst``;
INSERT INTO ``$c2dst`` (``id``, ``name``, ``extra``) SELECT ``id``, ``name``, ``extra`` FROM ``$c2src``;
"@ (New-Config $c2src $c2dst @((PlainField 'id' 'id'), (PlainField 'name' 'name'), (PlainField 'extra' 'extra')))
$rowsAfter2 = [int](Invoke-Sql "SELECT COUNT(*) FROM ``$c2dst``;" | Select-Object -First 1)
Check '预校验拦住执行（status=6）' ($r2.status -eq '6') "status=$($r2.status)"
Check '备注点名缺失的列 extra' ($r2.remark -match '缺少输出列' -and $r2.remark -match 'extra') ($r2.remark -replace "`n", ' | ')
Check '目标表数据未被 DELETE' ($rowsAfter2 -eq 1) "rows=$rowsAfter2"

# ---------------------------------------------------------------------------
# 用例 3：源文本 → 目标 datetime → 预校验拦截
# ---------------------------------------------------------------------------
Write-Host "`n--- 用例3：源文本写入目标 datetime ---"
$c3src = "vfy3_src_$suffix"
$c3dst = "vfy3_dst_$suffix"
Table $c3src @"
DROP TABLE IF EXISTS ``$c3src``; DROP TABLE IF EXISTS ``$c3dst``;
CREATE TABLE ``$c3src`` (id INT NULL, name VARCHAR(50) NULL);
INSERT INTO ``$c3src`` VALUES (1,'not-a-date');
CREATE TABLE ``$c3dst`` (id INT NULL, name DATETIME NOT NULL);
INSERT INTO ``$c3dst`` VALUES (900, '2020-01-01 00:00:00');
"@
$r3 = Invoke-Probe "vfy_type_$suffix" @"
DELETE FROM ``$c3dst``;
INSERT INTO ``$c3dst`` (``id``, ``name``) SELECT ``id``, ``name`` FROM ``$c3src``;
"@ (New-Config $c3src $c3dst @((PlainField 'id' 'id'), (PlainField 'name' 'name')))
$rowsAfter3 = [int](Invoke-Sql "SELECT COUNT(*) FROM ``$c3dst``;" | Select-Object -First 1)
Check '预校验拦住执行（status=6）' ($r3.status -eq '6') "status=$($r3.status)"
Check '备注点明类型不匹配' ($r3.remark -match '类型不匹配') ($r3.remark -replace "`n", ' | ')
Check '目标表数据未被 DELETE' ($rowsAfter3 -eq 1) "rows=$rowsAfter3"

# ---------------------------------------------------------------------------
# 用例 4：目标表必填列没人填 → 预校验拦截
# ---------------------------------------------------------------------------
Write-Host "`n--- 用例4：目标表必填列没有输出 ---"
$c4src = "vfy4_src_$suffix"
$c4dst = "vfy4_dst_$suffix"
Table $c4src @"
DROP TABLE IF EXISTS ``$c4src``; DROP TABLE IF EXISTS ``$c4dst``;
CREATE TABLE ``$c4src`` (id INT NULL, name VARCHAR(50) NULL);
INSERT INTO ``$c4src`` VALUES (1,'a');
CREATE TABLE ``$c4dst`` (id INT NULL, name VARCHAR(50) NULL, code VARCHAR(10) NOT NULL);
INSERT INTO ``$c4dst`` VALUES (900,'keep','k');
"@
$r4 = Invoke-Probe "vfy_required_$suffix" @"
DELETE FROM ``$c4dst``;
INSERT INTO ``$c4dst`` (``id``, ``name``) SELECT ``id``, ``name`` FROM ``$c4src``;
"@ (New-Config $c4src $c4dst @((PlainField 'id' 'id'), (PlainField 'name' 'name')))
$rowsAfter4 = [int](Invoke-Sql "SELECT COUNT(*) FROM ``$c4dst``;" | Select-Object -First 1)
Check '预校验拦住执行（status=6）' ($r4.status -eq '6') "status=$($r4.status)"
Check '备注点名必填列 code' ($r4.remark -match '必填列' -and $r4.remark -match 'code') ($r4.remark -replace "`n", ' | ')
Check '目标表数据未被 DELETE' ($rowsAfter4 -eq 1) "rows=$rowsAfter4"

# ---------------------------------------------------------------------------
# 用例 5：正常任务不被误拦（类型一致、必填列都有输出）
# ---------------------------------------------------------------------------
Write-Host "`n--- 用例5：正常加工任务（不应被拦）---"
$c5src = "vfy5_src_$suffix"
$c5dst = "vfy5_dst_$suffix"
Table $c5src @"
DROP TABLE IF EXISTS ``$c5src``; DROP TABLE IF EXISTS ``$c5dst``;
CREATE TABLE ``$c5src`` (id INT NULL, name VARCHAR(50) NULL);
INSERT INTO ``$c5src`` VALUES (1,'a'),(2,'b'),(3,'c');
CREATE TABLE ``$c5dst`` (id INT NOT NULL, name VARCHAR(50) NOT NULL);
INSERT INTO ``$c5dst`` VALUES (900,'stale');
"@
$r5 = Invoke-Probe "vfy_ok_$suffix" @"
DELETE FROM ``$c5dst``;
INSERT INTO ``$c5dst`` (``id``, ``name``) SELECT ``id``, ``name`` FROM ``$c5src``;
"@ (New-Config $c5src $c5dst @((PlainField 'id' 'id'), (PlainField 'name' 'name')))
$rowsAfter5 = [int](Invoke-Sql "SELECT COUNT(*) FROM ``$c5dst``;" | Select-Object -First 1)
Check '任务执行成功（status=7）' ($r5.status -eq '7') "status=$($r5.status) remark=$($r5.remark)"
Check '目标表被灌入 3 行（旧的 1 行被清掉）' ($rowsAfter5 -eq 3) "rows=$rowsAfter5"
Check '日志记录了「写入前校验通过」' ($r5.log -match '写入前校验通过') ''

# ---------------------------------------------------------------------------
# 用例 6：清洗规则模板改动 → 执行时现场重编译
# ---------------------------------------------------------------------------
Write-Host "`n--- 用例6：清洗规则改了模板，执行时自动生效 ---"
$c6src = "vfy6_src_$suffix"
$c6dst = "vfy6_dst_$suffix"
Table $c6src @"
DROP TABLE IF EXISTS ``$c6src``; DROP TABLE IF EXISTS ``$c6dst``;
CREATE TABLE ``$c6src`` (id INT NULL, name VARCHAR(50) NULL);
INSERT INTO ``$c6src`` VALUES (1,'abcdef'),(2,'xy');
CREATE TABLE ``$c6dst`` (id INT NULL, name VARCHAR(50) NULL);
"@
# 保存时的旧表达式是 LEFT(name, 1)，配方里写的是 maxLen=3 → 执行时应该被重编译成 LEFT(name, 3)
$c6fields = @(
    (PlainField 'id' 'id'),
    @{ key = 'name'; enabled = $true; sourceName = 'name'; targetName = 'name'; kind = 'clean'
       expr = 'LEFT(name, 1)'; cleanSteps = @(@{ code = 'LENGTH_LIMIT'; params = @{ maxLen = '3' } }) }
)
$r6 = Invoke-Probe "vfy_recompile_$suffix" @"
DELETE FROM ``$c6dst``;
INSERT INTO ``$c6dst`` (``id``, ``name``) SELECT ``id``, LEFT(name, 1) FROM ``$c6src``;
"@ (New-Config $c6src $c6dst $c6fields)
$lens = (Invoke-Sql "SELECT CHAR_LENGTH(name) FROM ``$c6dst`` ORDER BY id;") -join ','
Check '任务执行成功（status=7）' ($r6.status -eq '7') "status=$($r6.status) remark=$($r6.remark)"
Check '日志记录了「现场重编译」' ($r6.log -match '现场重编译') ''
Check '数据按新模板截断为 3 位（旧表达式是 1 位）' ($lens -eq '3,2') "长度=$lens"

# ---------------------------------------------------------------------------
# 清理：探针任务 + 临时表
# ---------------------------------------------------------------------------
Write-Host "`n--- 清理 ---"
# 按前缀清：脚本建的临时表都是 vfy* 前缀；目标表是在任务 SQL 里顺带建的，
# 只靠 $global:tables 记录会漏掉它们（之前每次跑残留 6 张 dst 表）
$dropSql = Invoke-Sql "SELECT CONCAT('DROP TABLE IF EXISTS qdata_platform_ods.', table_name, ';') FROM information_schema.tables WHERE table_schema='qdata_platform_ods' AND table_name LIKE 'vfy%';"
if ($dropSql) { $null = Invoke-Sql ($dropSql -join "`n") }
$tblLeft = [int]((Invoke-Sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='qdata_platform_ods' AND table_name LIKE 'vfy%';") | Select-Object -First 1)
Check '临时表已清理' ($tblLeft -eq 0) "remaining=$tblLeft"
if ($global:tasks.Count -gt 0) {
    $ids = ($global:tasks | Sort-Object -Unique) -join ','
    $cleanup = @"
DELETE FROM qdata.dpp_etl_node_instance_log WHERE task_instance_id IN (SELECT id FROM qdata.dpp_etl_task_instance WHERE task_id IN ($ids));
DELETE FROM qdata.dpp_etl_node_instance WHERE task_instance_id IN (SELECT id FROM qdata.dpp_etl_task_instance WHERE task_id IN ($ids));
DELETE FROM qdata.dpp_etl_task_instance_log WHERE task_id IN ($ids);
DELETE FROM qdata.dpp_etl_task_instance WHERE task_id IN ($ids);
DELETE FROM qdata.dpp_etl_node WHERE id IN (SELECT post_node_id FROM qdata.dpp_etl_task_node_rel WHERE task_id IN ($ids));
DELETE FROM qdata.dpp_etl_task_node_rel WHERE task_id IN ($ids);
DELETE FROM qdata.dpp_etl_task_node_rel_log WHERE task_id IN ($ids);
DELETE FROM qdata.dpp_etl_scheduler WHERE task_id IN ($ids);
DELETE FROM qdata.dpp_etl_task_ext WHERE task_id IN ($ids);
DELETE FROM qdata.dpp_etl_task_draft_backup WHERE task_id IN ($ids);
DELETE FROM qdata.dpp_etl_task WHERE id IN ($ids);
"@
    $null = Invoke-Sql $cleanup
    $left = Invoke-Sql "SELECT COUNT(*) FROM qdata.dpp_etl_task WHERE id IN ($ids);"
    Check '探针任务已清理' ([int]($left | Select-Object -First 1) -eq 0) "remaining=$($left -join '')"
}
Write-Host ("`n=== 结果：{0} ===" -f $(if ($global:fails -eq 0) { '全部通过' } else { "$($global:fails) 项失败" }))
exit $(if ($global:fails -eq 0) { 0 } else { 1 })
