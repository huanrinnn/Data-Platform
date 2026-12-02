@echo off
chcp 65001 >nul
rem ============================================================
rem qdata-ai (智能问数服务 8087)
rem 不能在 qdata-ai 目录里直接跑：它的 application-dev.yml 是 docker 口径
rem （jdbc:mysql://mysql:3306、redis:6379），这里用命令行覆盖成本机地址
rem ============================================================
cd /d "%~dp0.run-ai"
java -jar "%~dp0qdata-ai\qdata-ai-server\target\qdata-ai-server.jar" ^
  --spring.profiles.active=dev ^
  "--mysql.url=jdbc:mysql://127.0.0.1:3306/qdata?useUnicode=true&characterEncoding=utf8&zeroDateTimeBehavior=convertToNull&useSSL=false&serverTimezone=GMT%%2B8" ^
  --spring.data.redis.host=127.0.0.1 ^
  --spring.data.redis.port=16379 ^
  --spring.data.redis.password=J98%%FHF#9h@e88h9fre9 ^
  --qdata.profile=D:/qData-develop/.run-ai/upload/
pause
