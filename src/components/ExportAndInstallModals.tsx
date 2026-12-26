import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  HardDrive,
  Laptop,
  Loader2,
  MonitorDown,
  Package,
  X,
} from 'lucide-react';
import { downloadWindowsDesktopBuilderKit } from '../engine/windowsExeKit';
import type { AspectRatio } from '../types/studio';

export interface ExportOptions {
  resolution: '4k' | '1080p' | '720p';
  fps: 30 | 60;
  mode: 'composited' | 'transparent-alpha' | 'chroma-key';
  includeOutro: boolean;
  includeAudio: boolean;
}

interface ExportModalProps {
  open: boolean;
  aspectRatio: AspectRatio;
  totalDurationSec: number;
  defaultIncludeOutro: boolean;
  isExporting: boolean;
  progress: number; // 0..1
  statusText: string;
  onClose: () => void;
  onStartExport: (opts: ExportOptions) => void;
  onCancelExport: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  aspectRatio,
  totalDurationSec,
  defaultIncludeOutro,
  isExporting,
  progress,
  statusText,
  onClose,
  onStartExport,
  onCancelExport,
}) => {
  const [resolution, setResolution] = useState<'4k' | '1080p' | '720p'>('1080p');
  const [fps, setFps] = useState<30 | 60>(30);
  const [mode, setMode] = useState<'composited' | 'transparent-alpha' | 'chroma-key'>('composited');
  const [includeOutro, setIncludeOutro] = useState(defaultIncludeOutro);
  const [includeAudio, setIncludeAudio] = useState(true);

  if (!open) return null;

  const dims =
    aspectRatio === '9:16'
      ? resolution === '4k'
        ? '2160 × 3840'
        : resolution === '1080p'
        ? '1080 × 1920'
        : '720 × 1280'
      : aspectRatio === '4:5'
      ? resolution === '4k'
        ? '2160 × 2700'
        : resolution === '1080p'
        ? '1080 × 1350'
        : '720 × 900'
      : resolution === '4k'
      ? '3840 × 2160'
      : resolution === '1080p'
      ? '1920 × 1080'
      : '1280 × 720';

  const finalDur = totalDurationSec + (includeOutro && mode === 'composited' ? 4 : 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-lg border border-white/12 bg-[#181B20] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Film className="h-4 w-4 text-[#2563EB]" />
            Export Road Cycling Video
          </div>
          {!isExporting && (
            <button onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {/* Output Mode */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300">Render Mode</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                disabled={isExporting}
                onClick={() => setMode('composited')}
                className={`rounded-md border p-2.5 text-left transition-colors ${
                  mode === 'composited'
                    ? 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                    : 'border-white/10 bg-[#111317] text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="text-xs font-semibold">Full Video</div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  Footage + HUD + Maps
                </div>
              </button>
              <button
                disabled={isExporting}
                onClick={() => setMode('transparent-alpha')}
                className={`rounded-md border p-2.5 text-left transition-colors ${
                  mode === 'transparent-alpha'
                    ? 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                    : 'border-white/10 bg-[#111317] text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="text-xs font-semibold">Alpha Overlay</div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  Transparent .webm VP9
                </div>
              </button>
              <button
                disabled={isExporting}
                onClick={() => setMode('chroma-key')}
                className={`rounded-md border p-2.5 text-left transition-colors ${
                  mode === 'chroma-key'
                    ? 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                    : 'border-white/10 bg-[#111317] text-slate-300 hover:border-white/25'
                }`}
              >
                <div className="text-xs font-semibold">Green Screen</div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  Chroma #00FF00 HUD
                </div>
              </button>
            </div>
          </div>

          {/* Resolution & FPS */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Resolution ({dims})</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['4k', '1080p', '720p'] as const).map((r) => (
                  <button
                    key={r}
                    disabled={isExporting}
                    onClick={() => setResolution(r)}
                    className={`rounded border py-1.5 font-mono-tabular text-xs font-medium uppercase ${
                      resolution === r
                        ? 'border-[#2563EB] bg-[#2563EB] text-white'
                        : 'border-white/10 bg-[#111317] text-slate-300'
                    }`}
                  >
                    {r === '4k' ? '4K UHD' : r}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Frame Rate</label>
              <div className="grid grid-cols-2 gap-1.5">
                {([30, 60] as const).map((f) => (
                  <button
                    key={f}
                    disabled={isExporting}
                    onClick={() => setFps(f)}
                    className={`rounded border py-1.5 font-mono-tabular text-xs font-medium ${
                      fps === f
                        ? 'border-[#2563EB] bg-[#2563EB] text-white'
                        : 'border-white/10 bg-[#111317] text-slate-300'
                    }`}
                  >
                    {f} fps
                  </button>
                ))}
              </div>
            </div>
          </div>

          {mode === 'composited' && (
            <div className="space-y-2">
              <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-3 py-2.5">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Mix A1 Wind-Filtered Audio + A2 Music into Export
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Muxes camera audio (with high-pass wind filter) &amp; music directly into the saved file
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={isExporting}
                  checked={includeAudio}
                  onChange={(e) => setIncludeAudio(e.target.checked)}
                  className="h-4 w-4 accent-[#2563EB]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-3 py-2.5">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Append 4s Animated Route Flyover Outro
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Progressive colored route draw-in, distance, elevation gain, max speed &amp; avg W/kg
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled={isExporting}
                  checked={includeOutro}
                  onChange={(e) => setIncludeOutro(e.target.checked)}
                  className="h-4 w-4 accent-[#2563EB]"
                />
              </label>
            </div>
          )}

          {/* Export Progress */}
          {isExporting ? (
            <div className="space-y-2 rounded-md border border-[#2563EB]/40 bg-[#111317] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-slate-100">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B82F6]" />
                  {statusText}
                </span>
                <span className="font-mono-tabular font-semibold text-[#60A5FA]">
                  {Math.round(progress * 100)}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.round(progress * 100))}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400">
                Rendering frames locally on your computer with zero cloud upload. Keep this window visible until saving completes.
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-md border border-white/[0.07] bg-[#14171D] px-3 py-2 text-xs text-slate-300">
              <span>Output Sequence Duration</span>
              <span className="font-mono-tabular font-semibold text-white">
                {finalDur.toFixed(1)}s · {aspectRatio}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.08] px-5 py-3">
          {isExporting ? (
            <button
              onClick={onCancelExport}
              className="rounded-md border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
            >
              Cancel Render
            </button>
          ) : (
            <>
              <button
                onClick={onClose}
                className="rounded-md border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5"
              >
                Close
              </button>
              <button
                onClick={() =>
                  onStartExport({ resolution, fps, mode, includeOutro, includeAudio })
                }
                className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Render &amp; Save Video
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

interface DesktopInstallModalProps {
  open: boolean;
  canNativePrompt: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  defaultStudioUrl?: string;
  defaultGithubRepo?: string;
  defaultGithubBranch?: string;
  onClose: () => void;
  onTriggerNativeInstall: () => Promise<boolean>;
  onOpenUpdater?: () => void;
}

export const DesktopInstallModal: React.FC<DesktopInstallModalProps> = ({
  open,
  canNativePrompt,
  isInstalled,
  isIOS,
  defaultStudioUrl = '',
  defaultGithubRepo = '',
  defaultGithubBranch = 'main',
  onClose,
  onTriggerNativeInstall,
  onOpenUpdater,
}) => {
  const [downloadingKit, setDownloadingKit] = useState(false);
  const [kitDone, setKitDone] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [customPublishedUrl, setCustomPublishedUrl] = useState(defaultStudioUrl);
  const [customGithubRepo, setCustomGithubRepo] = useState(defaultGithubRepo);

  if (!open) return null;

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isPrivateDevPreview =
    hostname.startsWith('ais-dev-') || hostname.startsWith('ais-pre-');
  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(standaloneUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // Fallback ignored if clipboard permission blocked in iframe
    }
  };

  const handleDownloadExeKit = async () => {
    setDownloadingKit(true);
    try {
      const targetOrigin = customPublishedUrl.trim().startsWith('http')
        ? customPublishedUrl.trim().replace(/\/+$/, '')
        : isPrivateDevPreview
        ? 'http://localhost:3000'
        : window.location.origin;
      await downloadWindowsDesktopBuilderKit({
        appOrigin: targetOrigin,
        githubRepo: customGithubRepo.trim() || defaultGithubRepo,
        githubBranch: defaultGithubBranch || 'main',
      });
      setKitDone(true);
    } finally {
      setDownloadingKit(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-lg border border-white/12 bg-[#181B20] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Laptop className="h-4 w-4 text-[#2563EB]" />
            Install VeloStudio Pro on Your Computer
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[78vh] overflow-y-auto p-5 space-y-4">
          {/* Option 1: Direct Standalone Desktop App Install */}
          <div className="rounded-md border border-[#2563EB]/40 bg-[#14171D] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  1. Instant Standalone Desktop App (Syncs with Studio)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Installs VeloStudio Pro onto Windows 10/11 or macOS directly from Chrome or Edge with a Desktop icon, frameless studio window, offline caching, and 1-click Studio updates via the top-bar <strong className="text-slate-200">Updates</strong> button.
                </p>
              </div>
              <MonitorDown className="h-5 w-5 shrink-0 text-[#3B82F6]" />
            </div>

            {isInstalled ? (
              <div className="flex items-center gap-2 rounded bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                VeloStudio Pro is already running in standalone desktop mode.
              </div>
            ) : canNativePrompt ? (
              <button
                onClick={async () => {
                  const ok = await onTriggerNativeInstall();
                  if (ok) onClose();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
              >
                <MonitorDown className="h-4 w-4" />
                Install VeloStudio Pro Now
              </button>
            ) : isIOS ? (
              <div className="rounded border border-white/10 bg-[#111317] p-3 text-xs text-slate-300 space-y-1">
                <div>1. Tap the <strong>Share</strong> icon in Safari.</div>
                <div>2. Scroll down and choose <strong>Add to Home Screen</strong>.</div>
              </div>
            ) : isPrivateDevPreview ? (
              <div className="rounded border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100 space-y-2">
                <div className="font-semibold text-amber-300">
                  Publish once to unlock 1-click desktop installation:
                </div>
                <div className="text-slate-200 space-y-1">
                  <div>
                    1. Publish/deploy VeloStudio Pro from your AI Studio toolbar to get your own live app URL.
                  </div>
                  <div>
                    2. Open your published URL in Chrome or Edge, then click <strong>Install Desktop App → Install VeloStudio Pro Now</strong>.
                  </div>
                  <div>
                    3. Anytime you publish changes in AI Studio later, click <strong>Updates → Sync &amp; Update from Studio</strong> inside your installed app.
                  </div>
                </div>
              </div>
            ) : isInIframe ? (
              <div className="space-y-2.5">
                <div className="rounded border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
                  Chrome and Edge block 1-click app installation inside an embedded frame. Open VeloStudio Pro in its own browser tab first—then click <strong>Install Desktop App</strong>.
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={standaloneUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in Standalone Tab to Install
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#20242B] px-3 py-2.5 text-xs font-medium text-slate-200 hover:border-white/30 transition-colors"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Link
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded border border-white/10 bg-[#111317] p-3 text-xs text-slate-300 space-y-1.5">
                <div className="font-semibold text-slate-100">
                  Install in 2 clicks in Chrome or Edge (no download needed):
                </div>
                <div>
                  1. Click the <strong>Install VeloStudio Pro</strong> icon on the right side of your browser address bar.
                </div>
                <div>
                  2. Or open the browser menu (<strong>⋮</strong> or <strong>⋯</strong>) → <strong>Apps</strong> → <strong>Install VeloStudio Pro</strong>.
                </div>
              </div>
            )}
          </div>

          {/* Option 2: Zero-Admin 1-Click Desktop Installer (GitHub or Studio) */}
          <div className="rounded-md border border-white/10 bg-[#14171D] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  2. Permanent 1-Click Computer Installer (v3 — Zero Admin Needed)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Unzip anywhere and double-click <code className="text-slate-200">1-Click-Install-VeloStudioPro.bat</code>. Powered by native Windows PowerShell (no batch quirks), installs cleanly into your user AppData folder, creates Desktop &amp; Start Menu shortcuts, auto-starts the local server before opening a frameless app window, and connects to GitHub or your Published Studio URL for 1-click updates.
                </p>
              </div>
              <Package className="h-5 w-5 shrink-0 text-[#F59E0B]" />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-300">
                  GitHub Repository (for local install &amp; updates)
                </label>
                <input
                  type="text"
                  value={customGithubRepo}
                  onChange={(e) => setCustomGithubRepo(e.target.value)}
                  placeholder="your-username/velostudio-pro"
                  className="w-full rounded border border-white/15 bg-[#111317] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#F59E0B] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-300">
                  Published Studio URL (optional for Cloud Desktop mode)
                </label>
                <input
                  type="url"
                  value={customPublishedUrl}
                  onChange={(e) => setCustomPublishedUrl(e.target.value)}
                  placeholder="https://your-published-app.run.app"
                  className="w-full rounded border border-white/15 bg-[#111317] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#F59E0B] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <HardDrive className="h-3.5 w-3.5 shrink-0" />
                PowerShell-backed · Auto Desktop shortcut · Windows &amp; macOS/Linux
              </div>
              <button
                onClick={handleDownloadExeKit}
                disabled={downloadingKit}
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-white/15 bg-[#20242B] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#F59E0B] transition-colors whitespace-nowrap"
              >
                {downloadingKit ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-[#F59E0B]" />
                )}
                {kitDone ? 'Downloaded Installer (v3)' : 'Download 1-Click Installer (v3)'}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.08] px-5 py-3">
          {onOpenUpdater ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenUpdater();
              }}
              className="text-xs font-medium text-[#93C5FD] hover:text-white transition-colors"
            >
              Configure GitHub / Studio Updates →
            </button>
          ) : (
            <span />
          )}
          <button
            onClick={onClose}
            className="rounded-md border border-white/10 px-4 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/5"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
