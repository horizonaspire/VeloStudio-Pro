import JSZip from 'jszip';

export interface DesktopKitOptions {
  appOrigin: string;
  githubRepo?: string;
  githubBranch?: string;
}

function toCRLF(text: string): string {
  return text.replace(/\r?\n/g, '\r\n');
}

function sanitizeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'))
    ) {
      if (/["'`$;&|<>%\r\n]/.test(parsed.origin)) return '';
      return parsed.origin;
    }
  } catch {
    // invalid URL
  }
  return '';
}

function sanitizeGithubRepo(raw?: string): string {
  if (!raw) return '';
  let cleaned = raw.trim();
  const httpsMatch = cleaned.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?\/?$/i);
  const sshMatch = cleaned.match(/^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i);
  if (httpsMatch) cleaned = `${httpsMatch[1]}/${httpsMatch[2]}`;
  else if (sshMatch) cleaned = `${sshMatch[1]}/${sshMatch[2]}`;
  const parts = cleaned.replace(/^\/+|\/+$/g, '').split('/');
  if (parts.length !== 2) return '';
  const [owner, rawRepo] = parts;
  const repo = rawRepo.replace(/\.git$/i, '');
  const seg = /^[a-zA-Z0-9._-]{1,100}$/;
  if (!seg.test(owner) || !seg.test(repo) || owner === '..' || repo === '..') return '';
  return `${owner}/${repo}`;
}

function sanitizeBranch(raw?: string): string {
  const b = (raw || 'main').trim();
  if (
    !/^[a-zA-Z0-9._/-]{1,80}$/.test(b) ||
    b.startsWith('-') ||
    b.startsWith('/') ||
    b.includes('..') ||
    b.includes('@{')
  ) {
    return 'main';
  }
  return b;
}

/**
 * Generates a bulletproof, CRLF-guaranteed PowerShell-powered 1-Click Installer (v3).
 * Eliminates all Windows cmd.exe LF/block parsing bugs, Program Files EPERM locks,
 * system32 admin path bugs, and electron-builder Access Denied errors.
 */
export async function downloadWindowsDesktopBuilderKit(
  input: string | DesktopKitOptions
) {
  const opts: DesktopKitOptions =
    typeof input === 'string' ? { appOrigin: input } : input;

  const zip = new JSZip();
  const root = zip.folder('VeloStudioPro-Installer-v3')!;

  const safeOrigin = sanitizeOrigin(opts.appOrigin);
  const isHostedStudioUrl =
    Boolean(safeOrigin) &&
    !safeOrigin.includes('localhost') &&
    !safeOrigin.includes('127.0.0.1');
  const safeRepo = sanitizeGithubRepo(opts.githubRepo);
  const safeBranch = sanitizeBranch(opts.githubBranch);
  const githubCloneUrl = safeRepo ? `https://github.com/${safeRepo}.git` : '';

  // Tiny 4-line CRLF bootstrapper so double-clicking launches PowerShell cleanly
  root.file(
    '1-Click-Install-VeloStudioPro.bat',
    toCRLF(`@echo off
cd /d "%~dp0"
title VeloStudio Pro - 1-Click Installer (v3)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
pause
`)
  );

  // Full PowerShell installer with strict error handling, automatic cleanup, and Desktop/Start Menu shortcuts
  root.file(
    'install.ps1',
    toCRLF(`$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'VeloStudio Pro - 1-Click Windows Installer (v3)'

$InstallDir = Join-Path $env:LOCALAPPDATA 'VeloStudioPro'
$AppDir = Join-Path $InstallDir 'app'
$DefaultRepo = '${githubCloneUrl}'
$DefaultBranch = '${safeBranch}'
$DefaultStudioUrl = '${isHostedStudioUrl ? safeOrigin : ''}'

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

Write-Host '==============================================================' -ForegroundColor Cyan
Write-Host '  VeloStudio Pro - Permanent 1-Click Windows Installer (v3)' -ForegroundColor White
Write-Host '==============================================================' -ForegroundColor Cyan
Write-Host ''
Write-Host "  Install folder: $InstallDir" -ForegroundColor Gray
Write-Host '  (No Administrator needed. Works from any folder.)' -ForegroundColor Gray
Write-Host ''
Write-Host 'Choose how you want VeloStudio Pro installed on your PC:' -ForegroundColor White
Write-Host ''
Write-Host '  [1] Full Local Install from GitHub (Recommended)' -ForegroundColor Green
Write-Host '      - Runs 100% locally on your PC with full video transcoding'
Write-Host '      - Click "Updates" inside the app to pull new versions from GitHub'
Write-Host ''
Write-Host '  [2] Instant Studio Desktop App (Fastest - No Node or Git needed)' -ForegroundColor Yellow
Write-Host '      - Connects straight to your Published AI Studio https:// URL'
Write-Host '      - Opens as a frameless Desktop App and syncs when you re-publish'
Write-Host ''

$mode = (Read-Host 'Type 1 or 2 and press Enter [default: 1]').Trim()
if ([string]::IsNullOrWhiteSpace($mode)) { $mode = '1' }

function Create-Shortcuts {
  param([string]$LauncherBatPath)
  $ws = New-Object -ComObject WScript.Shell
  $desktopLnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'VeloStudio Pro.lnk'
  $startLnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'VeloStudio Pro.lnk'
  foreach ($lnkPath in @($desktopLnk, $startLnk)) {
    $sc = $ws.CreateShortcut($lnkPath)
    $sc.TargetPath = $LauncherBatPath
    $sc.WorkingDirectory = $InstallDir
    $sc.WindowStyle = 7
    $sc.Description = 'VeloStudio Pro - Road Cycling Telemetry Video Studio'
    $sc.Save()
  }
}

function Write-LaunchWrapper {
  $launcherBat = Join-Path $InstallDir 'Launch-VeloStudioPro.bat'
  $batContent = "@echo off\`r\`npowershell -NoProfile -ExecutionPolicy Bypass -File \`"%~dp0launch.ps1\`"\`r\`n"
  Set-Content -Path $launcherBat -Value $batContent -Encoding ASCII
  return $launcherBat
}

if ($mode -eq '2') {
  Write-Host ''
  Write-Host '--- Setting up Studio Desktop App ---' -ForegroundColor Cyan
  $studioUrl = $DefaultStudioUrl
  if ([string]::IsNullOrWhiteSpace($studioUrl)) {
    Write-Host 'In AI Studio, click Publish to get your live https:// URL, then paste it below.' -ForegroundColor Gray
    $studioUrl = (Read-Host 'Published Studio URL (https://...)').Trim()
  }
  if (-not ($studioUrl -match '^https://')) {
    Write-Host '[ERROR] Please enter a valid https:// published Studio URL.' -ForegroundColor Red
    exit 1
  }

  Set-Content -Path (Join-Path $InstallDir 'studio-url.txt') -Value $studioUrl -Encoding UTF8
  $launchPs1 = @'
$appUrl = (Get-Content (Join-Path $PSScriptRoot 'studio-url.txt') -Raw).Trim()
$pf86 = [Environment]::GetFolderPath('ProgramFilesX86')
$pf64 = [Environment]::GetFolderPath('ProgramFiles')
$browsers = @(
  (Join-Path $pf86 'Microsoft\\Edge\\Application\\msedge.exe'),
  (Join-Path $pf64 'Microsoft\\Edge\\Application\\msedge.exe'),
  (Join-Path $pf64 'Google\\Chrome\\Application\\chrome.exe'),
  (Join-Path $pf86 'Google\\Chrome\\Application\\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA 'Google\\Chrome\\Application\\chrome.exe')
)
foreach ($b in $browsers) {
  if ($b -and (Test-Path $b)) {
    Start-Process -FilePath $b -ArgumentList "--app=$appUrl", "--window-size=1440,900"
    exit 0
  }
}
Start-Process $appUrl
'@
  Set-Content -Path (Join-Path $InstallDir 'launch.ps1') -Value $launchPs1 -Encoding UTF8
  $launcherBat = Write-LaunchWrapper
  Create-Shortcuts -LauncherBatPath $launcherBat

  Write-Host ''
  Write-Host '[SUCCESS] VeloStudio Pro Studio Desktop App is installed!' -ForegroundColor Green
  Write-Host '  - Desktop & Start Menu shortcuts created: "VeloStudio Pro"' -ForegroundColor White
  Write-Host '  - Launching VeloStudio Pro now...' -ForegroundColor Gray
  Start-Process -FilePath $launcherBat
  exit 0
}

# Option 1: Full Local Install from GitHub
Write-Host ''
Write-Host '--- Setting up Full Local GitHub Installation ---' -ForegroundColor Cyan

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Host '[ERROR] Git is not installed yet. Download it from https://git-scm.com/download/win and re-run.' -ForegroundColor Red
  exit 1
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host '[ERROR] Node.js is not installed yet. Download Node.js LTS from https://nodejs.org and re-run.' -ForegroundColor Red
  exit 1
}

$repoInput = $DefaultRepo
if ([string]::IsNullOrWhiteSpace($repoInput)) {
  Write-Host ''
  Write-Host 'Paste your GitHub repository (example: your-username/velostudio-pro or https://github.com/...)' -ForegroundColor Gray
  $repoInput = (Read-Host 'GitHub Repository').Trim()
}
$repoInput = $repoInput.Trim().Trim('"').Trim("'")
if ([string]::IsNullOrWhiteSpace($repoInput)) {
  Write-Host '[ERROR] GitHub repository is required for Option 1.' -ForegroundColor Red
  exit 1
}

# Normalize owner/repo shorthand into full HTTPS GitHub clone URL
if ($repoInput -match '^[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+$') {
  $repoUrl = "https://github.com/$repoInput.git"
} else {
  $repoUrl = $repoInput
}

Write-Host ''
$hasValidLocalRepo = (Test-Path (Join-Path $AppDir '.git')) -and (Test-Path (Join-Path $AppDir 'package.json'))

if ($hasValidLocalRepo) {
  Write-Host "[1/3] Updating existing installation from $repoUrl ..." -ForegroundColor Cyan
  & git -C $AppDir pull --ff-only
  if ($LASTEXITCODE -ne 0) {
    Write-Host '[WARN] Could not fast-forward pull; performing a fresh clean clone...' -ForegroundColor Yellow
    Remove-Item -Recurse -Force $AppDir
    $hasValidLocalRepo = $false
  }
}

if (-not $hasValidLocalRepo) {
  if (Test-Path $AppDir) {
    Remove-Item -Recurse -Force $AppDir
  }
  Write-Host "[1/3] Cloning VeloStudio Pro from $repoUrl ..." -ForegroundColor Cyan
  & git clone --branch $DefaultBranch $repoUrl $AppDir
  if ($LASTEXITCODE -ne 0) {
    Write-Host "[INFO] Trying repository default branch..." -ForegroundColor Yellow
    if (Test-Path $AppDir) { Remove-Item -Recurse -Force $AppDir }
    & git clone $repoUrl $AppDir
    if ($LASTEXITCODE -ne 0) {
      Write-Host ''
      Write-Host '[ERROR] git clone failed!' -ForegroundColor Red
      Write-Host '  1. Make sure you already pushed VeloStudio Pro to GitHub from AI Studio.' -ForegroundColor Yellow
      Write-Host '  2. Double-check the repo URL (and sign in if your repo is private).' -ForegroundColor Yellow
      exit 1
    }
  }
}

if (-not (Test-Path (Join-Path $AppDir 'package.json'))) {
  Write-Host ''
  Write-Host "[ERROR] Downloaded repository does not contain package.json in $AppDir." -ForegroundColor Red
  Write-Host 'Make sure you pushed the VeloStudio Pro code to that GitHub repository first.' -ForegroundColor Yellow
  exit 1
}

Write-Host ''
Write-Host "[2/3] Installing app packages into $AppDir ..." -ForegroundColor Cyan
Push-Location $AppDir
try {
  & npm.cmd install --no-audit --no-fund --legacy-peer-deps
  if ($LASTEXITCODE -ne 0) {
    Write-Host '[ERROR] npm install failed. Check your internet connection and retry.' -ForegroundColor Red
    exit 1
  }
} finally {
  Pop-Location
}

Write-Host ''
Write-Host '[3/3] Creating Desktop and Start Menu shortcuts...' -ForegroundColor Cyan

$localLaunchPs1 = @'
$AppDir = Join-Path $env:LOCALAPPDATA 'VeloStudioPro\\app'
$PkgPath = Join-Path $AppDir 'package.json'
if (-not (Test-Path $PkgPath)) {
  Write-Host '[ERROR] VeloStudio Pro files not found. Please re-run 1-Click-Install-VeloStudioPro.bat.' -ForegroundColor Red
  Read-Host 'Press Enter to close'
  exit 1
}

function Test-ServerReady {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 -Uri 'http://localhost:3000/api/health'
    return ($r.StatusCode -eq 200)
  } catch {
    return $false
  }
}

if (-not (Test-ServerReady)) {
  Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', 'npm run dev' -WorkingDirectory $AppDir -WindowStyle Minimized
  for ($i = 0; $i -lt 50; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-ServerReady) { break }
  }
}

$appUrl = 'http://localhost:3000'
$pf86 = [Environment]::GetFolderPath('ProgramFilesX86')
$pf64 = [Environment]::GetFolderPath('ProgramFiles')
$browsers = @(
  (Join-Path $pf86 'Microsoft\\Edge\\Application\\msedge.exe'),
  (Join-Path $pf64 'Microsoft\\Edge\\Application\\msedge.exe'),
  (Join-Path $pf64 'Google\\Chrome\\Application\\chrome.exe'),
  (Join-Path $pf86 'Google\\Chrome\\Application\\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA 'Google\\Chrome\\Application\\chrome.exe')
)
foreach ($b in $browsers) {
  if ($b -and (Test-Path $b)) {
    Start-Process -FilePath $b -ArgumentList "--app=$appUrl", "--window-size=1440,900"
    exit 0
  }
}
Start-Process $appUrl
'@

Set-Content -Path (Join-Path $InstallDir 'launch.ps1') -Value $localLaunchPs1 -Encoding UTF8
$launcherBat = Write-LaunchWrapper
Create-Shortcuts -LauncherBatPath $launcherBat

Write-Host ''
Write-Host '==============================================================' -ForegroundColor Green
Write-Host '  [SUCCESS] VeloStudio Pro is permanently installed!' -ForegroundColor Green
Write-Host '==============================================================' -ForegroundColor Green
Write-Host '  - Desktop shortcut created: "VeloStudio Pro"' -ForegroundColor White
Write-Host '  - Start Menu shortcut created: "VeloStudio Pro"' -ForegroundColor White
Write-Host '  - To update later: click "Updates" -> "Pull & Update from GitHub"' -ForegroundColor White
Write-Host ''
Write-Host 'Launching VeloStudio Pro now...' -ForegroundColor Cyan
Start-Process -FilePath $launcherBat
`)
  );

  root.file(
    'Update-VeloStudioPro.bat',
    toCRLF(`@echo off
cd /d "%~dp0"
title VeloStudio Pro - Quick GitHub Updater
powershell -NoProfile -ExecutionPolicy Bypass -Command "$app = Join-Path $env:LOCALAPPDATA 'VeloStudioPro\\app'; if (-not (Test-Path (Join-Path $app '.git'))) { Write-Host '[ERROR] Run 1-Click-Install-VeloStudioPro.bat first.' -ForegroundColor Red; exit 1 }; git -C $app pull --ff-only; Push-Location $app; npm.cmd install --no-audit --no-fund --legacy-peer-deps; Pop-Location; Write-Host '[SUCCESS] Updated!' -ForegroundColor Green"
pause
`)
  );

  root.file(
    'install-mac-linux.sh',
    `#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

INSTALL_DIR="$HOME/.velostudio-pro"
APP_DIR="$INSTALL_DIR/app"
REPO_URL=${JSON.stringify(githubCloneUrl)}
BRANCH=${JSON.stringify(safeBranch)}

mkdir -p "$INSTALL_DIR"

if [ -z "$REPO_URL" ]; then
  read -r -p "Paste your GitHub repository (owner/repo or https://github.com/...): " REPO_URL
fi

if [[ "$REPO_URL" =~ ^[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+$ ]]; then
  REPO_URL="https://github.com/$REPO_URL.git"
fi

if [ ! -d "$APP_DIR/.git" ] || [ ! -f "$APP_DIR/package.json" ]; then
  rm -rf "$APP_DIR"
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR" || git clone "$REPO_URL" "$APP_DIR"
else
  git -C "$APP_DIR" pull --ff-only
fi

cd "$APP_DIR"
npm install --no-audit --no-fund --legacy-peer-deps
echo "Starting VeloStudio Pro at http://localhost:3000 ..."
(sleep 3 && (open "http://localhost:3000" 2>/dev/null || xdg-open "http://localhost:3000" 2>/dev/null || true)) &
npm run dev
`
  );

  root.file(
    'README-INSTALL-V3.txt',
    toCRLF(`VeloStudio Pro — Permanent 1-Click Installer (v3)
=================================================

HOW TO INSTALL ON WINDOWS:
--------------------------
1. Unzip this folder anywhere and double-click "1-Click-Install-VeloStudioPro.bat".
   (No Administrator rights needed!)
2. Choose:
   [1] Full Local Install from GitHub (accepts "owner/repo" OR full https://github.com/... link)
   [2] Instant Studio Desktop App (paste your Published AI Studio https:// URL — zero Node/Git needed!)
3. A "VeloStudio Pro" shortcut is automatically placed on your Desktop and Start Menu.
   Double-click it anytime to launch VeloStudio Pro in a clean frameless app window!

HOW TO UPDATE LATER:
--------------------
- Click "Updates" in the top bar of VeloStudio Pro:
  * GitHub mode: "Pull & Update from GitHub" pulls new commits and reloads automatically.
  * Studio mode: "Sync & Update from Studio" loads your latest published AI Studio build.
`)
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'VeloStudioPro-Installer-v3.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
