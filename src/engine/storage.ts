import type { CustomHudStyleDefinition, HudConfig, StudioProject } from '../types/studio';

const PROJECTS_KEY = 'velostudio_pro_projects_v1';
const AUTOSAVE_KEY = 'velostudio_pro_autosave_v1';
const PRESETS_KEY = 'velostudio_pro_custom_presets_v1';
const CUSTOM_STYLES_KEY = 'velostudio_pro_custom_styles_v1';

export interface SavedCustomPreset {
  id: string;
  name: string;
  createdAt: string;
  hud: HudConfig;
}

function stripTransientUrls(project: StudioProject): StudioProject {
  return {
    ...project,
    updatedAt: new Date().toISOString(),
    clips: project.clips.map((c) => ({
      ...c,
      videoUrl: c.sourceType === 'file' ? undefined : c.videoUrl,
    })),
    audio: {
      ...project.audio,
      musicUrl: null,
    },
  };
}

export function saveAutosaveProject(project: StudioProject): string {
  const stamp = new Date().toISOString();
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(stripTransientUrls({ ...project, updatedAt: stamp })));
  } catch {
    // Ignore quota errors gracefully
  }
  return stamp;
}

export function loadAutosaveProject(): StudioProject | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudioProject;
    if (!parsed || !Array.isArray(parsed.clips) || !parsed.hud) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function listSavedProjects(): StudioProject[] {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveProjectToLibrary(project: StudioProject): StudioProject[] {
  const clean = stripTransientUrls(project);
  const existing = listSavedProjects().filter((p) => p.id !== clean.id);
  const updated = [clean, ...existing].slice(0, 15);
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function deleteSavedProject(id: string): StudioProject[] {
  const updated = listSavedProjects().filter((p) => p.id !== id);
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function listCustomPresets(): SavedCustomPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveCustomPreset(name: string, hud: HudConfig): SavedCustomPreset[] {
  const preset: SavedCustomPreset = {
    id: `preset-${Date.now()}`,
    name: name.trim() || 'Custom Road HUD',
    createdAt: new Date().toISOString(),
    hud: JSON.parse(JSON.stringify(hud)),
  };
  const updated = [preset, ...listCustomPresets()].slice(0, 20);
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function deleteCustomPreset(id: string): SavedCustomPreset[] {
  const updated = listCustomPresets().filter((p) => p.id !== id);
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function listCustomStyles(): CustomHudStyleDefinition[] {
  try {
    const raw = localStorage.getItem(CUSTOM_STYLES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveCustomStylesList(styles: CustomHudStyleDefinition[]): CustomHudStyleDefinition[] {
  try {
    localStorage.setItem(CUSTOM_STYLES_KEY, JSON.stringify(styles));
  } catch {
    // ignore
  }
  return styles;
}

export function parseCustomStyleJson(rawText: string, existingCount: number): CustomHudStyleDefinition[] {
  const parsed = JSON.parse(rawText);
  const items = Array.isArray(parsed) ? parsed : [parsed];
  const validLayouts = new Set([
    'broadcast-bar',
    'editorial-floating',
    'circular-dial',
    'karoo-sparklines',
    'kinetic-sprint',
    'climb-rail',
    'glass-pills',
    'social-story',
  ]);
  const validThemes = new Set([
    'dark-matte',
    'frosted-dark',
    'frosted-light',
    'transparent',
    'gradient-warm',
  ]);
  const validFonts = new Set([
    'Barlow Condensed',
    'Plus Jakarta Sans',
    'Playfair Display',
    'JetBrains Mono',
  ]);

  const result: CustomHudStyleDefinition[] = [];
  items.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const obj = raw as Record<string, unknown>;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : `Imported Style ${existingCount + idx + 1}`;
    const baseLayout =
      typeof obj.baseLayout === 'string' && validLayouts.has(obj.baseLayout)
        ? (obj.baseLayout as CustomHudStyleDefinition['baseLayout'])
        : 'social-story';
    const surfaceTheme =
      typeof obj.surfaceTheme === 'string' && validThemes.has(obj.surfaceTheme)
        ? (obj.surfaceTheme as CustomHudStyleDefinition['surfaceTheme'])
        : 'frosted-dark';
    const fontFamily =
      typeof obj.fontFamily === 'string' && validFonts.has(obj.fontFamily)
        ? (obj.fontFamily as CustomHudStyleDefinition['fontFamily'])
        : 'Barlow Condensed';
    result.push({
      id: `custom-${Date.now()}-${idx}`,
      numericId: 100 + existingCount + idx + 1,
      name,
      author: typeof obj.author === 'string' ? obj.author : 'Custom Library',
      description:
        typeof obj.description === 'string' && obj.description.trim()
          ? obj.description.trim()
          : 'Imported custom road cycling HUD template.',
      baseLayout,
      surfaceTheme,
      accentColor: typeof obj.accentColor === 'string' ? obj.accentColor : '#F97316',
      secondaryColor: typeof obj.secondaryColor === 'string' ? obj.secondaryColor : '#F59E0B',
      fontFamily,
      mapShape: obj.mapShape === 'square' ? 'square' : 'round',
      mapOpacity:
        typeof obj.mapOpacity === 'number' && obj.mapOpacity >= 0 && obj.mapOpacity <= 1
          ? obj.mapOpacity
          : 0.85,
      letterbox: Boolean(obj.letterbox),
      showSparklines: Boolean(obj.showSparklines),
      showZoneBar: obj.showZoneBar !== false,
      createdAt: new Date().toISOString(),
    });
  });

  if (result.length === 0) {
    throw new Error('No valid style definition found in JSON.');
  }
  return result;
}

export function exportStyleJsonFile(style: CustomHudStyleDefinition) {
  const blob = new Blob([JSON.stringify(style, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${style.name.replace(/[^a-z0-9-_]+/gi, '_')}.velostyle.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportProjectFile(project: StudioProject) {
  const clean = stripTransientUrls(project);
  const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${project.name.replace(/[^a-z0-9-_]+/gi, '_')}.velostudio.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
