param(
  [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) {
  $python = Get-Command py -ErrorAction SilentlyContinue
}
if (-not $python) {
  throw 'Python was not found. Install Python, or start the app with another static HTTP server.'
}

$root = $PSScriptRoot
Write-Host "Serving WealthNest from $root"
Write-Host "Open http://localhost:$Port in your browser. Press Ctrl+C to stop."
& $python.Source -m http.server $Port --bind 127.0.0.1 --directory $root
