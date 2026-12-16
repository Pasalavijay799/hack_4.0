param([switch]$Build, [switch]$Reset)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if ($Reset) {
        Remove-Item -LiteralPath 'backend\workspace.sqlite3','backend\workspace.sqlite3-wal','backend\workspace.sqlite3-shm','backend\.local-review.json' -Force -ErrorAction SilentlyContinue
        Write-Host 'Cleared local demo database and practice review state.'
    }
    if (-not (Test-Path -LiteralPath '.venv\Scripts\python.exe')) {
        uv venv --python 3.11 .venv
        if ($LASTEXITCODE) {throw 'Could not create the Python environment.'}
        $Build = $true
    }
    if ($Build -or -not (Test-Path -LiteralPath 'frontend\dist\index.html')) {
        uv pip install --python .venv\Scripts\python.exe -r backend\requirements-dev.txt
        if ($LASTEXITCODE) {throw 'Could not install the Python dependencies.'}
        npm.cmd ci --prefix frontend --no-audit --no-fund
        if ($LASTEXITCODE) {throw 'Could not install the frontend dependencies.'}
        npm.cmd run build --prefix frontend
        if ($LASTEXITCODE) {throw 'Could not build the frontend.'}
    }
    & .\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8766
} finally {
    Pop-Location
}
