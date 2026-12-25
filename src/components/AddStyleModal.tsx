import React, { useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Palette,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { exportStyleJsonFile, parseCustomStyleJson } from '../engine/storage';
import type { CustomHudStyleDefinition, MapShape } from '../types/studio';

interface AddStyleModalProps {
  open: boolean;
  existingCustomCount: number;
  onClose: () => void;
  onImportStyles: (styles: CustomHudStyleDefinition[]) => void;
}

const SAMPLE_STYLE_JSON = `{
  "name": "Dolomites Sunrise Editorial",
  "description": "Warm amber display numerals over translucent frosted pills with a round satellite map.",
  "baseLayout": "social-story",
  "surfaceTheme": "gradient-warm",
  "accentColor": "#F97316",
  "secondaryColor": "#FACC15",
  "fontFamily": "Barlow Condensed",
  "mapShape": "round",
  "mapOpacity": 0.88,
  "letterbox": false,
  "showSparklines": false,
  "showZoneBar": true
}`;

export const AddStyleModal: React.FC<AddStyleModalProps> = ({
  open,
  existingCustomCount,
  onClose,
  onImportStyles,
}) => {
  const [mode, setMode] = useState<'import' | 'designer'>('import');
  const [jsonInput, setJsonInput] = useState(SAMPLE_STYLE_JSON);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedSchema, setCopiedSchema] = useState(false);

  // Visual Designer fields
  const [name, setName] = useState('Custom Peloton Story');
  const [description, setDescription] = useState(
    'Custom designed road cycling HUD layout imported into your library.'
  );
  const [baseLayout, setBaseLayout] =
    useState<CustomHudStyleDefinition['baseLayout']>('social-story');
  const [surfaceTheme, setSurfaceTheme] =
    useState<CustomHudStyleDefinition['surfaceTheme']>('frosted-dark');
  const [accentColor, setAccentColor] = useState('#F97316');
  const [secondaryColor, setSecondaryColor] = useState('#38BDF8');
  const [fontFamily, setFontFamily] =
    useState<CustomHudStyleDefinition['fontFamily']>('Barlow Condensed');
  const [mapShape, setMapShape] = useState<MapShape>('round');
  const [mapOpacity, setMapOpacity] = useState(0.88);
  const [letterbox, setLetterbox] = useState(false);
  const [showZoneBar, setShowZoneBar] = useState(true);

  const fileRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const handleImportFromText = () => {
    setErrorMsg(null);
    try {
      const parsed = parseCustomStyleJson(jsonInput, existingCustomCount);
      onImportStyles(parsed);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid style JSON format.');
    }
  };

  const handleImportFile = async (file: File) => {
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = parseCustomStyleJson(text, existingCustomCount);
      onImportStyles(parsed);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not import .velostyle.json file.');
    }
  };

  const buildDesignerStyle = (): CustomHudStyleDefinition => ({
    id: `custom-${Date.now()}`,
    numericId: 100 + existingCustomCount + 1,
    name: name.trim() || `Custom Style #${existingCustomCount + 1}`,
    author: 'You',
    description: description.trim() || 'Custom road cycling HUD style.',
    baseLayout,
    surfaceTheme,
    accentColor,
    secondaryColor,
    fontFamily,
    mapShape,
    mapOpacity,
    letterbox,
    showSparklines: baseLayout === 'karoo-sparklines',
    showZoneBar,
    createdAt: new Date().toISOString(),
  });

  const handleCreateFromDesigner = () => {
    onImportStyles([buildDesignerStyle()]);
    onClose();
  };

  const handleCopySchema = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_STYLE_JSON);
      setCopiedSchema(true);
      setTimeout(() => setCopiedSchema(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-lg border border-white/12 bg-[#181B20] shadow-2xl">
        <input
          ref={fileRef}
          type="file"
          accept=".json,.velostyle.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleImportFile(f);
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Palette className="h-4 w-4 text-[#F59E0B]" />
            Add More Styles to Library
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 border-b border-white/[0.08] bg-[#14171D] px-5 py-2">
          <button
            onClick={() => setMode('import')}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'import'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Import Style File / JSON
          </button>
          <button
            onClick={() => setMode('designer')}
            className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'designer'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            Visual Style Builder
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {mode === 'import' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs leading-relaxed text-slate-400">
                  Import a <code className="text-slate-200">.velostyle.json</code> file or paste a style JSON object (or array of styles) to add it directly to your HUD Style Library.
                </p>
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex shrink-0 items-center gap-1.5 rounded border border-white/15 bg-[#20242B] px-3 py-1.5 text-xs font-medium text-white hover:border-[#2563EB] whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 text-[#3B82F6]" />
                  Upload .json
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-slate-300">
                    Style JSON Definition
                  </span>
                  <button
                    onClick={handleCopySchema}
                    className="flex items-center gap-1 text-[11px] text-[#60A5FA] hover:text-white"
                  >
                    {copiedSchema ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" /> Copied Template
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy Template Schema
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  value={jsonInput}
                  onChange={(e) => setJsonInput(e.target.value)}
                  rows={11}
                  spellCheck={false}
                  className="w-full rounded-md border border-white/10 bg-[#0F1217] p-3 font-mono-tabular text-xs leading-relaxed text-slate-200 focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-400">Style Name</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-400">Base Layout Engine</span>
                  <select
                    value={baseLayout}
                    onChange={(e) =>
                      setBaseLayout(
                        e.target.value as CustomHudStyleDefinition['baseLayout']
                      )
                    }
                    className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="social-story">Social Story Editorial</option>
                    <option value="broadcast-bar">WorldTour Broadcast Bar</option>
                    <option value="editorial-floating">Borderless Editorial Float</option>
                    <option value="circular-dial">Circular Speed Ring</option>
                    <option value="karoo-sparklines">5-Card Live Sparklines</option>
                    <option value="kinetic-sprint">Kinetic Sprint Hook</option>
                    <option value="climb-rail">Vertical Climb Pulse Rail</option>
                    <option value="glass-pills">Floating Frosted Glass Pills</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-400">Short Description</span>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white focus:border-[#2563EB] focus:outline-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-400">Surface Look</span>
                  <select
                    value={surfaceTheme}
                    onChange={(e) =>
                      setSurfaceTheme(
                        e.target.value as CustomHudStyleDefinition['surfaceTheme']
                      )
                    }
                    className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="frosted-dark">Frosted Dark Glass</option>
                    <option value="dark-matte">Matte Broadcast Charcoal</option>
                    <option value="frosted-light">Swiss Frosted White (Dark Ink)</option>
                    <option value="transparent">Borderless Transparent</option>
                    <option value="gradient-warm">Warm Sunset Gradient</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-medium text-slate-400">Display Typography</span>
                  <select
                    value={fontFamily}
                    onChange={(e) =>
                      setFontFamily(
                        e.target.value as CustomHudStyleDefinition['fontFamily']
                      )
                    }
                    className="w-full rounded border border-white/10 bg-[#111317] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="Barlow Condensed">Barlow Condensed (Athletic)</option>
                    <option value="Playfair Display">Playfair Display (Luxury Serif)</option>
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans (Swiss Clean)</option>
                    <option value="JetBrains Mono">JetBrains Mono (Film Journal)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Primary Accent</span>
                  <div className="flex items-center gap-2 rounded border border-white/10 bg-[#111317] px-2 py-1">
                    <input
                      type="color"
                      value={accentColor}
                      onChange={(e) => setAccentColor(e.target.value)}
                      className="h-5 w-6 cursor-pointer bg-transparent"
                    />
                    <span className="font-mono-tabular text-[11px] text-slate-300">
                      {accentColor}
                    </span>
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-slate-400">Secondary Accent</span>
                  <div className="flex items-center gap-2 rounded border border-white/10 bg-[#111317] px-2 py-1">
                    <input
                      type="color"
                      value={secondaryColor}
                      onChange={(e) => setSecondaryColor(e.target.value)}
                      className="h-5 w-6 cursor-pointer bg-transparent"
                    />
                    <span className="font-mono-tabular text-[11px] text-slate-300">
                      {secondaryColor}
                    </span>
                  </div>
                </label>
                <div className="space-y-1">
                  <span className="text-[11px] text-slate-400">Default Map</span>
                  <div className="flex rounded border border-white/10 bg-[#111317] p-0.5">
                    {(['round', 'square'] as const).map((sh) => (
                      <button
                        key={sh}
                        onClick={() => setMapShape(sh)}
                        className={`flex-1 rounded py-1 text-[11px] capitalize ${
                          mapShape === sh
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-400'
                        }`}
                      >
                        {sh}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.08] bg-[#14171D] px-3 py-2 text-xs">
                  <span className="text-slate-200">2.39:1 Cinema Letterbox</span>
                  <input
                    type="checkbox"
                    checked={letterbox}
                    onChange={(e) => setLetterbox(e.target.checked)}
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded border border-white/[0.08] bg-[#14171D] px-3 py-2 text-xs">
                  <span className="text-slate-200">Power Zone Indicator</span>
                  <input
                    type="checkbox"
                    checked={showZoneBar}
                    onChange={(e) => setShowZoneBar(e.target.checked)}
                    className="h-4 w-4 accent-[#2563EB]"
                  />
                </label>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">Default Map Opacity</span>
                  <span className="font-mono-tabular text-slate-200">
                    {Math.round(mapOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={mapOpacity}
                  onChange={(e) => setMapOpacity(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/[0.08] px-5 py-3">
          {mode === 'designer' ? (
            <button
              onClick={() => exportStyleJsonFile(buildDesignerStyle())}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" />
              Export .velostyle.json
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">
              Saved permanently to your local Style Library
            </span>
          )}
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-md border border-white/10 px-4 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              onClick={mode === 'import' ? handleImportFromText : handleCreateFromDesigner}
              className="flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to Style Library
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
