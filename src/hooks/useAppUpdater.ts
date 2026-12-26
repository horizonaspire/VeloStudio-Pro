import { useCallback, useEffect, useState } from 'react';

export type UpdateSourceMode = 'github' | 'studio';

export interface AppUpdateConfig {
  source: UpdateSourceMode;
  githubRepo: string;
  githubBranch: string;
  studioUrl: string;
  lastSeenGithubSha: string | null;
}

export interface LocalGitStatus {
  hasGit: boolean;
  branch: string | null;
  commitSha: string | null;
  shortSha: string | null;
  commitDate: string | null;
  commitMessage: string | null;
  detectedGithubRepo: string | null;
  dirty: boolean;
}

export type GitHubStatusResult =
  | {
      ok: true;
      repo: string;
      branch: string;
      sha: string;
      shortSha: string;
      message: string;
      date: string | null;
      author: string | null;
      htmlUrl: string;
      releaseTag: string | null;
      releaseUrl: string | null;
    }
  | {
      ok: false;
      error: string;
    };

export interface AppUpdateStatusResponse {
  version: string;
  environment: 'local-computer' | 'cloud-hosted';
  canLocalGitPull: boolean;
  localGit: LocalGitStatus;
  github: GitHubStatusResult | null;
  updateAvailable: boolean;
  checkedAt: string;
}

export interface DesktopBridge {
  isDesktopApp?: boolean;
  platform?: string;
  getConfig?: () => Promise<{ studioUrl?: string; githubRepo?: string; githubBranch?: string }>;
  saveConfig?: (cfg: { studioUrl?: string; githubRepo?: string; githubBranch?: string }) => Promise<boolean>;
  clearCacheAndReload?: (targetUrl?: string) => Promise<boolean>;
}

const STORAGE_KEY = 'velostudio_update_config_v1';

function getDesktopBridge(): DesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { veloDesktop?: DesktopBridge }).veloDesktop;
  return bridge?.isDesktopApp ? bridge : null;
}

function getDefaultStudioUrl(): string {
  if (typeof window === 'undefined') return '';
  const host = window.location.hostname;
  if (host.startsWith('ais-dev-') || host.startsWith('ais-pre-')) {
    return '';
  }
  return window.location.origin;
}

function loadConfig(): AppUpdateConfig {
  const fallback: AppUpdateConfig = {
    source: 'github',
    githubRepo: '',
    githubBranch: 'main',
    studioUrl: getDefaultStudioUrl(),
    lastSeenGithubSha: null,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AppUpdateConfig>;
    return {
      source: parsed.source === 'studio' ? 'studio' : 'github',
      githubRepo: typeof parsed.githubRepo === 'string' ? parsed.githubRepo : '',
      githubBranch: typeof parsed.githubBranch === 'string' && parsed.githubBranch.trim() ? parsed.githubBranch : 'main',
      studioUrl: typeof parsed.studioUrl === 'string' ? parsed.studioUrl : fallback.studioUrl,
      lastSeenGithubSha: typeof parsed.lastSeenGithubSha === 'string' ? parsed.lastSeenGithubSha : null,
    };
  } catch {
    return fallback;
  }
}

export function isValidStudioUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function useAppUpdater() {
  const [config, setConfigState] = useState<AppUpdateConfig>(() => loadConfig());
  const [status, setStatus] = useState<AppUpdateStatusResponse | null>(null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [swUpdateReady, setSwUpdateReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [lastMessage, setLastMessage] = useState<string | null>(null);

  const isElectronDesktop = Boolean(getDesktopBridge());

  const updateConfig = useCallback((patch: Partial<AppUpdateConfig>) => {
    setConfigState((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      const bridge = getDesktopBridge();
      if (bridge?.saveConfig) {
        void bridge.saveConfig({
          studioUrl: next.studioUrl,
          githubRepo: next.githubRepo,
          githubBranch: next.githubBranch,
        });
      }
      return next;
    });
  }, []);

  // Hydrate saved config from Electron desktop wrapper if running inside Setup.exe
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge?.getConfig) return;
    bridge
      .getConfig()
      .then((desktopCfg) => {
        if (!desktopCfg) return;
        setConfigState((prev) => ({
          ...prev,
          studioUrl: prev.studioUrl || desktopCfg.studioUrl || '',
          githubRepo: prev.githubRepo || desktopCfg.githubRepo || '',
          githubBranch: prev.githubBranch || desktopCfg.githubBranch || 'main',
        }));
      })
      .catch(() => {
        // ignore
      });
  }, []);

  // Listen for waiting Service Worker updates
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    let active = true;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!active || !reg) return;
        if (reg.waiting) setSwUpdateReady(true);
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setSwUpdateReady(true);
            }
          });
        });
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, []);

  const checkForUpdates = useCallback(
    async (overrideConfig?: Partial<AppUpdateConfig>) => {
      const effective: AppUpdateConfig = { ...config, ...(overrideConfig ?? {}) };
      setChecking(true);
      setError(null);
      setLastMessage(null);

      try {
        // 1. Check Service Worker for newer Studio/PWA build
        let swFound = false;
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          try {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg) {
              await reg.update();
              if (reg.waiting || reg.installing) {
                swFound = true;
                setSwUpdateReady(true);
              }
            }
          } catch {
            // SW check optional in dev/sandbox
          }
        }

        // 2. Query backend update status + GitHub repo latest commit
        const params = new URLSearchParams();
        if (effective.githubRepo.trim()) {
          params.set('repo', effective.githubRepo.trim());
        }
        if (effective.githubBranch.trim()) {
          params.set('branch', effective.githubBranch.trim());
        }

        const resp = await fetch(`/api/app-update/status?${params.toString()}`, {
          cache: 'no-store',
        });
        if (!resp.ok) {
          throw new Error(`Update server responded with HTTP ${resp.status}.`);
        }
        const data = (await resp.json()) as AppUpdateStatusResponse;
        setStatus(data);

        // Auto-fill detected GitHub repo & branch from local git origin if user hasn't entered one
        const patch: Partial<AppUpdateConfig> = {};
        if (!effective.githubRepo.trim() && data.localGit.detectedGithubRepo) {
          patch.githubRepo = data.localGit.detectedGithubRepo;
        }
        if (data.localGit.branch && effective.githubBranch === 'main' && data.localGit.branch !== 'main') {
          patch.githubBranch = data.localGit.branch;
        }

        // Record baseline SHA if running in browser/PWA mode without local .git
        if (
          !data.localGit.commitSha &&
          data.github &&
          data.github.ok &&
          data.github.sha &&
          !effective.lastSeenGithubSha
        ) {
          patch.lastSeenGithubSha = data.github.sha;
        }
        if (Object.keys(patch).length > 0) {
          updateConfig(patch);
        }

        if (effective.source === 'github') {
          if (data.github && !data.github.ok) {
            setError(data.github.error);
          } else if (data.updateAvailable) {
            setLastMessage(
              `Newer version found on GitHub (${data.github && data.github.ok ? data.github.shortSha : 'update ready'}).`
            );
          } else if (
            !data.localGit.commitSha &&
            data.github &&
            data.github.ok &&
            effective.lastSeenGithubSha &&
            effective.lastSeenGithubSha !== data.github.sha
          ) {
            setLastMessage(
              `New GitHub commit detected (${data.github.shortSha}) since your last sync.`
            );
          } else if (data.github && data.github.ok) {
            setLastMessage(`Up to date with ${data.github.repo} (${data.github.shortSha}).`);
          } else {
            setLastMessage('Enter your GitHub repository (owner/repo) to check for newer commits.');
          }
        } else {
          if (swFound) {
            setLastMessage('A newer Studio build is ready to install right now.');
          } else {
            setLastMessage(`Connected to Studio (v${data.version}). Click Update Now to force a fresh cache sync.`);
          }
        }

        return data;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to check for updates.';
        setError(msg);
        return null;
      } finally {
        setChecking(false);
      }
    },
    [config, updateConfig]
  );

  const applyGitHubLocalUpdate = useCallback(async () => {
    setApplying(true);
    setError(null);
    setSteps([]);
    setLastMessage(null);
    try {
      const resp = await fetch('/api/app-update/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branch: config.githubBranch.trim() || status?.localGit.branch || 'main',
        }),
      });
      const data = (await resp.json()) as {
        ok: boolean;
        updated?: boolean;
        shortSha?: string;
        commitMessage?: string;
        steps?: string[];
        requiresRestart?: boolean;
        error?: string;
      };
      if (Array.isArray(data.steps)) {
        setSteps(data.steps);
      }
      if (!resp.ok || !data.ok) {
        setError(data.error || 'Failed to apply GitHub update.');
        return false;
      }

      if (data.updated) {
        setLastMessage(
          data.requiresRestart
            ? `Updated to ${data.shortSha}! Restart the local server (Start-VeloStudio-Local.bat) or reload to load the new build.`
            : `Updated to ${data.shortSha}! Reloading VeloStudio Pro...`
        );
        if (!data.requiresRestart) {
          setTimeout(() => {
            window.location.reload();
          }, 1200);
        }
      } else {
        setLastMessage('Your local installation is already on the latest GitHub commit.');
      }
      await checkForUpdates();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error applying local GitHub update.');
      return false;
    } finally {
      setApplying(false);
    }
  }, [config.githubBranch, status?.localGit.branch, checkForUpdates]);

  const applyStudioCacheRefresh = useCallback(async () => {
    setApplying(true);
    setError(null);
    setSteps(['Checking for latest VeloStudio Pro build...']);

    try {
      const targetUrl = isValidStudioUrl(config.studioUrl) ? config.studioUrl.trim() : '';

      // Record latest GitHub SHA as synced if present
      if (status?.github && status.github.ok && status.github.sha) {
        updateConfig({ lastSeenGithubSha: status.github.sha });
      }

      // Electron Desktop App native cache clear + reload
      const bridge = getDesktopBridge();
      if (bridge?.clearCacheAndReload) {
        setSteps((prev) => [...prev, 'Clearing Electron desktop cache & reloading latest build...']);
        await bridge.clearCacheAndReload(targetUrl || undefined);
        return true;
      }

      // Browser / Installed Desktop PWA: clear stale caches & activate waiting Service Worker
      if (typeof caches !== 'undefined') {
        const cacheNames = await caches.keys();
        const appCaches = cacheNames.filter(
          (name) => !name.includes('google-fonts') && !name.includes('gstatic')
        );
        await Promise.all(appCaches.map((name) => caches.delete(name)));
        setSteps((prev) => [...prev, `Cleared ${appCaches.length} cached studio bundle(s)`]);
      }

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.update();
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            setSteps((prev) => [...prev, 'Activated latest Service Worker']);
          }
        }
      }

      setLastMessage('Reloading into the latest VeloStudio Pro version...');
      setTimeout(() => {
        if (
          targetUrl &&
          targetUrl !== window.location.origin &&
          window.self === window.top
        ) {
          window.location.href = targetUrl;
        } else {
          window.location.reload();
        }
      }, 650);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh Studio build.');
      setApplying(false);
      return false;
    }
  }, [config.studioUrl, status?.github, updateConfig]);

  const hasPendingUpdate = Boolean(
    swUpdateReady ||
      status?.updateAvailable ||
      (!status?.localGit.commitSha &&
        status?.github &&
        status.github.ok &&
        config.lastSeenGithubSha &&
        status.github.sha !== config.lastSeenGithubSha)
  );

  return {
    config,
    updateConfig,
    status,
    checking,
    applying,
    swUpdateReady,
    hasPendingUpdate,
    isElectronDesktop,
    error,
    steps,
    lastMessage,
    checkForUpdates,
    applyGitHubLocalUpdate,
    applyStudioCacheRefresh,
  };
}
