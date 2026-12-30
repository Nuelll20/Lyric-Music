@echo off
cd /d "%~dp0"
if not exist .venv\ok (
  py -3 -m venv .venv || goto gagal
  .venv\Scripts\python -m pip install -r requirements.txt || goto gagal
  echo ok> .venv\ok
)
.venv\Scripts\python bridge\server.py --buka %*
pause
exit /b
:gagal
echo Pemasangan gagal. Pastikan Python 3.11 atau lebih baru sudah terpasang dari python.org.
pause
