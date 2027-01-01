import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  HardDrive,
  Laptop,
  Link2,
  Loader2,
  MonitorDown,
  Package,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import { downloadWindowsDesktopBuilderKit } from '../engine/windowsExeKit';
import type { AspectRatio } from '../types/studio';

export type ExportEncoderChoice = 'auto' | 'nvenc' | 'cpu' | 'browser';

export interface ExportOptions {
  resolution: '4k' | '1080p' | '720p';
  fps: 30 | 60;
  mode: 'composited' | 'transparent-alpha' | 'chroma-key';
  includeOutro: boolean;
  includeAudio: boolean;
  encoder: ExportEncoderChoice;
  disablePreviewDuringRender: boolean;
}

export interface GpuEncoderStatus {
  environment: 'local-computer' | 'cloud-hosted';
  gpuName: string | null;
  driverVersion: string | null;
  platform: string;
  nvencReady: boolean;
  hardwareReady: boolean;
  hasSystemFfmpeg?: boolean;
  ffmpegVersion?: string | null;
  nvencDiagnostic?: string | null;
  activeEncoder: string;
  activeEncoderLabel: string;
  availableEncoders: Array<{
    id: string;
    label: string;
    vendor: string;
    hardware: boolean;
  }>;
}

interface ExportModalProps {
  open: boolean;
  aspectRatio: AspectRatio;
  totalDurationSec: number;
  defaultIncludeOutro: boolean;
  isExporting: boolean;
  progress: number; // 0..1
  statusText: string;
  exportError?: string | null;
  unavailableClips?: Array<{ id: string; name: string; reason: string }>;
  onRelinkClipFile?: (clipId: string, file: File) => void;
  onClearExportError?: () => void;
  disablePreviewDuringRender: boolean;
  onToggleDisablePreviewDuringRender: (disabled: boolean) => void;
  onClose: () => void;
  onStartExport: (opts: ExportOptions) => void;
  onCancelExport: () => void;
  onOpenDesktopInstall?: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  aspectRatio,
  totalDurationSec,
  defaultIncludeOutro,
  isExporting,
  progress,
  statusText,
  exportError,
  unavailableClips = [],
  onRelinkClipFile,
  onClearExportError,
  disablePreviewDuringRender,
  onToggleDisablePreviewDuringRender,
  onClose,
  onStartExport,
  onCancelExport,
  onOpenDesktopInstall,
}) => {
  const [resolution, setResolution] = useState<'4k' | '1080p' | '720p'>('1080p');
  const [fps, setFps] = useState<30 | 60>(30);
  const [mode, setMode] = useState<'composited' | 'transparent-alpha' | 'chroma-key'>('composited');
  const [includeOutro, setIncludeOutro] = useState(defaultIncludeOutro);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [encoder, setEncoder] = useState<ExportEncoderChoice>('auto');
  const [gpuInfo, setGpuInfo] = useState<GpuEncoderStatus | null>(null);
  const [loadingGpu, setLoadingGpu] = useState(false);
  const [installingFfmpeg, setInstallingFfmpeg] = useState(false);
  const [ffmpegInstallMsg, setFfmpegInstallMsg] = useState<string | null>(null);
  const [copiedError, setCopiedError] = useState(false);
  const modalRelinkInputRef = useRef<HTMLInputElement>(null);
  const modalRelinkClipIdRef = useRef<string | null>(null);

  const fetchGpuStatus = async (refresh = false) => {
    setLoadingGpu(true);
    try {
      const resp = await fetch(`/api/gpu-encoders${refresh ? '?refresh=1' : ''}`);
      const ct = resp.headers.get('content-type') || '';
      if (resp.ok && ct.includes('application/json')) {
        const data = (await resp.json()) as GpuEncoderStatus;
        setGpuInfo(data);
      }
    } catch {
      // Backend GPU probe unavailable (e.g., static offline PWA)
    } finally {
      setLoadingGpu(false);
    }
  };

  const handleInstallLocalFfmpeg = async () => {
    setInstallingFfmpeg(true);
    setFfmpegInstallMsg('Installing Gyan.FFmpeg via Windows winget (takes ~30–60s)…');
    try {
      const resp = await fetch('/api/install-local-ffmpeg', { method: 'POST' });
      const ct = resp.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        setFfmpegInstallMsg(
          'Your local VeloStudio Pro server needs a restart to activate the latest update. Close VeloStudio Pro and its minimized command/terminal window, then relaunch from your Desktop shortcut.'
        );
        return;
      }
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        report?: GpuEncoderStatus;
      };
      if (data.report) {
        setGpuInfo(data.report);
      } else {
        await fetchGpuStatus(true);
      }
      setFfmpegInstallMsg(data.message || data.error || 'FFmpeg check complete.');
    } catch {
      setFfmpegInstallMsg('Could not run automatic FFmpeg installer. Run winget install Gyan.FFmpeg in PowerShell.');
    } finally {
      setInstallingFfmpeg(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setFfmpegInstallMsg(null);
    setCopiedError(false);
    void fetchGpuStatus(false);
  }, [open]);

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
  const effectiveEncoder: ExportEncoderChoice =
    mode === 'transparent-alpha' ? 'browser' : encoder;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-lg border border-white/12 bg-[#181B20] shadow-2xl overflow-hidden">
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

        <div className="max-h-[78vh] overflow-y-auto p-5 space-y-4">
          {/* Hardware GPU & Local Environment Status */}
          <div
            className={`rounded-md border px-3.5 py-2.5 text-xs ${
              gpuInfo?.nvencReady
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : gpuInfo?.hardwareReady
                ? 'border-sky-500/40 bg-sky-500/10 text-sky-200'
                : 'border-white/10 bg-[#14171D] text-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                {gpuInfo?.nvencReady ? (
                  <>
                    <Zap className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span>
                      NVIDIA NVENC Hardware Ready
                      {gpuInfo.gpuName ? ` · ${gpuInfo.gpuName}` : ''}
                    </span>
                  </>
                ) : gpuInfo?.hardwareReady ? (
                  <>
                    <Zap className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                    <span>{gpuInfo.activeEncoderLabel} Ready</span>
                  </>
                ) : (
                  <>
                    <Cpu className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>
                      {gpuInfo?.environment === 'local-computer'
                        ? gpuInfo.gpuName
                          ? `Local PC (${gpuInfo.gpuName}) · CPU CFR Active`
                          : 'Local PC · Frame-Accurate CPU CFR (.mp4)'
                        : 'Cloud Preview · Frame-Accurate CFR MP4 (CPU)'}
                    </span>
                  </>
                )}
              </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {gpuInfo?.environment === 'local-computer' &&
                    gpuInfo.platform === 'win32' &&
                    !gpuInfo.hasSystemFfmpeg &&
                    !gpuInfo.nvencReady && (
                      <button
                        type="button"
                        disabled={installingFfmpeg || isExporting}
                        onClick={() => void handleInstallLocalFfmpeg()}
                        className="flex items-center gap-1 rounded border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                      >
                        {installingFfmpeg ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        ) : (
                          <Download className="h-2.5 w-2.5" />
                        )}
                        {installingFfmpeg ? 'Installing…' : 'Install FFmpeg (GPU)'}
                      </button>
                    )}
                  <button
                    type="button"
                    disabled={loadingGpu || installingFfmpeg || isExporting}
                    onClick={() => void fetchGpuStatus(true)}
                    className="flex items-center gap-1 rounded border border-white/10 bg-[#111317] px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-white/25 hover:text-white disabled:opacity-50"
                    title="Re-scan local NVIDIA / GPU video encoders"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${loadingGpu ? 'animate-spin' : ''}`} />
                    Re-scan GPU
                  </button>
                </div>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              {ffmpegInstallMsg ? (
                <span className="text-sky-200">{ffmpegInstallMsg}</span>
              ) : gpuInfo?.nvencReady ? (
                <span className="text-emerald-300/90">
                  Driver {gpuInfo.driverVersion || 'detected'} · Exporting constant-framerate H.264 MP4 directly on your NVIDIA GPU.
                </span>
              ) : gpuInfo?.hardwareReady ? (
                <span className="text-sky-200/95">
                  Hardware GPU active ({gpuInfo.activeEncoderLabel}).
                  {gpuInfo.nvencDiagnostic ? ` (${gpuInfo.nvencDiagnostic})` : ''}
                </span>
              ) : gpuInfo?.environment === 'local-computer' && gpuInfo.gpuName ? (
                <span className="text-amber-300">
                  {gpuInfo.nvencDiagnostic ||
                    'NVIDIA GPU detected, but FFmpeg with NVENC could not initialize. Click "Install FFmpeg (GPU)" above or update your NVIDIA driver, then click Re-scan GPU.'}
                </span>
              ) : gpuInfo?.environment === 'cloud-hosted' ? (
                <>
                  <span>
                    Frame-accurate CFR MP4 prevents choppy frames. To encode with your PC&apos;s local NVIDIA GPU drivers, run VeloStudio Pro locally.
                  </span>
                  {onOpenDesktopInstall && !isExporting && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDesktopInstall();
                      }}
                      className="font-semibold text-[#60A5FA] hover:text-white whitespace-nowrap"
                    >
                      Install on My PC →
                    </button>
                  )}
                </>
              ) : (
                <span>
                  Frame-accurate Constant Frame Rate (CFR) encoding eliminates choppy real-time dropped frames.
                </span>
              )}
            </div>
          </div>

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
                  Smooth CFR .mp4 + HUD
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
                  Chroma #00FF00 CFR .mp4
                </div>
              </button>
            </div>
          </div>

          {/* Encoder Engine Selector */}
          {mode !== 'transparent-alpha' && (
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Video Encoder (Zero-Drop Constant Frame Rate)
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    {
                      id: 'auto' as const,
                      title: 'Auto Best',
                      sub: gpuInfo?.nvencReady
                        ? 'NVIDIA NVENC'
                        : gpuInfo?.hardwareReady
                        ? gpuInfo.activeEncoder === 'h264_qsv'
                          ? 'Intel Quick Sync'
                          : gpuInfo.activeEncoder === 'h264_mf'
                          ? 'Windows GPU'
                          : 'Hardware GPU'
                        : 'CFR H.264 MP4',
                      disabled: false,
                    },
                    {
                      id: 'nvenc' as const,
                      title: gpuInfo?.nvencReady
                        ? 'NVIDIA NVENC'
                        : gpuInfo?.hardwareReady
                        ? 'Hardware GPU'
                        : 'NVIDIA NVENC',
                      sub: gpuInfo?.nvencReady
                        ? 'Hardware GPU'
                        : gpuInfo?.hardwareReady
                        ? gpuInfo.activeEncoder === 'h264_qsv'
                          ? 'Intel QSV GPU'
                          : gpuInfo.activeEncoder === 'h264_mf'
                          ? 'Win MediaFoundation'
                          : 'Hardware GPU'
                        : gpuInfo?.environment === 'local-computer'
                        ? 'See status above'
                        : 'Local PC Only',
                      disabled: !gpuInfo?.hardwareReady,
                    },
                    {
                      id: 'cpu' as const,
                      title: 'CPU CFR MP4',
                      sub: 'x264 Constant FPS',
                      disabled: false,
                    },
                    {
                      id: 'browser' as const,
                      title: 'Browser Fast',
                      sub: 'Direct .webm',
                      disabled: false,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isExporting || item.disabled}
                    onClick={() => setEncoder(item.id)}
                    className={`rounded-md border px-2.5 py-2 text-left transition-colors ${
                      effectiveEncoder === item.id
                        ? 'border-[#2563EB] bg-[#2563EB]/20 text-white'
                        : item.disabled
                        ? 'border-white/[0.06] bg-[#111317]/50 text-slate-500 cursor-not-allowed'
                        : 'border-white/10 bg-[#111317] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">{item.title}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{item.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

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

          {/* Render Performance & Audio Options */}
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-3 py-2.5">
              <div className="pr-3">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
                  <EyeOff className="h-3.5 w-3.5 text-[#60A5FA]" />
                  Turn Off Live Preview During Rendering
                </div>
                <div className="text-[11px] text-slate-400">
                  Pauses the 4K stage viewport while exporting so 100% of GPU &amp; CPU goes into faster, smoother rendering
                </div>
              </div>
              <input
                type="checkbox"
                checked={disablePreviewDuringRender}
                onChange={(e) => onToggleDisablePreviewDuringRender(e.target.checked)}
                className="h-4 w-4 accent-[#2563EB]"
              />
            </label>

            {mode === 'composited' && (
              <>
                <label className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.08] bg-[#14171D] px-3 py-2.5">
                  <div className="pr-3">
                    <div className="text-xs font-medium text-slate-200">
                      Mix A1 Wind-Filtered Audio + A2 Music into Export
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Renders sample-accurate mixed camera audio &amp; music directly into the saved file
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
                  <div className="pr-3">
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
              </>
            )}
          </div>

          {/* Persistent Render Error Box */}
          {exportError && !isExporting && (
            <div className="space-y-2.5 rounded-md border border-rose-500/50 bg-rose-950/40 p-3.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 text-rose-200 min-w-0">
                  <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="font-semibold text-rose-100">Render Failed</div>
                    <p className="mt-0.5 break-words text-[11px] leading-relaxed text-rose-200/90">
                      {exportError}
                    </p>
                  </div>
                </div>
                {onClearExportError && (
                  <button
                    type="button"
                    onClick={onClearExportError}
                    className="text-rose-300/70 hover:text-rose-100 shrink-0"
                    title="Dismiss error"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {unavailableClips.length > 0 && onRelinkClipFile && (
                <div className="space-y-1.5 rounded border border-amber-400/40 bg-amber-500/10 p-2.5">
                  <div className="text-[11px] font-semibold text-amber-200">
                    Relink unavailable clip{unavailableClips.length > 1 ? 's' : ''} right here:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {unavailableClips.map((uc) => (
                      <button
                        key={uc.id}
                        type="button"
                        onClick={() => {
                          modalRelinkClipIdRef.current = uc.id;
                          modalRelinkInputRef.current?.click();
                        }}
                        className="flex items-center gap-1.5 rounded bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
                      >
                        <Link2 className="h-3 w-3" />
                        Relink {uc.name}
                      </button>
                    ))}
                  </div>
                  <input
                    ref={modalRelinkInputRef}
                    type="file"
                    accept="video/*,.mov,.mp4,.m4v,.mkv,.webm"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f && modalRelinkClipIdRef.current) {
                        onRelinkClipFile(modalRelinkClipIdRef.current, f);
                      }
                      modalRelinkClipIdRef.current = null;
                      e.target.value = '';
                    }}
                  />
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(exportError).then(() => {
                      setCopiedError(true);
                      setTimeout(() => setCopiedError(false), 2000);
                    });
                  }}
                  className="flex items-center gap-1 rounded border border-rose-400/35 bg-rose-950/60 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-900/60"
                >
                  {copiedError ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy Error
                    </>
                  )}
                </button>
                {effectiveEncoder !== 'browser' && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartExport({
                        resolution,
                        fps,
                        mode,
                        includeOutro,
                        includeAudio,
                        encoder: 'browser',
                        disablePreviewDuringRender,
                      })
                    }
                    className="flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                  >
                    <Download className="h-3 w-3" />
                    Retry with Browser Fast (.webm)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Export Progress */}
          {isExporting ? (
            <div className="space-y-2.5 rounded-md border border-[#2563EB]/40 bg-[#111317] p-3.5">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="flex items-center gap-2 font-medium text-slate-100 min-w-0 truncate">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#3B82F6]" />
                  <span className="truncate">{statusText}</span>
                </span>
                <span className="font-mono-tabular font-semibold text-[#60A5FA] shrink-0">
                  {Math.round(progress * 100)}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.round(progress * 100))}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <p className="text-[11px] text-slate-400">
                  Keep this window visible until saving completes.
                </p>
                <button
                  type="button"
                  onClick={() => onToggleDisablePreviewDuringRender(!disablePreviewDuringRender)}
                  className="flex shrink-0 items-center gap-1 rounded border border-white/12 bg-[#181B20] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-white/30"
                >
                  {disablePreviewDuringRender ? (
                    <>
                      <Eye className="h-3 w-3 text-[#60A5FA]" />
                      Preview: OFF
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3 w-3 text-slate-400" />
                      Turn Off Preview
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-md border border-white/[0.07] bg-[#14171D] px-3 py-2 text-xs text-slate-300">
              <span>Output Sequence Duration</span>
              <span className="font-mono-tabular font-semibold text-white">
                {finalDur.toFixed(1)}s · {aspectRatio} ·{' '}
                {effectiveEncoder === 'browser' ? 'WebM' : 'CFR H.264 MP4'}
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
                  onStartExport({
                    resolution,
                    fps,
                    mode,
                    includeOutro,
                    includeAudio,
                    encoder: effectiveEncoder,
                    disablePreviewDuringRender,
                  })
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
  const [gpuInfo, setGpuInfo] = useState<GpuEncoderStatus | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch('/api/gpu-encoders')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setGpuInfo(d as GpuEncoderStatus);
      })
      .catch(() => {});
  }, [open]);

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
          {/* Current Runtime Status Banner */}
          <div
            className={`rounded-md border px-3.5 py-2.5 text-xs ${
              gpuInfo?.environment === 'local-computer'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
            }`}
          >
            {gpuInfo?.environment === 'local-computer' ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Running Locally on Your Computer (localhost:3000)
                </div>
                <div className="text-[11px] text-emerald-200/90">
                  {gpuInfo.nvencReady
                    ? `NVIDIA NVENC Hardware Active (${gpuInfo.gpuName || 'NVIDIA GPU'} · Driver ${gpuInfo.driverVersion || 'detected'}). Exports and clip conversions run directly on your GPU.`
                    : gpuInfo.gpuName
                    ? `Detected ${gpuInfo.gpuName}. Install system FFmpeg (winget install Gyan.FFmpeg) or re-run the v4 Installer below to activate NVIDIA NVENC.`
                    : `Active encoder: ${gpuInfo.activeEncoderLabel}.`}
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <Zap className="h-4 w-4 shrink-0" />
                  Currently Running in Cloud Browser — Install Locally for NVIDIA NVENC GPU Rendering
                </div>
                <div className="text-[11px] text-slate-200">
                  Web browsers in the cloud cannot access your local Windows NVIDIA drivers directly. Use <strong>Option 1 below (v4 Local Installer)</strong> to run VeloStudio Pro natively on your Windows PC with full <strong>NVIDIA NVENC hardware encoding</strong> and Desktop shortcuts.
                </div>
              </div>
            )}
          </div>

          {/* Option 1: Permanent 1-Click Local Computer Installer with NVIDIA NVENC (Recommended for GPU) */}
          <div className="rounded-md border border-[#F59E0B]/40 bg-[#14171D] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  1. Full Local PC Installer + NVIDIA NVENC GPU Setup (v4 — Recommended)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Unzip anywhere and double-click <code className="text-slate-200">1-Click-Install-VeloStudioPro.bat</code>. Installs locally into your user AppData folder (zero admin needed), detects your <strong className="text-emerald-300">NVIDIA GPU</strong>, sets up <strong className="text-slate-200">FFmpeg with NVENC hardware encoding</strong> via winget, creates Desktop &amp; Start Menu shortcuts, and opens a GPU-accelerated frameless studio window.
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
                NVIDIA NVENC auto-setup · Desktop shortcut · Windows &amp; macOS/Linux
              </div>
              <button
                onClick={handleDownloadExeKit}
                disabled={downloadingKit}
                className="flex shrink-0 items-center gap-1.5 rounded-md bg-[#F59E0B] px-3.5 py-2 text-xs font-semibold text-black hover:bg-[#FBBF24] transition-colors whitespace-nowrap"
              >
                {downloadingKit ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {kitDone ? 'Downloaded Installer (v4 GPU)' : 'Download 1-Click Installer (v4 GPU)'}
              </button>
            </div>
          </div>

          {/* Option 2: Direct Standalone Browser/PWA App Install */}
          <div className="rounded-md border border-white/10 bg-[#14171D] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  2. Quick Browser Desktop Shortcut (Cloud / PWA Mode)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Installs a frameless Chrome/Edge app icon with offline caching (uses cloud CPU encoding unless running from <code className="text-slate-300">localhost:3000</code>).
                </p>
              </div>
              <MonitorDown className="h-5 w-5 shrink-0 text-[#3B82F6]" />
            </div>

            {isInstalled ? (
              <div className="flex items-center gap-2 rounded bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                VeloStudio Pro is already running in standalone desktop window mode.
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
                Install Desktop Window Now
              </button>
            ) : isIOS ? (
              <div className="rounded border border-white/10 bg-[#111317] p-3 text-xs text-slate-300 space-y-1">
                <div>1. Tap the <strong>Share</strong> icon in Safari.</div>
                <div>2. Scroll down and choose <strong>Add to Home Screen</strong>.</div>
              </div>
            ) : isPrivateDevPreview ? (
              <div className="rounded border border-white/10 bg-[#111317] p-3 text-xs leading-relaxed text-slate-300 space-y-1.5">
                <div className="font-semibold text-slate-100">
                  For local NVIDIA GPU encoding, use Option 1 above (push to GitHub → run v4 Installer).
                </div>
                <div className="text-slate-400">
                  Or publish from AI Studio and open your published link in Chrome/Edge to install as a cloud desktop window.
                </div>
              </div>
            ) : isInIframe ? (
              <div className="space-y-2.5">
                <div className="rounded border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
                  Chrome and Edge block 1-click app installation inside an embedded frame. Open VeloStudio Pro in its own browser tab first.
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
                  Install in 2 clicks in Chrome or Edge:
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
