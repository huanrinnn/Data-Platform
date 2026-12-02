@echo off
chcp 65001 >nul
rem ============================================================
rem qdata-server (后端 8080)
rem 默认 profile 就是 dev，配置文件已指向 127.0.0.1:3306 / 127.0.0.1:16379
rem 必须在这个目录下启动：logback 会往 .\logs 写文件
rem ============================================================
cd /d "%~dp0.run-server"
java -jar "%~dp0qdata-server\target\qdata-server.jar"
pause
