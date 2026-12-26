import React, { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Globe,
  Laptop,
  Loader2,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react';
import {
  isValidStudioUrl,
  type AppUpdateConfig,
  type AppUpdateStatusResponse,
} from '../hooks/useAppUpdater';

interface AppUpdateModalProps {
  open: boolean;
  isInstalled: boolean;
  isElectronDesktop: boolean;
  config: AppUpdateConfig;
  status: AppUpdateStatusResponse | null;
  checking: boolean;
  applying: boolean;
  swUpdateReady: boolean;
  hasPendingUpdate: boolean;
  error: string | null;
  steps: string[];
  lastMessage: string | null;
  onClose: () => void;
  onUpdateConfig: (patch: Partial<AppUpdateConfig>) => void;
  onCheckForUpdates: (override?: Partial<AppUpdateConfig>) => Promise<AppUpdateStatusResponse | null>;
  onApplyGitHubLocalUpdate: () => Promise<boolean>;
  onApplyStudioCacheRefresh: () => Promise<boolean>;
  onOpenInstallModal: () => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  open,
  isInstalled,
  isElectronDesktop,
  config,
  status,
  checking,
  applying,
  swUpdateReady,
  hasPendingUpdate,
  error,
  steps,
  lastMessage,
  onClose,
  onUpdateConfig,
  onCheckForUpdates,
  onApplyGitHubLocalUpdate,
  onApplyStudioCacheRefresh,
  onOpenInstallModal,
}) => {
  useEffect(() => {
    if (open && !status && !checking) {
      void onCheckForUpdates();
    }
  }, [open, status, checking, onCheckForUpdates]);

  if (!open) return null;

  const runtimeLabel = isElectronDesktop
    ? 'Windows Desktop App (.exe)'
    : status?.environment === 'local-computer'
    ? 'Local Computer Server (localhost)'
    : isInstalled
    ? 'Installed Desktop App (PWA)'
    : 'Web Studio';

  const githubOk = status?.github && status.github.ok ? status.github : null;
  const studioUrlValid = !config.studioUrl.trim() || isValidStudioUrl(config.studioUrl);

  const formatDate = (iso: string | null | undefined) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-lg border border-white/12 bg-[#181B20] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <RefreshCw
              className={`h-4 w-4 text-[#3B82F6] ${checking || applying ? 'animate-spin' : ''}`}
            />
            <span className="text-sm font-semibold text-white">
              VeloStudio Pro Updater
            </span>
            <span className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              v{status?.version ?? '1.0.0'}
            </span>
            {hasPendingUpdate && (
              <span className="rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                Update Available
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            disabled={applying}
            className="text-slate-400 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[78vh] overflow-y-auto p-5 space-y-4">
          {/* Current Installation Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.08] bg-[#111317] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-slate-200">
              <Laptop className="h-3.5 w-3.5 text-[#60A5FA]" />
              <span className="font-medium">{runtimeLabel}</span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
              {status?.localGit.shortSha ? (
                <span className="flex items-center gap-1 text-slate-300">
                  <GitCommitHorizontal className="h-3.5 w-3.5 text-[#3B82F6]" />
                  {status.localGit.shortSha}
                  {status.localGit.branch ? ` (${status.localGit.branch})` : ''}
                </span>
              ) : (
                <span>Build v{status?.version ?? '1.0.0'}</span>
              )}
            </div>
          </div>

          {/* Update Source Selector */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Update Source
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={applying}
                onClick={() => onUpdateConfig({ source: 'github' })}
                className={`flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors ${
                  config.source === 'github'
                    ? 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                    : 'border-white/10 bg-[#14171D] text-slate-300 hover:border-white/25'
                }`}
              >
                <GitBranch className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
                <div>
                  <div className="text-xs font-semibold">GitHub Repository</div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    Check &amp; pull latest commits directly from GitHub
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={applying}
                onClick={() => onUpdateConfig({ source: 'studio' })}
                className={`flex items-start gap-2.5 rounded-md border p-3 text-left transition-colors ${
                  config.source === 'studio'
                    ? 'border-[#2563EB] bg-[#2563EB]/15 text-white'
                    : 'border-white/10 bg-[#14171D] text-slate-300 hover:border-white/25'
                }`}
              >
                <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-[#60A5FA]" />
                <div>
                  <div className="text-xs font-semibold">AI Studio Live Build</div>
                  <div className="mt-0.5 text-[10px] text-slate-400">
                    Sync &amp; reload latest published version from Studio
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Source Configuration */}
          {config.source === 'github' ? (
            <div className="space-y-3 rounded-md border border-white/[0.08] bg-[#14171D] p-3.5">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[11px] font-medium text-slate-300">
                    GitHub Repository (owner/repo or URL)
                  </label>
                  <input
                    type="text"
                    value={config.githubRepo}
                    onChange={(e) => onUpdateConfig({ githubRepo: e.target.value })}
                    placeholder="your-username/velostudio-pro"
                    className="w-full rounded border border-white/15 bg-[#111317] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-300">Branch</label>
                  <input
                    type="text"
                    value={config.githubBranch}
                    onChange={(e) => onUpdateConfig({ githubBranch: e.target.value })}
                    placeholder="main"
                    className="w-full rounded border border-white/15 bg-[#111317] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              {githubOk && (
                <div className="rounded border border-white/[0.08] bg-[#111317] p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-white">
                      <GitCommitHorizontal className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Latest on {githubOk.repo}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#93C5FD]">
                        {githubOk.shortSha}
                      </span>
                      {githubOk.releaseTag && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                          {githubOk.releaseTag}
                        </span>
                      )}
                    </div>
                    <a
                      href={githubOk.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-[11px] text-[#60A5FA] hover:underline"
                    >
                      View
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <div className="text-slate-300 truncate">{githubOk.message}</div>
                  {githubOk.date && (
                    <div className="text-[10px] text-slate-500">
                      Updated {formatDate(githubOk.date)}
                      {githubOk.author ? ` by ${githubOk.author}` : ''}
                    </div>
                  )}
                </div>
              )}

              {status && !status.canLocalGitPull && (
                <div className="flex items-start gap-2 rounded border border-amber-500/25 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-100">
                  <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <div className="space-y-1">
                    <div>
                      Direct 1-click <code className="text-white">git pull</code> activates automatically when VeloStudio Pro is installed locally on your computer via the Local GitHub Installer Kit.
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenInstallModal();
                      }}
                      className="font-semibold text-[#93C5FD] hover:underline"
                    >
                      Open Desktop &amp; Local GitHub Installer →
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 rounded-md border border-white/[0.08] bg-[#14171D] p-3.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-300">
                  Published AI Studio App URL
                </label>
                <div className="relative">
                  <Globe className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="url"
                    value={config.studioUrl}
                    onChange={(e) => onUpdateConfig({ studioUrl: e.target.value })}
                    placeholder="https://your-published-velostudio-url.run.app"
                    className={`w-full rounded border bg-[#111317] pl-8 pr-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none ${
                      studioUrlValid
                        ? 'border-white/15 focus:border-[#2563EB]'
                        : 'border-rose-500/60 focus:border-rose-400'
                    }`}
                  />
                </div>
                {!studioUrlValid && (
                  <p className="text-[10px] text-rose-400">
                    Enter a valid https:// published URL (or http://localhost:3000).
                  </p>
                )}
              </div>

              <div className="rounded border border-white/[0.08] bg-[#111317] p-2.5 text-[11px] leading-relaxed text-slate-300">
                Every time you publish a new version from AI Studio, click{' '}
                <strong className="text-white">Sync &amp; Update from Studio</strong> below. Your installed desktop app clears old cached files and loads the newest build immediately.
                {swUpdateReady && (
                  <div className="mt-1.5 flex items-center gap-1.5 font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    A new published Studio bundle is downloaded and waiting to activate.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Live feedback / error / steps */}
          {error && (
            <div className="flex items-start gap-2 rounded-md border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {lastMessage && !error && (
            <div className="flex items-start gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>{lastMessage}</span>
            </div>
          )}

          {steps.length > 0 && (
            <div className="rounded-md border border-white/[0.08] bg-[#111317] p-3 space-y-1 font-mono text-[11px] text-slate-300">
              {steps.map((s, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-emerald-400">✓</span>
                  <span>{s}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#14171D] px-5 py-3">
          <button
            type="button"
            disabled={checking || applying}
            onClick={() => void onCheckForUpdates()}
            className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#20242B] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-white/30 hover:text-white disabled:opacity-50 transition-colors"
          >
            {checking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Check for Updates
          </button>

          <div className="flex items-center gap-2">
            {config.source === 'github' && status?.canLocalGitPull ? (
              <button
                type="button"
                disabled={applying || checking}
                onClick={() => void onApplyGitHubLocalUpdate()}
                className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors"
              >
                {applying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Pull &amp; Update from GitHub
              </button>
            ) : (
              <button
                type="button"
                disabled={applying || checking || !studioUrlValid}
                onClick={() => void onApplyStudioCacheRefresh()}
                className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 transition-colors"
              >
                {applying ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                {config.source === 'studio'
                  ? 'Sync & Update from Studio'
                  : 'Refresh & Sync Latest Build'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
