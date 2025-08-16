# stop-dev.ps1
Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*\writing_mvp\*" } | Stop-Process -Force
Get-Process powershell -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -match "npm run dev|tsx watch" } | Stop-Process -Force
