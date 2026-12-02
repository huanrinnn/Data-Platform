# 本地启动 qdata-ai（Spring Boot 3 / JDK17，端口 8087）
#
# 前置：
#   - MySQL  127.0.0.1:3306（docker 中间件，库 qdata）
#   - Redis  127.0.0.1:16379（docker 中间件，密码见下）
#   - 已执行过：cd D:\qData-develop\qdata-ai; mvn -o -B -DskipTests clean package
#
# 说明：不改 application-dev.yml（那份是 docker 口径），全部用命令行覆盖。
#       --spring.profiles.active=dev 会触发 EmbeddedRedisConfig，但它在 12138 被占用时只打一条 warn，可忽略。

$ErrorActionPreference = 'Stop'

$root = 'D:\qData-develop'
$jar = Join-Path $root 'qdata-ai\qdata-ai-server\target\qdata-ai-server.jar'
$work = Join-Path $root '.run-ai'

if (-not (Test-Path $jar)) {
    throw "未找到 $jar，请先执行：cd $root\qdata-ai; mvn -o -B -DskipTests clean package"
}

New-Item -ItemType Directory -Force -Path $work | Out-Null
Set-Location $work

# 注意：logback 会往工作目录写 ./logs，所以必须在可写目录启动，不要在 qdata-ai 目录下启动。
java -jar $jar `
    --spring.profiles.active=dev `
    "--mysql.url=jdbc:mysql://127.0.0.1:3306/qdata?useUnicode=true&characterEncoding=utf8&zeroDateTimeBehavior=convertToNull&useSSL=false&serverTimezone=GMT%2B8" `
    --spring.data.redis.host=127.0.0.1 `
    --spring.data.redis.port=16379 `
    --spring.data.redis.password='J98%FHF#9h@e88h9fre9' `
    "--qdata.profile=$work/upload/"
