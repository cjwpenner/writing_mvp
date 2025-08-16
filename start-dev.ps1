# start-dev.ps1
$ErrorActionPreference = "Stop"

# Resolve paths
$ROOT     = Split-Path -Parent $MyInvocation.MyCommand.Path
$BACKEND  = Join-Path $ROOT "backend"
$FRONTEND = Join-Path $ROOT "frontend"

function Require-Path($p, $msg) {
  if (-not (Test-Path $p)) { Write-Error $msg }
}

# Sanity checks
Require-Path (Join-Path $BACKEND "package.json")  "Can't find backend\package.json under $BACKEND"
Require-Path (Join-Path $FRONTEND "package.json") "Can't find frontend\package.json under $FRONTEND"

# Node version check (need 18+ for global fetch)
$nodeVersion = & node -v 2>$null
if (-not $nodeVersion) { Write-Error "Node.js not found. Install Node 18+ from https://nodejs.org/" }
$major = [int]($nodeVersion.Trim('v').Split('.')[0])
if ($major -lt 18) { Write-Error "Node $nodeVersion detected. Please use Node 18+." }

# Ensure backend dependencies
Push-Location $BACKEND
if (Test-Path .\node_modules) {
  Write-Host "Backend deps present."
} else {
  Write-Host "Installing backend deps..."
  if (Test-Path .\package-lock.json) {
    npm ci
  } else {
    npm install
  }
}
Pop-Location

# Ensure frontend dependencies
Push-Location $FRONTEND
if (Test-Path .\node_modules) {
  Write-Host "Frontend deps present."
} else {
  Write-Host "Installing frontend deps..."
  if (Test-Path .\package-lock.json) {
    npm ci
  } else {
    npm install
  }
}
Pop-Location

# Start backend (Node/Express on 8787) in a new window
$BackendCmd = "cd `"$BACKEND`"; npx tsx watch src\server.ts"
Start-Process powershell -ArgumentList "-NoExit","-Command",$BackendCmd

# Start frontend (Vite) in a new window
$FrontendCmd = "cd `"$FRONTEND`"; npm run dev"
Start-Process powershell -ArgumentList "-NoExit","-Command",$FrontendCmd

Start-Sleep -Seconds 2

# Open health + app
Start-Process "http://127.0.0.1:8787/api/healthz"
Start-Process "http://localhost:5173/"
