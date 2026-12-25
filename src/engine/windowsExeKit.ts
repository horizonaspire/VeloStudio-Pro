import JSZip from 'jszip';

/**
 * Generates a self-contained Electron + electron-builder Windows 10/11 Desktop Installer Kit (.zip)
 * so the user can compile a traditional native VeloStudioPro-Setup.exe directly on their PC without GitHub.
 */
export async function downloadWindowsDesktopBuilderKit(appOrigin: string) {
  const zip = new JSZip();
  const root = zip.folder('VeloStudioPro-Desktop-Builder')!;

  const safeOrigin = appOrigin && appOrigin.startsWith('http') ? appOrigin : 'https://localhost:3000';

  root.file(
    'package.json',
    JSON.stringify(
      {
        name: 'velostudio-pro-desktop',
        productName: 'VeloStudio Pro',
        version: '1.0.0',
        description: 'VeloStudio Pro — Road Cycling Telemetry Video Studio for Windows 10/11',
        main: 'electron/main.cjs',
        scripts: {
          start: 'electron .',
          'build:win': 'electron-builder --win nsis',
        },
        devDependencies: {
          electron: '^33.2.0',
          'electron-builder': '^25.1.8',
        },
        build: {
          appId: 'com.velostudio.pro.desktop',
          productName: 'VeloStudio Pro',
          directories: {
            output: 'dist-installer',
          },
          files: ['electron/**/*', 'package.json'],
          win: {
            target: [{ target: 'nsis', arch: ['x64'] }],
          },
          nsis: {
            oneClick: false,
            allowToChangeInstallationDirectory: true,
            createDesktopShortcut: true,
            createStartMenuShortcut: true,
            shortcutName: 'VeloStudio Pro',
          },
        },
      },
      null,
      2
    )
  );

  root.file(
    'electron/main.cjs',
    `const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');

const STUDIO_URL = process.env.VELOSTUDIO_URL || '${safeOrigin}';

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: '#111317',
    title: 'VeloStudio Pro — Road Cycling Telemetry Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Hide default browser chrome so it runs as a dedicated Windows NLE application
  Menu.setApplicationMenu(null);

  win.loadURL(STUDIO_URL);

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
`
  );

  root.file(
    'electron/preload.cjs',
    `const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('veloDesktop', {
  isDesktopApp: true,
  platform: process.platform,
});
`
  );

  root.file(
    'Build-VeloStudioPro-Setup.bat',
    `@echo off
setlocal
title VeloStudio Pro - Windows Desktop Installer Builder
echo ============================================================
echo   VeloStudio Pro - Local Windows 10/11 Setup.exe Builder
echo ============================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is required to compile the Windows installer.
  echo Download Node.js LTS from https://nodejs.org and re-run this script.
  pause
  exit /b 1
)

echo [1/2] Installing Electron desktop runtime...
call npm install
if %errorlevel% neq 0 (
  echo [ERROR] npm install failed. Check your internet connection and retry.
  pause
  exit /b 1
)

echo.
echo [2/2] Building VeloStudio Pro Windows Setup.exe installer...
call npm run build:win
if %errorlevel% neq 0 (
  echo [ERROR] Build failed.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo [SUCCESS] Your installer is ready inside: dist-installer\\
echo Double-click "VeloStudio Pro Setup 1.0.0.exe" to install!
echo ============================================================
pause
`
  );

  root.file(
    'README-WINDOWS-INSTALL.txt',
    `VeloStudio Pro — Windows 10 / 11 Desktop Installation Guide
===========================================================

OPTION A — Instant 1-Click Install (Recommended, Zero Build Step)
-----------------------------------------------------------------
1. Open VeloStudio Pro in Microsoft Edge or Google Chrome on Windows.
2. Click "Install Desktop App" in the top right of VeloStudio Pro
   (or click the install icon in the browser address bar).
3. Windows immediately creates a Desktop shortcut, Start Menu entry,
   Taskbar icon, and standalone app window with offline caching.

OPTION B — Build a Traditional VeloStudioPro-Setup.exe Locally
--------------------------------------------------------------
1. Extract this folder to a short path such as C:\\VeloStudioPro
   (avoid extracting inside OneDrive).
2. Make sure Node.js LTS (https://nodejs.org) is installed on Windows.
3. Double-click "Build-VeloStudioPro-Setup.bat".
4. When finished, open the "dist-installer" folder and run
   "VeloStudio Pro Setup 1.0.0.exe".
`
  );

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'VeloStudioPro-Windows-Desktop-Kit.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
