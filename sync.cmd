@echo off
set SRC=E:\DSH\whale
set DST=E:\DSH\profiles\desktop\node_modules\dsh-whale
copy /Y "%SRC%\package.json" "%DST%\package.json" >nul
copy /Y "%SRC%\index.js" "%DST%\index.js" >nul
copy /Y "%SRC%\client.js" "%DST%\client.js" >nul
copy /Y "%SRC%\cordis.patch.yml" "%DST%\cordis.patch.yml" >nul
copy /Y "%SRC%\icon.svg" "%DST%\icon.svg" >nul
xcopy /E /I /Y "%SRC%\src" "%DST%\src" >nul
xcopy /E /I /Y "%SRC%\locale" "%DST%\locale" >nul
xcopy /E /I /Y "%SRC%\docs" "%DST%\docs" >nul
echo synced dsh-whale
