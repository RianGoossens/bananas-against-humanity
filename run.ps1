# Checks everything and starts the game on Windows. Start it through run.cmd.
# Keep this file plain ASCII: Windows PowerShell 5.1 misreads anything else.
param([string]$Mode = "")
Set-Location $PSScriptRoot
$ProgressPreference = "SilentlyContinue"
$onWindows = $env:OS -eq "Windows_NT"
if ($onWindows) { $env:Path = "$env:USERPROFILE\.bun\bin;$env:Path" }
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Good($text) { Write-Host " ok " -ForegroundColor Green -NoNewline; Write-Host $text }
function Warn($text) { Write-Host " !  " -ForegroundColor Yellow -NoNewline; Write-Host $text }
function Stop-Game($text) { Write-Host " X  $text" -ForegroundColor Red; exit 1 }
function Yes($question) { return "$(Read-Host "    $question [Y/n]")" -notmatch "^[nN]" }
function Setting($name) {
  $line = Get-Content .env -ErrorAction SilentlyContinue | Where-Object { $_ -match "^$name=" } | Select-Object -Last 1
  if ($line) { return ($line -replace "^[^=]*=", "").Trim(" `"'") }
  return ""
}

$mock = $Mode -eq "mock"
if ($Mode -and -not $mock) { Stop-Game "Use run.cmd or run.cmd mock" }
Write-Host "`n Bananen tegen de Mensheid`n" -ForegroundColor Yellow

# ---------- Bun and packages ----------
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
  Warn "Bun is not installed."
  if (-not (Yes "Install it now from bun.sh?")) { Stop-Game "The game needs Bun." }
  powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://bun.sh/install.ps1 | iex" | Out-Host
  if (-not (Get-Command bun -ErrorAction SilentlyContinue)) { Stop-Game "Installing Bun failed." }
}
bun install --frozen-lockfile | Out-Host
if ($LASTEXITCODE -eq 0) { Good "Bun $(bun --version) and packages" }
elseif ((Test-Path node_modules/react) -and (Test-Path node_modules/sharp)) { Warn "Could not check the packages (no internet?). Using what is here." }
else { Stop-Game "Installing the packages failed. Is there internet?" }

# ---------- OpenRouter key ----------
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
function Ask-Key {
  Write-Host "    Paste your OpenRouter key (openrouter.ai/keys): right-click or Ctrl+V, then Enter."
  $key = "$(Read-Host '    Key')" -replace "\s", ""
  if ($key -notmatch "^sk-or-[A-Za-z0-9_-]+$") { Warn "That is not an OpenRouter key: it starts with sk-or-"; return }
  $rest = @(Get-Content .env | Where-Object { $_ -notmatch "^OPENROUTER_API_KEY=" })
  [IO.File]::WriteAllLines((Join-Path $PSScriptRoot ".env"), [string[]](@("OPENROUTER_API_KEY=$key") + $rest))
  try { Clear-Host } catch {} # the laptop may be on the TV
}
# Returns the HTTP status (0: no connection) and the answer.
function OpenRouter($path) {
  try {
    $data = Invoke-RestMethod "https://openrouter.ai/api/v1/$path" -Headers @{ Authorization = "Bearer $(Setting OPENROUTER_API_KEY)" } -TimeoutSec 15
    return @{ Status = 200; Data = $data.data }
  } catch {
    $status = 0
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    return @{ Status = $status; Data = $null }
  }
}
if ($mock) {
  $env:MOCK_IMAGES = "1"
  Good "Practice mode: fake images, free"
} else {
  $env:MOCK_IMAGES = "0"
  Remove-Item Env:OPENROUTER_API_KEY -ErrorAction SilentlyContinue # .env decides
  $ready = $false
  for ($try = 1; $try -le 4 -and -not $ready; $try++) {
    if (-not (Setting OPENROUTER_API_KEY)) { Ask-Key; continue }
    $answer = OpenRouter "key"
    if ($answer.Status -eq 200) {
      Good "OpenRouter key works"
      $left = @()
      if ($null -ne $answer.Data.limit_remaining) { $left += [double]$answer.Data.limit_remaining }
      $credits = (OpenRouter "credits").Data
      if ($credits) { $left += $credits.total_credits - $credits.total_usage }
      if ($left.Count) {
        $least = ($left | Measure-Object -Minimum).Minimum
        $text = "`${0:N2} credit left (an image costs about `$0.07)" -f $least
        if ($least -lt 5) { Warn "Only $text. Add more at openrouter.ai/credits" } else { Good $text }
      }
      $ready = $true
    } elseif ($answer.Status -eq 401 -or $answer.Status -eq 403) {
      Warn "OpenRouter refuses this key."
      Ask-Key
    } else {
      Warn "Could not reach OpenRouter to check the key. Is there internet?"
      if (-not (Yes "Start anyway?")) { exit 1 }
      $ready = $true
    }
  }
  if (-not $ready) { Stop-Game "No working OpenRouter key. Try again, or practise with: run.cmd mock" }
}

# ---------- network ----------
$port = $env:PORT
if (-not $port) { $port = Setting PORT }
if (-not $port) { $port = "3000" }
$env:PORT = $port
$url = "http://localhost:$port"
function In-Use {
  $client = New-Object Net.Sockets.TcpClient
  try { $client.Connect("127.0.0.1", [int]$port); return $true } catch { return $false } finally { $client.Dispose() }
}
if (In-Use) { Stop-Game "Port $port is already in use. Is the game still running in another window? Close it there." }
Good "Port $port is free"
Good "If Windows asks about the firewall: choose Allow, or the phones cannot join"

# ---------- which game ----------
Remove-Item Env:NEW_GAME -ErrorAction SilentlyContinue
$recent = Get-ChildItem data/games/*/game.json -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -gt (Get-Date).AddHours(-12) }
if ($recent) {
  Write-Host "`n    There is a game from the last 12 hours."
  if ("$(Read-Host '    Press Enter to continue it, or type n for a new game')" -match "^[nN]") { $env:NEW_GAME = "1" }
}

# ---------- go ----------
if ($onWindows) {
  try {
    $power = Add-Type -Name Power -Namespace Bananen -PassThru -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
    [void]$power::SetThreadExecutionState([uint32]2147483651) # continuous, system and display required
    Good "The laptop stays awake while the game runs. Keep the lid open."
  } catch { Warn "Turn off automatic sleep yourself in the power settings." }
}
Write-Host "`n    Stop the game with Ctrl+C or by closing this window. Everything is saved."
$quick = 0
$opened = $false
while ($true) {
  $began = Get-Date
  $game = Start-Process bun -ArgumentList "server/index.ts" -NoNewWindow -PassThru
  if (-not $opened) {
    for ($i = 0; $i -lt 60 -and -not $game.HasExited -and -not (In-Use); $i++) { Start-Sleep -Milliseconds 500 }
    if ($onWindows -and -not $game.HasExited) { Start-Process $url; $opened = $true }
  }
  $game.WaitForExit()
  if (((Get-Date) - $began).TotalSeconds -lt 10) {
    $quick++
    if ($quick -ge 3) { Stop-Game "The game keeps stopping. The reason is in the lines above." }
  }
  Remove-Item Env:NEW_GAME -ErrorAction SilentlyContinue # after a crash the same game goes on
  Warn "The game stopped by itself. Starting again..."
  Start-Sleep 1
}
