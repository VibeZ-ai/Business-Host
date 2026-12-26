param(
  [int]$Port = 8080,
  [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PublicDir = Join-Path $RootDir "public"

$sqlitePath = Join-Path $RootDir "lib\SqliteEngine.cs"
$apiPath    = Join-Path $RootDir "lib\ApiHandler.cs"
$httpPath   = Join-Path $RootDir "lib\MiniHttpServer.cs"

Add-Type -Path @($sqlitePath, $apiPath, $httpPath) -ReferencedAssemblies "System.Web.Extensions"

$api = New-Object BusinessLedger.ApiHandler($RootDir)
$server = New-Object BusinessLedger.MiniHttpServer($api, $PublicDir)

try {
  $boundPort = $server.Start($Port, 15)
  $url = "http://127.0.0.1:$boundPort/"
  Write-Host "====================================================="
  Write-Host "  OFFLINE BUSINESS LEDGER — SQLite Server Ready"
  Write-Host "  URL     : $url"
  Write-Host "  DB File : $(Join-Path $RootDir 'data\business.db')"
  Write-Host "  Engine  : SQLite $([BusinessLedger.SqliteDb]::LibVersion())"
  Write-Host "====================================================="
  Write-Host "LISTENING_URL=$url"

  if ($OpenBrowser) {
    Start-Process $url
  }

  $server.RunLoop()
} finally {
  $server.Stop()
  $api.Dispose()
}
