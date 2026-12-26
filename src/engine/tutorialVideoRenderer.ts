export interface TutorialChapter {
  id: string;
  index: number;
  title: string;
  shortTitle: string;
  startSec: number;
  endSec: number;
  accent: string;
  shortcuts: string[];
  narration: string;
  captionLines: { offsetSec: number; text: string }[];
}

export const TUTORIAL_CHAPTERS: TutorialChapter[] = [
  {
    id: 'wizard',
    index: 1,
    title: 'Quick Start & New Ride Wizard',
    shortTitle: 'New Ride Wizard',
    startSec: 0,
    endSec: 10,
    accent: '#E5731B',
    shortcuts: ['New Ride', '.MP4 + .FIT', 'Quick Mix'],
    narration:
      'Welcome to VeloStudio Pro. Click New Ride to import your cycling videos and FIT or GPX file. All ride stats, climbs, sprints, Intro, MVR, and Outro cards preload automatically.',
    captionLines: [
      { offsetSec: 0, text: 'Click "New Ride" to create a clean project from your cycling videos + .FIT / .GPX file.' },
      { offsetSec: 4.5, text: 'Climbs, sprints, Intro Roll-Call, MVR, and Outro cards preload automatically — toggle any item on or off.' },
    ],
  },
  {
    id: 'timeline',
    index: 2,
    title: 'Premiere Pro Timeline & Editing Tools',
    shortTitle: 'Premiere Timeline',
    startSec: 10,
    endSec: 21,
    accent: '#3892F3',
    shortcuts: ['V Move', 'Q / W Trim', 'C Razor', 'R Speed', 'Right-Click'],
    narration:
      'Edit effortlessly on the Premiere Pro style timeline. Drag any item to reposition it, drag edges to trim duration, press Q or W to trim to the cursor, C for Razor split, or right-click any clip.',
    captionLines: [
      { offsetSec: 0, text: 'Drag any clip, tracker, graphic, audio, or music horizontally to move it with magnetic snapping.' },
      { offsetSec: 5.2, text: 'Drag start/end edges to trim, press Q / W to clip to cursor, C to slice, or Right-Click for actions.' },
    ],
  },
  {
    id: 'stacking',
    index: 3,
    title: 'Multi-Layer Stacking & Rear-Cam PiP',
    shortTitle: 'Multi-Layer Stack',
    startSec: 21,
    endSec: 31,
    accent: '#A855F7',
    shortcuts: ['+ V3 Graphics', '+ V+ Video/PiP', '+ A2 Audio', '+ T1 Extra FIT'],
    narration:
      'Use the plus buttons on every track header to stack multiple image logos, overlay videos, a synced Rear-Cam Picture-in-Picture clip, extra audio commentary, or Ghost and Group Ride FIT files.',
    captionLines: [
      { offsetSec: 0, text: 'Click + on V3 Graphics, V2 Trackers, V1/V+ Videos, or A2 Audio to stack multiple layers on top of each other.' },
      { offsetSec: 5.0, text: 'Add a synced Rear-Cam PiP clip on V+ and Ghost PR or Teammate .FIT files on T1.' },
    ],
  },
  {
    id: 'autotrack',
    index: 4,
    title: '1-Keyframe Auto-Track & Bezier Motion',
    shortTitle: '1-Key Auto-Track',
    startSec: 31,
    endSec: 41,
    accent: '#F59E0B',
    shortcuts: ['K Tool', '1 Keyframe', 'Cubic Bezier'],
    narration:
      'Press K and click once on any rider in the video preview. VeloStudio Pro automatically tracks the rider across the clip using optical frame matching and smooth Cubic Bezier easing.',
    captionLines: [
      { offsetSec: 0, text: 'Press K and click once on a rider — just 1 keyframe automatically tracks them through the clip.' },
      { offsetSec: 5.0, text: 'Adjust Bezier easing (Cubic Bezier, Ease In-Out, Curved Spline) anytime in the right Inspector.' },
    ],
  },
  {
    id: 'sync-d3',
    index: 5,
    title: 'Frame Zoom, GPS Sync & D3 Profile Chart',
    shortTitle: 'Zoom & D3 Chart',
    startSec: 41,
    endSec: 51,
    accent: '#10B981',
    shortcuts: ['Ctrl+Scroll', 'Z Zoom', '1f Frame', 'Shift+Drag T1'],
    narration:
      'Use Control plus Scroll or the Z Zoom tool to zoom down to individual frames. Hold Shift and drag Track T1 to lock GPS sync, or expand the D3 Elevation and Speed chart below to click-seek climbs.',
    captionLines: [
      { offsetSec: 0, text: 'Ctrl+Scroll, Z Zoom Tool, or bottom scrollbar handles zoom from full-ride view down to single frames (1f).' },
      { offsetSec: 5.0, text: 'Shift+Drag Track T1 to align GPS telemetry, or expand the D3 Elevation & Speed chart for click-seeking.' },
    ],
  },
  {
    id: 'hud-cards',
    index: 6,
    title: 'Pro HUD Styles, Intro, MVR & Outro',
    shortTitle: 'HUD & Cards',
    startSec: 51,
    endSec: 59,
    accent: '#38BDF8',
    shortcuts: ['80 HUD Styles', '12 Maps', 'Intro / MVR / Outro'],
    narration:
      'Pick from 80 broadcast cycling HUD templates and 12 live map layers. Drag any gauge on the preview stage and customize your editable Intro, Most Valuable Rider, and Ride Summary Outro cards.',
    captionLines: [
      { offsetSec: 0, text: 'Browse 80 Broadcast HUD Styles & 12 live map layers — drag any telemetry widget directly on the canvas.' },
      { offsetSec: 4.2, text: 'Customize your auto-generated Intro Roll-Call, MVR Trophy Card, and Ride Summary Outro.' },
    ],
  },
  {
    id: 'export',
    index: 7,
    title: 'Export HD/4K Video & One-Click Updates',
    shortTitle: 'Export & Updates',
    startSec: 59,
    endSec: 66,
    accent: '#2563EB',
    shortcuts: ['Export Video', '4K / 1080p', 'Updates'],
    narration:
      'When your edit is ready, click Export Video to render composited 1080p or 4K video with mixed audio, or a transparent HUD overlay. Use the Updates button anytime to pull the latest features.',
    captionLines: [
      { offsetSec: 0, text: 'Export 1080p/4K composited video with mixed audio — or Transparent / Chroma-Key HUD overlays.' },
      { offsetSec: 3.5, text: 'Click Updates in the top bar anytime to sync the latest VeloStudio Pro features.' },
    ],
  },
];

export const TUTORIAL_TOTAL_SEC =
  TUTORIAL_CHAPTERS[TUTORIAL_CHAPTERS.length - 1].endSec;

export function getTutorialChapterAt(timeSec: number): TutorialChapter {
  const clamped = Math.max(0, Math.min(TUTORIAL_TOTAL_SEC - 0.001, timeSec));
  return (
    TUTORIAL_CHAPTERS.find((c) => clamped >= c.startSec && clamped < c.endSec) ??
    TUTORIAL_CHAPTERS[TUTORIAL_CHAPTERS.length - 1]
  );
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawPointerCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  clicking = false,
  accent = '#3892F3'
) {
  ctx.save();
  if (clicking) {
    ctx.beginPath();
    ctx.arc(x, y, 20 * scale, 0, Math.PI * 2);
    ctx.fillStyle = `${accent}38`;
    ctx.fill();
    ctx.lineWidth = 2 * scale;
    ctx.strokeStyle = accent;
    ctx.stroke();
  }
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 22 * scale);
  ctx.lineTo(6.5 * scale, 16.5 * scale);
  ctx.lineTo(11.5 * scale, 25 * scale);
  ctx.lineTo(15 * scale, 23 * scale);
  ctx.lineTo(10 * scale, 14.5 * scale);
  ctx.lineTo(17.5 * scale, 14.5 * scale);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.8 * scale;
  ctx.strokeStyle = '#0B0D12';
  ctx.stroke();
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(' ');
  let line = '';
  let curY = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, curY);
}

/**
 * Renders one crisp 16:9 HD frame of the VeloStudio Pro interactive tutorial video.
 */
export function renderTutorialVideoFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  options?: { showCaptions?: boolean }
) {
  const showCaptions = options?.showCaptions ?? true;
  const u = width / 1280;
  const chapter = getTutorialChapterAt(timeSec);
  const localSec = Math.max(0, timeSec - chapter.startSec);
  const dur = Math.max(0.1, chapter.endSec - chapter.startSec);
  const p = Math.max(0, Math.min(1, localSec / dur));

  // Studio Background Canvas
  ctx.save();
  ctx.fillStyle = '#0D1015';
  ctx.fillRect(0, 0, width, height);

  // Subtle radial studio illumination keyed to active chapter accent
  const glow = ctx.createRadialGradient(
    width * 0.52,
    height * 0.42,
    30 * u,
    width * 0.52,
    height * 0.42,
    width * 0.58
  );
  glow.addColorStop(0, `${chapter.accent}22`);
  glow.addColorStop(1, 'rgba(13,16,21,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Architectural dot grid
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  const step = 36 * u;
  for (let gx = step; gx < width; gx += step) {
    for (let gy = step; gy < height; gy += step) {
      ctx.fillRect(gx, gy, 1.5 * u, 1.5 * u);
    }
  }

  // Top Header Strip (Chapter Title + Shortcuts)
  const padX = 48 * u;
  const topY = 34 * u;

  ctx.fillStyle = chapter.accent;
  ctx.fillRect(padX, topY, 4 * u, 42 * u);

  ctx.font = `700 ${13 * u}px "JetBrains Mono", monospace`;
  ctx.fillStyle = chapter.accent;
  ctx.fillText(
    `CHAPTER 0${chapter.index} / 0${TUTORIAL_CHAPTERS.length}`,
    padX + 16 * u,
    topY + 13 * u
  );

  ctx.font = `700 ${28 * u}px "Barlow Condensed", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(chapter.title, padX + 16 * u, topY + 42 * u);

  // Right-side keycap hint badges
  let keyX = width - padX;
  ctx.font = `600 ${12 * u}px "JetBrains Mono", monospace`;
  for (let i = chapter.shortcuts.length - 1; i >= 0; i--) {
    const label = chapter.shortcuts[i];
    const tw = ctx.measureText(label).width;
    const bw = tw + 22 * u;
    keyX -= bw;
    drawRoundedRect(ctx, keyX, topY + 10 * u, bw, 28 * u, 6 * u);
    ctx.fillStyle = '#181C24';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.2 * u;
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(label, keyX + 11 * u, topY + 28 * u);
    keyX -= 10 * u;
  }

  // Central App Frame Container (16:9 workspace inside video)
  const frameX = padX;
  const frameY = 104 * u;
  const frameW = width - padX * 2;
  const frameH = showCaptions ? 492 * u : 552 * u;

  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 12 * u);
  ctx.fillStyle = '#14171D';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.5 * u;
  ctx.stroke();

  // Miniature Window Chrome Bar
  ctx.save();
  drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 12 * u);
  ctx.clip();

  const barH = 34 * u;
  ctx.fillStyle = '#1A1E26';
  ctx.fillRect(frameX, frameY, frameW, barH);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(frameX, frameY + barH, frameW, 1 * u);

  // Brand + top buttons inside simulated window
  ctx.fillStyle = '#2563EB';
  drawRoundedRect(ctx, frameX + 14 * u, frameY + 9 * u, 16 * u, 16 * u, 4 * u);
  ctx.fill();
  ctx.font = `700 ${13 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('VeloStudio Pro', frameX + 38 * u, frameY + 22 * u);

  const stageX = frameX;
  const stageY = frameY + barH;
  const stageW = frameW;
  const stageH = frameH - barH;

  // Dispatch Chapter-Specific Live Animated Demo
  if (chapter.id === 'wizard') {
    drawChapter1Wizard(ctx, stageX, stageY, stageW, stageH, p, u);
  } else if (chapter.id === 'timeline') {
    drawChapter2Timeline(ctx, stageX, stageY, stageW, stageH, p, u);
  } else if (chapter.id === 'stacking') {
    drawChapter3Stacking(ctx, stageX, stageY, stageW, stageH, p, u);
  } else if (chapter.id === 'autotrack') {
    drawChapter4AutoTrack(ctx, stageX, stageY, stageW, stageH, p, u);
  } else if (chapter.id === 'sync-d3') {
    drawChapter5ZoomAndD3(ctx, stageX, stageY, stageW, stageH, p, u);
  } else if (chapter.id === 'hud-cards') {
    drawChapter6HudCards(ctx, stageX, stageY, stageW, stageH, p, u);
  } else {
    drawChapter7Export(ctx, stageX, stageY, stageW, stageH, p, u);
  }
  ctx.restore();

  // Burned-in Broadcast Subtitle Strip (clean, high contrast, readable with sound muted)
  if (showCaptions) {
    let activeCaption = chapter.captionLines[0]?.text ?? '';
    for (const cl of chapter.captionLines) {
      if (localSec >= cl.offsetSec) activeCaption = cl.text;
    }
    const subY = frameY + frameH + 16 * u;
    const subH = 66 * u;
    drawRoundedRect(ctx, frameX, subY, frameW, subH, 10 * u);
    ctx.fillStyle = 'rgba(17, 20, 26, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1 * u;
    ctx.stroke();

    ctx.font = `500 ${17 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#F1F5F9';
    drawWrappedText(ctx, activeCaption, frameX + 22 * u, subY + 28 * u, frameW - 44 * u, 23 * u);
  }

  // Bottom Global Video Progress Rail with Chapter Markers
  const railH = 5 * u;
  const railY = height - railH;
  ctx.fillStyle = '#1E232D';
  ctx.fillRect(0, railY, width, railH);
  ctx.fillStyle = chapter.accent;
  ctx.fillRect(0, railY, (timeSec / TUTORIAL_TOTAL_SEC) * width, railH);
  ctx.fillStyle = '#0D1015';
  for (const ch of TUTORIAL_CHAPTERS) {
    if (ch.startSec > 0) {
      ctx.fillRect((ch.startSec / TUTORIAL_TOTAL_SEC) * width - 1 * u, railY, 2 * u, railH);
    }
  }

  ctx.restore();
}

// =========================================================================
// CHAPTER 1: NEW RIDE WIZARD & FIT PRELOAD
// =========================================================================
function drawChapter1Wizard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  u: number
) {
  // Left dropzone cards (Videos + FIT)
  const leftX = x + 36 * u;
  const topY = y + 34 * u;
  const colW = (w - 100 * u) * 0.44;
  const dropProgress = easeOutCubic(Math.min(1, p * 2.2));

  // Step 1 Card: Video Clips
  drawRoundedRect(ctx, leftX, topY, colW, 170 * u, 10 * u);
  ctx.fillStyle = '#1B2029';
  ctx.fill();
  ctx.strokeStyle = p > 0.18 ? '#2563EB' : 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.6 * u;
  ctx.stroke();

  ctx.font = `700 ${15 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText('1. Add Cycling Video Clip(s)', leftX + 18 * u, topY + 30 * u);

  const clips = ['GX010412_Climb.MP4 (02:14)', 'GX010413_Sprint.MP4 (01:08)', 'GX010414_Finish.MP4 (00:54)'];
  clips.forEach((name, idx) => {
    const enter = easeOutCubic(Math.max(0, (p - 0.08 - idx * 0.08) * 4));
    if (enter <= 0) return;
    const cy = topY + 48 * u + idx * 36 * u;
    ctx.save();
    ctx.globalAlpha = enter;
    drawRoundedRect(ctx, leftX + 18 * u, cy, colW - 36 * u, 28 * u, 6 * u);
    ctx.fillStyle = '#253957';
    ctx.fill();
    ctx.font = `600 ${12 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#DBEAFE';
    ctx.fillText(name, leftX + 30 * u, cy + 18 * u);
    ctx.restore();
  });

  // Step 2 Card: FIT / GPX Telemetry
  const fitY = topY + 190 * u;
  drawRoundedRect(ctx, leftX, fitY, colW, 178 * u, 10 * u);
  ctx.fillStyle = '#1B2029';
  ctx.fill();
  ctx.strokeStyle = p > 0.35 ? '#E5731B' : 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.6 * u;
  ctx.stroke();

  ctx.font = `700 ${15 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText('2. Load Garmin / Wahoo .FIT File', leftX + 18 * u, fitY + 30 * u);

  const fitAlpha = easeOutCubic(Math.max(0, (p - 0.28) * 3.5));
  if (fitAlpha > 0) {
    ctx.save();
    ctx.globalAlpha = fitAlpha;
    drawRoundedRect(ctx, leftX + 18 * u, fitY + 46 * u, colW - 36 * u, 36 * u, 6 * u);
    ctx.fillStyle = 'rgba(229,115,27,0.18)';
    ctx.fill();
    ctx.strokeStyle = '#E5731B';
    ctx.stroke();
    ctx.font = `700 ${12.5 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#FDBA74';
    ctx.fillText('Sunday_Peloton_50km.FIT · 4,812 pts', leftX + 30 * u, fitY + 69 * u);

    const stats = [
      ['DIST', '52.4 km'],
      ['ELEV', '+894 m'],
      ['AVG PWR', '268 W'],
      ['MAX SPD', '64.2 km/h'],
    ];
    const sw = (colW - 54 * u) / 4;
    stats.forEach(([k, v], i) => {
      const sx = leftX + 18 * u + i * (sw + 6 * u);
      drawRoundedRect(ctx, sx, fitY + 96 * u, sw, 60 * u, 6 * u);
      ctx.fillStyle = '#12151C';
      ctx.fill();
      ctx.font = `600 ${10 * u}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(k, sx + 8 * u, fitY + 116 * u);
      ctx.font = `700 ${14 * u}px "Barlow Condensed", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(v, sx + 8 * u, fitY + 140 * u);
    });
    ctx.restore();
  }

  // Right Side: Preloaded Segments + Auto Intro / MVR / Outro Checklist
  const rightX = leftX + colW + 28 * u;
  const rightW = w - (rightX - x) - 36 * u;
  drawRoundedRect(ctx, rightX, topY, rightW, 368 * u, 10 * u);
  ctx.fillStyle = '#181C24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.stroke();

  ctx.font = `700 ${16 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('3. Preloaded from .FIT — Keep or Remove', rightX + 20 * u, topY + 32 * u);

  const items = [
    ['✓', 'Peloton Roll-Call Intro Slate (Auto-generated, editable)', '#38BDF8'],
    ['✓', 'Climb 1: Col de la Croix · 3.4 km @ 7.2% avg', '#F59E0B'],
    ['✓', 'Sprint Zone: Final Kilometre · 64.2 km/h peak', '#10B981'],
    ['✓', 'Quick Video Mix (Auto-cuts synced to ride highlights)', '#A855F7'],
    ['✓', 'Most Valuable Rider (MVR) Card — Editable stats', '#F59E0B'],
    ['✓', 'Ride Summary Outro Card — Distance, Elev & Route Map', '#10B981'],
  ];

  items.forEach(([check, label, color], idx) => {
    const enter = easeOutCubic(Math.max(0, (p - 0.36 - idx * 0.07) * 4));
    if (enter <= 0) return;
    const iy = topY + 54 * u + idx * 44 * u;
    ctx.save();
    ctx.globalAlpha = enter;
    drawRoundedRect(ctx, rightX + 20 * u, iy, rightW - 40 * u, 36 * u, 6 * u);
    ctx.fillStyle = '#12151B';
    ctx.fill();
    ctx.strokeStyle = `${color}55`;
    ctx.stroke();
    ctx.font = `700 ${13 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = color;
    ctx.fillText(check, rightX + 34 * u, iy + 23 * u);
    ctx.font = `500 ${13 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(label, rightX + 58 * u, iy + 23 * u);
    ctx.restore();
  });

  // Animated CTA Button Click
  const btnX = rightX + rightW - 210 * u;
  const btnY = topY + 318 * u;
  const clicking = p > 0.84 && p < 0.94;
  drawRoundedRect(ctx, btnX, btnY, 190 * u, 36 * u, 7 * u);
  ctx.fillStyle = clicking ? '#EA580C' : '#E5731B';
  ctx.fill();
  ctx.font = `700 ${13 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Build Ride Project →', btnX + 28 * u, btnY + 23 * u);

  // Moving Cursor
  const curX = leftX + 140 * u + (btnX + 95 * u - (leftX + 140 * u)) * easeInOutCubic(Math.min(1, p * 1.15));
  const curY = topY + 90 * u + (btnY + 18 * u - (topY + 90 * u)) * easeInOutCubic(Math.min(1, p * 1.15));
  if (dropProgress > 0.05) {
    drawPointerCursor(ctx, curX, curY, u, clicking, '#E5731B');
  }
}

// =========================================================================
// CHAPTER 2: PREMIERE PRO TIMELINE & EDITING TOOLS
// =========================================================================
function drawChapter2Timeline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  u: number
) {
  const pad = 26 * u;
  const tlX = x + pad;
  const tlY = y + 26 * u;
  const tlW = w - pad * 2;
  const tlH = h - 52 * u;

  // Premiere Pro Timeline Frame
  drawRoundedRect(ctx, tlX, tlY, tlW, tlH, 8 * u);
  ctx.fillStyle = '#18181B';
  ctx.fill();
  ctx.strokeStyle = '#2E2E36';
  ctx.lineWidth = 1.4 * u;
  ctx.stroke();

  // Top Sequence Header Bar
  ctx.fillStyle = '#202026';
  ctx.fillRect(tlX, tlY, tlW, 34 * u);
  ctx.font = `700 ${14 * u}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#3892F3';
  const playSec = 4 + p * 16;
  ctx.fillText(`00:00:${String(Math.floor(playSec)).padStart(2, '0')}:12`, tlX + 20 * u, tlY + 22 * u);

  // Action pills in header
  const actions = [
    ['Q Trim Start', p > 0.52 && p < 0.68, '#10B981'],
    ['Ctrl+K Split', p > 0.32 && p < 0.48, '#F59E0B'],
    ['W Trim End', p > 0.68 && p < 0.82, '#F43F5E'],
    ['Right-Click Menu', p > 0.82, '#3892F3'],
  ] as const;
  let ax = tlX + 210 * u;
  actions.forEach(([label, active, color]) => {
    ctx.font = `600 ${11 * u}px "JetBrains Mono", monospace`;
    const aw = ctx.measureText(label).width + 20 * u;
    drawRoundedRect(ctx, ax, tlY + 6 * u, aw, 22 * u, 4 * u);
    ctx.fillStyle = active ? `${color}33` : '#282830';
    ctx.fill();
    ctx.strokeStyle = active ? color : 'rgba(255,255,255,0.08)';
    ctx.stroke();
    ctx.fillStyle = active ? '#FFFFFF' : '#9CA3AF';
    ctx.fillText(label, ax + 10 * u, tlY + 20 * u);
    ax += aw + 10 * u;
  });

  // Left Vertical Premiere Tools Bar
  const toolsW = 42 * u;
  const hdrW = 118 * u;
  const bodyY = tlY + 34 * u;
  const bodyH = tlH - 34 * u;
  ctx.fillStyle = '#1F1F23';
  ctx.fillRect(tlX, bodyY, toolsW, bodyH);
  ctx.fillStyle = '#232329';
  ctx.fillRect(tlX + toolsW, bodyY, hdrW, bodyH);

  const tools = ['V', 'B', 'R', 'C', 'H', 'T', 'K', 'Z'];
  const activeToolIdx = p < 0.3 ? 0 : p < 0.5 ? 3 : p < 0.78 ? 1 : 0;
  tools.forEach((key, idx) => {
    const ty = bodyY + 14 * u + idx * 38 * u;
    drawRoundedRect(ctx, tlX + 7 * u, ty, 28 * u, 28 * u, 4 * u);
    ctx.fillStyle = idx === activeToolIdx ? '#2680EB' : '#2A2A32';
    ctx.fill();
    ctx.font = `700 ${12 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = idx === activeToolIdx ? '#FFFFFF' : '#A1A1AA';
    ctx.fillText(key, tlX + 17 * u, ty + 18 * u);
  });

  // Track Rows
  const lanesX = tlX + toolsW + hdrW;
  const lanesW = tlW - toolsW - hdrW - 40 * u;
  const rows = [
    { tag: 'V3', label: 'Graphics', h: 46 * u, color: '#7E3757' },
    { tag: 'V2', label: 'Trackers', h: 46 * u, color: '#8E611D' },
    { tag: 'V1', label: 'Video 1', h: 72 * u, color: '#2A4974', divider: true },
    { tag: 'A1', label: 'Audio 1', h: 42 * u, color: '#1A584E' },
    { tag: 'A2', label: 'Music', h: 46 * u, color: '#194E59' },
    { tag: 'T1', label: 'Telemetry', h: 46 * u, color: '#D97706' },
  ];

  let ry = bodyY + 26 * u;
  // Ruler bar
  ctx.fillStyle = '#1B1B20';
  ctx.fillRect(lanesX, bodyY, lanesW, 26 * u);
  ctx.fillStyle = '#22C55E';
  ctx.fillRect(lanesX, bodyY + 23 * u, lanesW * 0.9, 3 * u);

  rows.forEach((row) => {
    // Header label
    drawRoundedRect(ctx, tlX + toolsW + 10 * u, ry + 10 * u, 28 * u, 20 * u, 3 * u);
    ctx.fillStyle = row.tag === 'T1' ? '#D97706' : '#2680EB';
    ctx.fill();
    ctx.font = `700 ${11 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(row.tag, tlX + toolsW + 16 * u, ry + 24 * u);
    ctx.font = `500 ${12 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#D4D4D8';
    ctx.fillText(row.label, tlX + toolsW + 46 * u, ry + 24 * u);

    // Lane bottom border
    ctx.fillStyle = row.divider ? '#444452' : '#292931';
    ctx.fillRect(tlX + toolsW, ry + row.h - (row.divider ? 2 * u : 1 * u), hdrW + lanesW, row.divider ? 2 * u : 1 * u);
    ry += row.h;
  });

  // Animated Graphics clip on V3 moving horizontally (p: 0 -> 0.28)
  const moveSlide = easeInOutCubic(Math.min(1, p / 0.28)) * 110 * u;
  const v3Y = bodyY + 26 * u + 8 * u;
  drawRoundedRect(ctx, lanesX + 80 * u + moveSlide, v3Y, 175 * u, 30 * u, 4 * u);
  ctx.fillStyle = p < 0.3 ? '#A94B75' : '#7E3757';
  ctx.fill();
  ctx.strokeStyle = p < 0.3 ? '#FFFFFF' : '#C4668F';
  ctx.stroke();
  ctx.font = `600 ${11.5 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('T  CLIMB ATTACK', lanesX + 92 * u + moveSlide, v3Y + 19 * u);

  // Tracker on V2
  const v2Y = bodyY + 26 * u + 46 * u + 8 * u;
  drawRoundedRect(ctx, lanesX + 180 * u, v2Y, 240 * u, 30 * u, 4 * u);
  ctx.fillStyle = '#8E611D';
  ctx.fill();
  ctx.fillStyle = '#FEF3C7';
  ctx.fillText('AUTO  RIDER 1 (Bezier)', lanesX + 192 * u, v2Y + 19 * u);

  // V1 Video Clips — split dynamically at p > 0.42 AND trimmed on left at p > 0.56!
  const v1Y = bodyY + 26 * u + 92 * u + 8 * u;
  const trimShift = p > 0.54 ? easeInOutCubic(Math.min(1, (p - 0.54) / 0.16)) * 74 * u : 0;
  const splitDone = p > 0.42;

  if (!splitDone) {
    drawRoundedRect(ctx, lanesX + 20 * u, v1Y, 460 * u, 54 * u, 4 * u);
    ctx.fillStyle = '#335A8C';
    ctx.fill();
    ctx.strokeStyle = '#60A5FA';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('fx  GX010412_Climb.MP4', lanesX + 32 * u, v1Y + 22 * u);
  } else {
    drawRoundedRect(ctx, lanesX + 20 * u + trimShift, v1Y, 210 * u - trimShift, 54 * u, 4 * u);
    ctx.fillStyle = '#2A4974';
    ctx.fill();
    ctx.strokeStyle = p > 0.54 && p < 0.72 ? '#10B981' : '#4E7AB5';
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText('fx  Climb_Part1', lanesX + 30 * u + trimShift, v1Y + 22 * u);

    drawRoundedRect(ctx, lanesX + 234 * u, v1Y, 246 * u, 54 * u, 4 * u);
    ctx.fillStyle = '#3B639C';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('fx  Climb_Part2 (Cut)', lanesX + 246 * u, v1Y + 22 * u);
  }

  // Second V1 clip
  drawRoundedRect(ctx, lanesX + 484 * u, v1Y, 280 * u, 54 * u, 4 * u);
  ctx.fillStyle = '#2A4974';
  ctx.fill();
  ctx.fillStyle = '#DBEAFE';
  ctx.fillText('fx  GX010413_Sprint.MP4', lanesX + 496 * u, v1Y + 22 * u);

  // Audio A1 & Music A2 bars
  const a1Y = bodyY + 26 * u + 164 * u + 7 * u;
  drawRoundedRect(ctx, lanesX + 20 * u, a1Y, 744 * u, 28 * u, 3 * u);
  ctx.fillStyle = '#1A584E';
  ctx.fill();
  ctx.fillStyle = '#A7F3D0';
  ctx.fillText('Camera Audio · Wind: LIGHT', lanesX + 32 * u, a1Y + 18 * u);

  const a2Y = bodyY + 26 * u + 206 * u + 7 * u;
  const musicTrimRight = p > 0.68 ? easeInOutCubic(Math.min(1, (p - 0.68) / 0.14)) * 120 * u : 0;
  drawRoundedRect(ctx, lanesX + 20 * u, a2Y, 744 * u - musicTrimRight, 30 * u, 3 * u);
  ctx.fillStyle = '#194E59';
  ctx.fill();
  ctx.strokeStyle = p > 0.68 && p < 0.84 ? '#F43F5E' : '#2D9DA8';
  ctx.stroke();
  ctx.fillStyle = '#CCFBF1';
  ctx.fillText('Soundtrack_124BPM.mp3 (Trim Start/End)', lanesX + 32 * u, a2Y + 19 * u);

  // Right-side Docked Stereo VU Meter
  const vuX = tlX + tlW - 36 * u;
  ctx.fillStyle = '#19191D';
  ctx.fillRect(vuX, bodyY, 36 * u, bodyH);
  const vuLevel = 0.45 + 0.35 * Math.abs(Math.sin(p * 24));
  const barH = (bodyH - 40 * u) * vuLevel;
  const grad = ctx.createLinearGradient(0, bodyY + bodyH - 20 * u, 0, bodyY + 20 * u);
  grad.addColorStop(0, '#10B981');
  grad.addColorStop(0.7, '#F59E0B');
  grad.addColorStop(1, '#F43F5E');
  ctx.fillStyle = grad;
  ctx.fillRect(vuX + 8 * u, bodyY + bodyH - 20 * u - barH, 8 * u, barH);
  ctx.fillRect(vuX + 20 * u, bodyY + bodyH - 20 * u - barH * 0.92, 8 * u, barH * 0.92);

  // Live Playhead CTI
  const playX = lanesX + (p < 0.5 ? 232 * u : 94 * u + (p - 0.5) * 460 * u);
  ctx.fillStyle = '#3892F3';
  ctx.fillRect(playX, bodyY, 2 * u, bodyH);

  // Razor vertical dashed guide when Razor active
  if (p > 0.3 && p < 0.46) {
    ctx.save();
    ctx.setLineDash([5 * u, 4 * u]);
    ctx.strokeStyle = '#FB7185';
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.moveTo(lanesX + 232 * u, bodyY + 26 * u);
    ctx.lineTo(lanesX + 232 * u, bodyY + bodyH);
    ctx.stroke();
    ctx.restore();
  }

  // Simulated Premiere Pro Right-Click Context Menu at end of chapter
  if (p > 0.82) {
    const mx = lanesX + 340 * u;
    const my = v1Y - 12 * u;
    drawRoundedRect(ctx, mx, my, 210 * u, 162 * u, 6 * u);
    ctx.fillStyle = '#1E2028';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.stroke();
    const opts = [
      'Split at Playhead     Ctrl+K',
      'Trim Start to Cursor       Q',
      'Trim End to Cursor         W',
      'Speed: 0.5x | 1x | 2x',
      'Duplicate Clip',
      'Delete                   Del',
    ];
    opts.forEach((opt, i) => {
      if (i === 0) {
        ctx.fillStyle = '#2680EB';
        ctx.fillRect(mx + 4 * u, my + 8 * u, 202 * u, 24 * u);
      }
      ctx.font = `500 ${11.5 * u}px "JetBrains Mono", monospace`;
      ctx.fillStyle = i === 5 ? '#FDA4AF' : '#F8FAFC';
      ctx.fillText(opt, mx + 12 * u, my + 24 * u + i * 25 * u);
    });
  }

  // Animated Cursor
  const curX =
    p < 0.3
      ? lanesX + 150 * u + moveSlide
      : p < 0.5
      ? lanesX + 232 * u
      : lanesX + 20 * u + trimShift;
  const curY = p < 0.3 ? v3Y + 16 * u : v1Y + 28 * u;
  drawPointerCursor(ctx, curX, curY, u, p > 0.4 && p < 0.45, '#3892F3');
}

// =========================================================================
// CHAPTER 3: MULTI-LAYER STACKING (+ BUTTONS & REAR-CAM PIP)
// =========================================================================
function drawChapter3Stacking(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  u: number
) {
  // Top-left: Live 16:9 Stage showing stacked layers appearing one by one
  const stageX = x + 36 * u;
  const stageY = y + 28 * u;
  const stageW = 640 * u;
  const stageH = 360 * u;

  drawRoundedRect(ctx, stageX, stageY, stageW, stageH, 10 * u);
  const bg = ctx.createLinearGradient(stageX, stageY, stageX, stageY + stageH);
  bg.addColorStop(0, '#1D334F');
  bg.addColorStop(0.55, '#2E4F69');
  bg.addColorStop(1, '#1E242B');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.stroke();

  // Road perspective
  ctx.fillStyle = '#2B3038';
  ctx.beginPath();
  ctx.moveTo(stageX + stageW * 0.42, stageY + stageH * 0.55);
  ctx.lineTo(stageX + stageW * 0.58, stageY + stageH * 0.55);
  ctx.lineTo(stageX + stageW * 0.88, stageY + stageH);
  ctx.lineTo(stageX + stageW * 0.12, stageY + stageH);
  ctx.closePath();
  ctx.fill();

  // Layer 1: Club Logo Graphic (V3 +)
  if (p > 0.14) {
    const a = easeOutCubic(Math.min(1, (p - 0.14) * 4));
    ctx.save();
    ctx.globalAlpha = a;
    drawRoundedRect(ctx, stageX + 20 * u, stageY + 20 * u, 136 * u, 42 * u, 8 * u);
    ctx.fillStyle = 'rgba(147,51,234,0.85)';
    ctx.fill();
    ctx.font = `700 ${13 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('V3 · CLUB LOGO', stageX + 32 * u, stageY + 46 * u);
    ctx.restore();
  }

  // Layer 2: Rear-Cam Picture-in-Picture (V+ Rear Cam)
  if (p > 0.34) {
    const a = easeOutCubic(Math.min(1, (p - 0.34) * 4));
    ctx.save();
    ctx.globalAlpha = a;
    const pipW = 196 * u;
    const pipH = 112 * u;
    const pipX = stageX + stageW - pipW - 20 * u;
    const pipY = stageY + 20 * u;
    drawRoundedRect(ctx, pipX, pipY, pipW, pipH, 10 * u);
    ctx.fillStyle = '#111827';
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5 * u;
    ctx.stroke();
    ctx.font = `700 ${11 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#FCD34D';
    ctx.fillText('REAR CAM PiP · SYNCED', pipX + 14 * u, pipY + 24 * u);
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('Chasing Peloton · -2.4s', pipX + 14 * u, pipY + 94 * u);
    ctx.restore();
  }

  // Layer 3: Group Ride Leaderboard (T1 Extra FITs)
  if (p > 0.56) {
    const a = easeOutCubic(Math.min(1, (p - 0.56) * 4));
    ctx.save();
    ctx.globalAlpha = a;
    const lbX = stageX + 20 * u;
    const lbY = stageY + stageH - 122 * u;
    drawRoundedRect(ctx, lbX, lbY, 240 * u, 102 * u, 8 * u);
    ctx.fillStyle = 'rgba(12,16,24,0.88)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56,189,248,0.6)';
    ctx.stroke();
    ctx.font = `700 ${11 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('GROUP LEADERBOARD (EXTRA .FIT)', lbX + 12 * u, lbY + 22 * u);
    const riders = [
      ['1. ALEX (YOU)', '382 W', '#E5731B'],
      ['2. MARCO.FIT', '365 W', '#38BDF8'],
      ['3. GHOST PR', '+4.2s', '#10B981'],
    ];
    riders.forEach(([r, val, c], idx) => {
      ctx.fillStyle = c;
      ctx.fillRect(lbX + 12 * u, lbY + 34 * u + idx * 21 * u, 4 * u, 13 * u);
      ctx.fillStyle = '#F1F5F9';
      ctx.fillText(r, lbX + 24 * u, lbY + 45 * u + idx * 21 * u);
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(val, lbX + 178 * u, lbY + 45 * u + idx * 21 * u);
    });
    ctx.restore();
  }

  // Right Side: Track Header + Stack Cards
  const rx = stageX + stageW + 28 * u;
  const rw = w - (rx - x) - 36 * u;
  const stacks = [
    { tag: 'V3 +', title: 'Graphics & Text', desc: 'Stack PNG logos, titles & lower-thirds', color: '#A855F7', at: 0.1 },
    { tag: 'V2 +', title: 'Rider Trackers', desc: 'Stack multiple simultaneous rider callouts', color: '#F59E0B', at: 0.24 },
    { tag: 'V+ +', title: 'Overlay Video & Rear PiP', desc: 'Stack secondary angles or synced Rear Cam', color: '#0EA5E9', at: 0.36 },
    { tag: 'A2 +', title: 'Music & Extra Audio', desc: 'Stack voiceover commentary & sound FX', color: '#14B8A6', at: 0.5 },
    { tag: 'T1 +', title: 'Ghost PR & Group .FITs', desc: 'Compare PR ghost or multi-rider leaderboard', color: '#10B981', at: 0.62 },
  ];

  stacks.forEach((st, idx) => {
    const sy = stageY + idx * 74 * u;
    const active = p >= st.at;
    drawRoundedRect(ctx, rx, sy, rw, 64 * u, 8 * u);
    ctx.fillStyle = active ? '#1D222D' : '#151820';
    ctx.fill();
    ctx.strokeStyle = active ? st.color : 'rgba(255,255,255,0.08)';
    ctx.lineWidth = active ? 1.8 * u : 1 * u;
    ctx.stroke();

    drawRoundedRect(ctx, rx + 14 * u, sy + 16 * u, 48 * u, 32 * u, 6 * u);
    ctx.fillStyle = active ? st.color : '#262B36';
    ctx.fill();
    ctx.font = `700 ${12 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(st.tag, rx + 22 * u, sy + 36 * u);

    ctx.font = `700 ${14 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(st.title, rx + 76 * u, sy + 28 * u);
    ctx.font = `400 ${11.5 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(st.desc, rx + 76 * u, sy + 48 * u);
  });
}

// =========================================================================
// CHAPTER 4: 1-KEYFRAME AUTO-TRACK & BEZIER MOTION PATH
// =========================================================================
function drawChapter4AutoTrack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  u: number
) {
  const stageX = x + 36 * u;
  const stageY = y + 26 * u;
  const stageW = w * 0.64;
  const stageH = h - 52 * u;

  // Live Cycling Video Stage
  drawRoundedRect(ctx, stageX, stageY, stageW, stageH, 10 * u);
  const sky = ctx.createLinearGradient(stageX, stageY, stageX, stageY + stageH);
  sky.addColorStop(0, '#13243B');
  sky.addColorStop(0.45, '#253D56');
  sky.addColorStop(1, '#1A1F26');
  ctx.fillStyle = sky;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.stroke();

  // Curved alpine road
  ctx.beginPath();
  ctx.moveTo(stageX + 40 * u, stageY + stageH);
  ctx.bezierCurveTo(
    stageX + stageW * 0.28,
    stageY + stageH * 0.58,
    stageX + stageW * 0.68,
    stageY + stageH * 0.44,
    stageX + stageW - 30 * u,
    stageY + stageH * 0.54
  );
  ctx.lineWidth = 74 * u;
  ctx.strokeStyle = '#2A303A';
  ctx.stroke();
  ctx.lineWidth = 2.5 * u;
  ctx.setLineDash([14 * u, 12 * u]);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.stroke();
  ctx.setLineDash([]);

  // Cyclist Bezier Trajectory (p0 -> p1 -> p2 -> p3)
  const p0 = { x: stageX + stageW * 0.22, y: stageY + stageH * 0.72 };
  const c1 = { x: stageX + stageW * 0.42, y: stageY + stageH * 0.52 };
  const c2 = { x: stageX + stageW * 0.64, y: stageY + stageH * 0.44 };
  const p3 = { x: stageX + stageW * 0.82, y: stageY + stageH * 0.55 };

  const evalCurve = (t: number) => {
    const mt = 1 - t;
    return {
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * p3.y,
    };
  };

  // Show smooth dashed cyan Bezier motion path after single keyframe drop!
  if (p > 0.32) {
    const pathAlpha = easeOutCubic(Math.min(1, (p - 0.32) * 3));
    ctx.save();
    ctx.globalAlpha = pathAlpha;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p3.x, p3.y);
    ctx.setLineDash([8 * u, 6 * u]);
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.5 * u;
    ctx.stroke();
    ctx.setLineDash([]);

    // Bezier waypoints along curve
    [0, 0.25, 0.5, 0.75, 1].forEach((wt) => {
      const pt = evalCurve(wt);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5 * u, 0, Math.PI * 2);
      ctx.fillStyle = wt === 0 ? '#F59E0B' : '#38BDF8';
      ctx.fill();
      ctx.strokeStyle = '#0D1015';
      ctx.lineWidth = 1.5 * u;
      ctx.stroke();
    });
    ctx.restore();
  }

  // Moving Cyclist Silhouette & Auto-Tracking Callout Pill
  const rideT = p < 0.36 ? 0.05 : easeInOutCubic((p - 0.36) / 0.64);
  const rider = evalCurve(rideT);

  // Cyclist marker circle + bike silhouette dot
  ctx.beginPath();
  ctx.arc(rider.x, rider.y, 14 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#F59E0B';
  ctx.fill();
  ctx.lineWidth = 3 * u;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  if (p > 0.22) {
    // Stem + Callout Pill smoothly following rider
    const pillX = rider.x + 28 * u;
    const pillY = rider.y - 76 * u;
    ctx.beginPath();
    ctx.moveTo(rider.x, rider.y - 14 * u);
    ctx.lineTo(pillX, pillY + 26 * u);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.2 * u;
    ctx.stroke();

    drawRoundedRect(ctx, pillX, pillY, 178 * u, 48 * u, 8 * u);
    ctx.fillStyle = 'rgba(15,18,24,0.92)';
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.6 * u;
    ctx.stroke();
    ctx.font = `700 ${13 * u}px "Barlow Condensed", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('MARCO · LEADER', pillX + 12 * u, pillY + 20 * u);
    ctx.font = `600 ${11.5 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#FCD34D';
    ctx.fillText(`${(41.2 + rideT * 5.8).toFixed(1)} km/h · ${Math.round(355 + rideT * 60)} W`, pillX + 12 * u, pillY + 38 * u);
  }

  // Drop 1 keyframe cursor animation (p: 0 -> 0.28)
  if (p < 0.35) {
    const t = easeInOutCubic(Math.min(1, p / 0.22));
    const cx = stageX + 90 * u + (rider.x - (stageX + 90 * u)) * t;
    const cy = stageY + 80 * u + (rider.y - (stageY + 80 * u)) * t;
    drawPointerCursor(ctx, cx, cy, u, p > 0.2 && p < 0.28, '#F59E0B');
  }

  // Right Inspector Panel Card
  const rx = stageX + stageW + 24 * u;
  const rw = w - (rx - x) - 36 * u;
  drawRoundedRect(ctx, rx, stageY, rw, stageH, 10 * u);
  ctx.fillStyle = '#181C24';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();

  ctx.font = `700 ${15 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Rider Tracker Inspector', rx + 18 * u, stageY + 32 * u);

  // Auto-Track Button + Progress
  drawRoundedRect(ctx, rx + 18 * u, stageY + 52 * u, rw - 36 * u, 38 * u, 7 * u);
  ctx.fillStyle = 'rgba(245,158,11,0.22)';
  ctx.fill();
  ctx.strokeStyle = '#F59E0B';
  ctx.stroke();
  ctx.font = `700 ${12.5 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FDE68A';
  ctx.fillText('Auto-Track Rider (1 Keyframe)', rx + 34 * u, stageY + 76 * u);

  // Optical tracking bar
  const trackPct = p < 0.24 ? 0 : Math.min(1, (p - 0.24) / 0.22);
  drawRoundedRect(ctx, rx + 18 * u, stageY + 104 * u, rw - 36 * u, 10 * u, 5 * u);
  ctx.fillStyle = '#11141A';
  ctx.fill();
  drawRoundedRect(ctx, rx + 18 * u, stageY + 104 * u, (rw - 36 * u) * trackPct, 10 * u, 5 * u);
  ctx.fillStyle = '#F59E0B';
  ctx.fill();
  ctx.font = `600 ${11 * u}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(
    trackPct >= 1 ? '✓ Auto-tracked · 12 Bezier waypoints' : `Tracking rider frames... ${Math.round(trackPct * 100)}%`,
    rx + 18 * u,
    stageY + 132 * u
  );

  // Easing selector cards
  ctx.font = `700 ${12 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#E2E8F0';
  ctx.fillText('Path Easing Mode', rx + 18 * u, stageY + 168 * u);
  const modes = ['Cubic Bezier', 'Ease In-Out', 'Curved Spline', 'Linear'];
  modes.forEach((m, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const bw = (rw - 46 * u) / 2;
    const bx = rx + 18 * u + col * (bw + 10 * u);
    const by = stageY + 180 * u + row * 40 * u;
    drawRoundedRect(ctx, bx, by, bw, 32 * u, 6 * u);
    ctx.fillStyle = i === 0 ? 'rgba(56,189,248,0.22)' : '#12151C';
    ctx.fill();
    ctx.strokeStyle = i === 0 ? '#38BDF8' : 'rgba(255,255,255,0.1)';
    ctx.stroke();
    ctx.font = `600 ${11.5 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = i === 0 ? '#7DD3FC' : '#94A3B8';
    ctx.fillText(m, bx + 12 * u, by + 20 * u);
  });

  ctx.font = `500 ${12 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#94A3B8';
  drawWrappedText(
    ctx,
    'No manual keyframes required. Drop 1 pin and VeloStudio Pro follows the rider automatically along a smooth Bezier path.',
    rx + 18 * u,
    stageY + 286 * u,
    rw - 36 * u,
    20 * u
  );
}

// =========================================================================
// CHAPTER 5: FRAME-ACCURATE ZOOM, GPS SYNC & D3 PROFILE CHART
// =========================================================================
function drawChapter5ZoomAndD3(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  u: number
) {
  const pad = 32 * u;
  const bx = x + pad;
  const bw = w - pad * 2;

  // Top Half: Frame-Accurate Zoomed Timeline + T1 Sync Offset
  const topY = y + 24 * u;
  const topH = 166 * u;
  drawRoundedRect(ctx, bx, topY, bw, topH, 8 * u);
  ctx.fillStyle = '#181A20';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.stroke();

  // Frame gridlines zooming in dynamically
  const zoomScale = 1 + easeInOutCubic(Math.min(1, p * 2.2)) * 2.4;
  const gridSpacing = 28 * u * zoomScale;
  ctx.save();
  drawRoundedRect(ctx, bx, topY, bw, topH, 8 * u);
  ctx.clip();
  for (let gx = bx + 20 * u; gx < bx + bw; gx += gridSpacing) {
    ctx.fillStyle = 'rgba(56,146,243,0.12)';
    ctx.fillRect(gx, topY + 28 * u, 1 * u, topH - 28 * u);
  }

  // Ruler + Zoom Badge
  ctx.fillStyle = '#20222A';
  ctx.fillRect(bx, topY, bw, 28 * u);
  ctx.font = `700 ${11.5 * u}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#5AA9FF';
  ctx.fillText(
    `FRAME-ACCURATE ZOOM · ${(15 * (zoomScale / 3.4)).toFixed(1)}px / frame (30fps)`,
    bx + 16 * u,
    topY + 18 * u
  );

  // T1 Telemetry Sync Curve sliding with Shift+Drag
  const syncShift = p > 0.28 ? easeInOutCubic(Math.min(1, (p - 0.28) / 0.26)) * 68 * u : 0;
  ctx.beginPath();
  for (let i = 0; i <= 80; i++) {
    const px = bx + 16 * u + (i / 80) * (bw - 32 * u);
    const wave = Math.sin((i * 0.16) - syncShift * 0.02) * 28 * u + Math.cos(i * 0.08) * 14 * u;
    const py = topY + 102 * u - wave;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = '#3892F3';
  ctx.lineWidth = 2.6 * u;
  ctx.stroke();

  ctx.font = `600 ${12 * u}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#FCD34D';
  ctx.fillText(
    `Track T1 · Shift+Drag Sync Offset: +${(syncShift * 0.025).toFixed(2)}s`,
    bx + 16 * u,
    topY + 150 * u
  );
  ctx.restore();

  // Bottom Half: Collapsible D3 Elevation & Speed Profile Chart
  const d3Y = topY + topH + 18 * u;
  const d3H = h - (d3Y - y) - 24 * u;
  drawRoundedRect(ctx, bx, d3Y, bw, d3H, 8 * u);
  ctx.fillStyle = '#14171D';
  ctx.fill();
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 1.4 * u;
  ctx.stroke();

  // D3 Header
  ctx.fillStyle = '#1A1E26';
  ctx.fillRect(bx + 1, d3Y + 1, bw - 2, 32 * u);
  ctx.font = `700 ${12.5 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText('Elevation & Speed Profile (D3 Interactive Seek Chart)', bx + 16 * u, d3Y + 21 * u);

  const chartX = bx + 44 * u;
  const chartY = d3Y + 46 * u;
  const chartW = bw - 88 * u;
  const chartH = d3H - 68 * u;

  // Climb segment highlight band
  ctx.fillStyle = 'rgba(245,158,11,0.14)';
  ctx.fillRect(chartX + chartW * 0.34, chartY, chartW * 0.28, chartH);
  ctx.font = `700 ${10 * u}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#FCD34D';
  ctx.fillText('CLIMB · 7.4%', chartX + chartW * 0.35, chartY + 14 * u);

  // Emerald Elevation Area
  ctx.beginPath();
  ctx.moveTo(chartX, chartY + chartH);
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    const ex = chartX + t * chartW;
    const ele =
      0.18 +
      0.56 * Math.exp(-Math.pow((t - 0.52) / 0.24, 2)) +
      0.16 * Math.exp(-Math.pow((t - 0.82) / 0.14, 2));
    ctx.lineTo(ex, chartY + chartH * (1 - ele));
  }
  ctx.lineTo(chartX + chartW, chartY + chartH);
  ctx.closePath();
  const eleGrad = ctx.createLinearGradient(0, chartY, 0, chartY + chartH);
  eleGrad.addColorStop(0, 'rgba(16,185,129,0.45)');
  eleGrad.addColorStop(1, 'rgba(16,185,129,0.03)');
  ctx.fillStyle = eleGrad;
  ctx.fill();

  // Cobalt Speed Line
  ctx.beginPath();
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    const sx = chartX + t * chartW;
    const spd = 0.48 - 0.26 * Math.exp(-Math.pow((t - 0.48) / 0.18, 2)) + 0.32 * Math.exp(-Math.pow((t - 0.72) / 0.14, 2));
    if (i === 0) ctx.moveTo(sx, chartY + chartH * (1 - spd));
    else ctx.lineTo(sx, chartY + chartH * (1 - spd));
  }
  ctx.strokeStyle = '#3892F3';
  ctx.lineWidth = 2.4 * u;
  ctx.stroke();

  // Interactive D3 Seek Playhead
  const seekT = 0.15 + easeInOutCubic(Math.max(0, (p - 0.45) / 0.5)) * 0.62;
  const seekX = chartX + seekT * chartW;
  ctx.fillStyle = '#3892F3';
  ctx.fillRect(seekX, chartY, 2 * u, chartH);

  // Floating tooltip on D3 chart
  drawRoundedRect(ctx, seekX + 12 * u, chartY + 18 * u, 162 * u, 52 * u, 6 * u);
  ctx.fillStyle = 'rgba(13,16,22,0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.stroke();
  ctx.font = `600 ${11 * u}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#34D399';
  ctx.fillText(`ELEV  ${Math.round(320 + seekT * 460)} m`, seekX + 22 * u, chartY + 38 * u);
  ctx.fillStyle = '#60A5FA';
  ctx.fillText(`SPD   ${(34.5 + Math.sin(seekT * 6) * 12).toFixed(1)} km/h`, seekX + 22 * u, chartY + 56 * u);

  drawPointerCursor(ctx, seekX, chartY + chartH * 0.55, u, p > 0.55 && p < 0.85, '#10B981');
}

// =========================================================================
// CHAPTER 6: PRO HUD STYLES, INTRO, MVR & OUTRO CARDS
// =========================================================================
function drawChapter6HudCards(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  u: number
) {
  const pad = 34 * u;
  const cardW = (w - pad * 2 - 44 * u) / 3;
  const cardH = h - 76 * u;
  const cy = y + 38 * u;

  const cards = [
    {
      title: '1. Intro Roll-Call',
      badge: 'AUTO FROM .FIT',
      color: '#38BDF8',
      lines: ['SUNDAY PELOTON 50K', '52.4 km · +894 m', '4 Riders · Live Roster'],
    },
    {
      title: '2. 80 Broadcast HUDs',
      badge: 'DRAG ANY WIDGET',
      color: '#E5731B',
      lines: ['44.6 km/h · 312 W', '94 RPM · 164 BPM', '12 Live Map Layers'],
    },
    {
      title: '3. MVR & Ride Outro',
      badge: 'EDITABLE CARDS',
      color: '#10B981',
      lines: ['MVR: MARCO (388 W)', 'Route Map Trace', 'Club Logo & Totals'],
    },
  ];

  const activeIdx = p < 0.34 ? 0 : p < 0.67 ? 1 : 2;

  cards.forEach((c, idx) => {
    const cx = x + pad + idx * (cardW + 22 * u);
    const active = idx === activeIdx;
    const lift = active ? -8 * u : 0;

    drawRoundedRect(ctx, cx, cy + lift, cardW, cardH, 12 * u);
    ctx.fillStyle = active ? '#1D222D' : '#161921';
    ctx.fill();
    ctx.strokeStyle = active ? c.color : 'rgba(255,255,255,0.1)';
    ctx.lineWidth = active ? 2.4 * u : 1.2 * u;
    ctx.stroke();

    // Accent visual header block
    drawRoundedRect(ctx, cx + 16 * u, cy + lift + 18 * u, cardW - 32 * u, 132 * u, 8 * u);
    ctx.fillStyle = `${c.color}20`;
    ctx.fill();
    ctx.strokeStyle = `${c.color}60`;
    ctx.stroke();

    ctx.font = `700 ${11 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = c.color;
    ctx.fillText(c.badge, cx + 28 * u, cy + lift + 42 * u);

    ctx.font = `700 ${24 * u}px "Barlow Condensed", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(c.lines[0], cx + 28 * u, cy + lift + 86 * u);

    ctx.font = `600 ${13 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(c.lines[1], cx + 28 * u, cy + lift + 116 * u);

    ctx.font = `700 ${18 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(c.title, cx + 18 * u, cy + lift + 188 * u);

    ctx.font = `500 ${13 * u}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(c.lines[2], cx + 18 * u, cy + lift + 216 * u);

    // Mini telemetry bar graph visual
    for (let b = 0; b < 14; b++) {
      const bh = (18 + Math.abs(Math.sin(b * 0.65 + p * 6 + idx)) * 52) * u;
      ctx.fillStyle = active ? c.color : 'rgba(255,255,255,0.16)';
      ctx.fillRect(cx + 18 * u + b * ((cardW - 36 * u) / 14), cy + lift + cardH - 24 * u - bh, 12 * u, bh);
    }
  });
}

// =========================================================================
// CHAPTER 7: EXPORT VIDEO & ONE-CLICK UPDATES
// =========================================================================
function drawChapter7Export(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  p: number,
  u: number
) {
  const modalW = 660 * u;
  const modalH = 340 * u;
  const mx = x + (w - modalW) / 2;
  const my = y + (h - modalH) / 2;

  drawRoundedRect(ctx, mx, my, modalW, modalH, 12 * u);
  ctx.fillStyle = '#181C24';
  ctx.fill();
  ctx.strokeStyle = '#2563EB';
  ctx.lineWidth = 1.8 * u;
  ctx.stroke();

  ctx.font = `700 ${20 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Export Broadcast Cycling Video', mx + 28 * u, my + 42 * u);

  const opts = [
    ['Resolution', '4K UHD (3840×2160) · 60fps'],
    ['Output Mode', 'Composited Video + Mixed Audio (or Transparent Alpha)'],
    ['Includes', 'Intro Slate · HUD Telemetry · Auto-Trackers · MVR · Outro'],
  ];
  opts.forEach(([k, v], i) => {
    const oy = my + 74 * u + i * 44 * u;
    drawRoundedRect(ctx, mx + 28 * u, oy, modalW - 56 * u, 34 * u, 6 * u);
    ctx.fillStyle = '#12151C';
    ctx.fill();
    ctx.font = `600 ${11.5 * u}px "JetBrains Mono", monospace`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(k, mx + 42 * u, oy + 22 * u);
    ctx.fillStyle = '#F1F5F9';
    ctx.fillText(v, mx + 170 * u, oy + 22 * u);
  });

  // Animated Export Progress Bar
  const pct = easeOutCubic(Math.min(1, p * 1.25));
  const barY = my + 224 * u;
  drawRoundedRect(ctx, mx + 28 * u, barY, modalW - 56 * u, 16 * u, 8 * u);
  ctx.fillStyle = '#0E1117';
  ctx.fill();
  drawRoundedRect(ctx, mx + 28 * u, barY, (modalW - 56 * u) * pct, 16 * u, 8 * u);
  ctx.fillStyle = pct >= 0.99 ? '#10B981' : '#2563EB';
  ctx.fill();

  ctx.font = `700 ${14 * u}px "JetBrains Mono", monospace`;
  ctx.fillStyle = pct >= 0.99 ? '#34D399' : '#60A5FA';
  ctx.fillText(
    pct >= 0.99
      ? '✓ Export Complete — Ready to Upload to YouTube / Strava'
      : `Rendering Video + Mixed Audio... ${Math.round(pct * 100)}%`,
    mx + 28 * u,
    barY + 42 * u
  );

  // Bottom Updates Tip
  ctx.font = `500 ${12.5 * u}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(
    'Tip: Click "Updates" in the top bar anytime to sync new features straight from GitHub.',
    mx + 28 * u,
    my + modalH - 26 * u
  );
}
