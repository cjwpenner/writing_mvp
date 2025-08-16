# start-dev.ps1  (place in C:\Users\Chris\writing_mvp\)
$ErrorActionPreference = "Stop"

# Resolve paths relative to this script
$ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
$BACKEND  = Join-Path $ROOT "backend"
$FRONTEND = Join-Path $ROOT "frontend"

# Sanity checks
if (-not (Test-Path (Join-Path $BACKEND "main.py"))) {
  Write-Error "Can't find backend\main.py under $BACKEND"
}
if (-not (Test-Path (Join-Path $FRONTEND "package.json"))) {
  Write-Error "Can't find frontend\package.json under $FRONTEND"
}

# Ensure backend venv exists (create if missing)
$VENV_PY = Join-Path $BACKEND ".venv\Scripts\python.exe"
if (-not (Test-Path $VENV_PY)) {
  Write-Host "Creating backend venv and installing deps..."
  Push-Location $BACKEND
  py -3.11 -m venv .venv
  & $VENV_PY -m pip install -U pip
  & $VENV_PY -m pip install fastapi uvicorn python-multipart pydantic python-dotenv python-docx beautifulsoup4 html2text openai
  Pop-Location
}

# Start backend in a new window (cd into backend so uvicorn can import main:app)
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$BACKEND'; & '.\.venv\Scripts\python.exe' -m uvicorn main:app --reload --port 8000"

# Start frontend in a new window
Start-Process powershell -ArgumentList "-NoExit","-Command","cd '$FRONTEND'; npm run dev"

Start-Sleep -Seconds 2
Start-Process "http://localhost:5173/"
Start-Process "http://localhost:8000/docs"
