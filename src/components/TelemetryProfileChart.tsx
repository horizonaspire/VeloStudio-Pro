import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { ChevronDown, ChevronUp, Mountain } from 'lucide-react';
import {
  computeTimelinePlacements,
  mapTimelineToRideTime,
} from '../engine/telemetryParser';
import type { RideTelemetry, StudioProject } from '../types/studio';

interface TelemetryProfileChartProps {
  project: StudioProject;
  ride: RideTelemetry;
  playheadSec: number;
  onSeek: (sec: number) => void;
}

type GradeBandId = 'descent' | 'flat' | 'climb' | 'hard' | 'steep';

interface GradeBandSpec {
  id: GradeBandId;
  label: string;
  color: string;
  speedColor: string;
  fillTopOpacity: number;
  fillBottomOpacity: number;
}

const GRADE_BANDS: Record<GradeBandId, GradeBandSpec> = {
  descent: {
    id: 'descent',
    label: 'Descent',
    color: '#38BDF8',
    speedColor: '#7DD3FC',
    fillTopOpacity: 0.34,
    fillBottomOpacity: 0.04,
  },
  flat: {
    id: 'flat',
    label: 'Flat',
    color: '#10B981',
    speedColor: '#6EE7B7',
    fillTopOpacity: 0.34,
    fillBottomOpacity: 0.04,
  },
  climb: {
    id: 'climb',
    label: '3–6%',
    color: '#EAB308',
    speedColor: '#FDE047',
    fillTopOpacity: 0.4,
    fillBottomOpacity: 0.05,
  },
  hard: {
    id: 'hard',
    label: '6–10%',
    color: '#F97316',
    speedColor: '#FDBA74',
    fillTopOpacity: 0.44,
    fillBottomOpacity: 0.06,
  },
  steep: {
    id: 'steep',
    label: '10%+',
    color: '#EF4444',
    speedColor: '#FCA5A5',
    fillTopOpacity: 0.48,
    fillBottomOpacity: 0.07,
  },
};

function getGradeBand(gradePct: number): GradeBandSpec {
  if (gradePct >= 10) return GRADE_BANDS.steep;
  if (gradePct >= 6) return GRADE_BANDS.hard;
  if (gradePct >= 3) return GRADE_BANDS.climb;
  if (gradePct <= -1.5) return GRADE_BANDS.descent;
  return GRADE_BANDS.flat;
}

interface ChartPoint {
  tlSec: number;
  rideSec: number;
  speedVal: number;
  eleVal: number;
  gradePct: number;
  smoothGradePct: number;
  band: GradeBandId;
  powerW: number;
  distKm: number;
}

interface ColoredSegment {
  key: string;
  band: GradeBandId;
  color: string;
  speedColor: string;
  eleAreaPath: string;
  eleLinePath: string;
  spdLinePath: string;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const TelemetryProfileChart: React.FC<TelemetryProfileChartProps> = ({
  project,
  ride,
  playheadSec,
  onSeek,
}) => {
  const [expanded, setExpanded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(960);
  const [hoverPoint, setHoverPoint] = useState<{
    pt: ChartPoint;
    xPx: number;
    yElePx: number;
    ySpdPx: number;
  } | null>(null);
  const draggingRef = useRef(false);

  const isImperial = project.hud.units === 'imperial';
  const speedUnit = isImperial ? 'mph' : 'km/h';
  const eleUnit = isImperial ? 'ft' : 'm';

  const { totalDurationSec } = useMemo(
    () => computeTimelinePlacements(project.clips),
    [project.clips]
  );

  const introDur = project.introSlate?.enabled
    ? Math.max(2, project.introSlate.durationSec || 7)
    : 0;
  const ridePlayheadSec = Math.max(
    0,
    Math.min(totalDurationSec, playheadSec - introDur)
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 120) setChartWidth(w);
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [expanded]);

  // Build timeline-aligned telemetry samples for D3 with smoothed grade band classification
  const points = useMemo<ChartPoint[]>(() => {
    const samples = ride.samples;
    if (!samples.length || totalDurationSec <= 0) return [];

    const count = Math.min(360, Math.max(80, Math.round(chartWidth / 3)));
    const rideDur = Math.max(1, ride.summary.durationSec);
    const raw: Omit<ChartPoint, 'smoothGradePct' | 'band'>[] = [];

    for (let i = 0; i <= count; i++) {
      const tlSec = (i / count) * totalDurationSec;
      const rSec = mapTimelineToRideTime(
        tlSec,
        project.clips,
        project.syncOffsetMs,
        rideDur,
        project.driftPins
      );
      const exactIdx = (rSec / rideDur) * (samples.length - 1);
      const i0 = Math.min(samples.length - 1, Math.max(0, Math.floor(exactIdx)));
      const i1 = Math.min(samples.length - 1, i0 + 1);
      const f = exactIdx - i0;
      const s0 = samples[i0];
      const s1 = samples[i1];

      const speedKph = s0.speedKph + (s1.speedKph - s0.speedKph) * f;
      const eleM = s0.elevationM + (s1.elevationM - s0.elevationM) * f;
      const gradePct = s0.gradePct + (s1.gradePct - s0.gradePct) * f;
      const powerW = s0.powerW + (s1.powerW - s0.powerW) * f;
      const distKm = s0.distanceKm + (s1.distanceKm - s0.distanceKm) * f;

      raw.push({
        tlSec,
        rideSec: rSec,
        speedVal: isImperial ? speedKph * 0.621371 : speedKph,
        eleVal: isImperial ? eleM * 3.28084 : eleM,
        gradePct,
        powerW,
        distKm: isImperial ? distKm * 0.621371 : distKm,
      });
    }

    // Light 3-sample smoothing for crisp segment bands without GPS jitter flicker
    return raw.map((p, idx) => {
      const prev = raw[Math.max(0, idx - 1)].gradePct;
      const next = raw[Math.min(raw.length - 1, idx + 1)].gradePct;
      const smoothGradePct = prev * 0.25 + p.gradePct * 0.5 + next * 0.25;
      return {
        ...p,
        smoothGradePct,
        band: getGradeBand(smoothGradePct).id,
      };
    });
  }, [
    ride,
    totalDurationSec,
    chartWidth,
    project.clips,
    project.syncOffsetMs,
    project.driftPins,
    isImperial,
  ]);

  const margin = { top: 10, right: 44, bottom: 20, left: 46 };
  const chartHeight = 128;
  const innerW = Math.max(160, chartWidth - margin.left - margin.right);
  const innerH = chartHeight - margin.top - margin.bottom;

  const d3Data = useMemo(() => {
    const xScale = d3
      .scaleLinear()
      .domain([0, Math.max(1, totalDurationSec)])
      .range([0, innerW]);

    const eleExtent = d3.extent(points, (d) => d.eleVal);
    const eleMin = eleExtent[0] ?? 0;
    const eleMax = eleExtent[1] ?? 100;
    const elePad = Math.max(isImperial ? 25 : 8, (eleMax - eleMin) * 0.14);

    const yEleScale = d3
      .scaleLinear()
      .domain([eleMin - elePad * 0.4, eleMax + elePad])
      .range([innerH, 0]);

    const spdMax = Math.max(
      isImperial ? 25 : 40,
      d3.max(points, (d) => d.speedVal) ?? 40
    );
    const ySpdScale = d3
      .scaleLinear()
      .domain([0, spdMax * 1.12])
      .range([innerH, 0]);

    const eleAreaGen = d3
      .area<ChartPoint>()
      .x((d) => xScale(d.tlSec))
      .y0(innerH)
      .y1((d) => yEleScale(d.eleVal))
      .curve(d3.curveMonotoneX);

    const eleLineGen = d3
      .line<ChartPoint>()
      .x((d) => xScale(d.tlSec))
      .y((d) => yEleScale(d.eleVal))
      .curve(d3.curveMonotoneX);

    const spdLineGen = d3
      .line<ChartPoint>()
      .x((d) => xScale(d.tlSec))
      .y((d) => ySpdScale(d.speedVal))
      .curve(d3.curveMonotoneX);

    // Group contiguous grade-band runs (overlapping each boundary point so segments join seamlessly)
    const segments: ColoredSegment[] = [];
    if (points.length >= 2) {
      let runStart = 0;
      for (let i = 1; i < points.length; i++) {
        const isLast = i === points.length - 1;
        const bandChanged = points[i].band !== points[runStart].band;
        if (bandChanged || isLast) {
          const endIdx = bandChanged ? i : i;
          const slice = points.slice(runStart, endIdx + 1);
          if (slice.length >= 2) {
            const spec = GRADE_BANDS[points[runStart].band];
            segments.push({
              key: `seg-${runStart}-${endIdx}-${spec.id}`,
              band: spec.id,
              color: spec.color,
              speedColor: spec.speedColor,
              eleAreaPath: eleAreaGen(slice) ?? '',
              eleLinePath: eleLineGen(slice) ?? '',
              spdLinePath: spdLineGen(slice) ?? '',
            });
          }
          runStart = i;
        }
      }
    }

    const bisect = d3.bisector<ChartPoint, number>((d) => d.tlSec).center;

    return {
      xScale,
      yEleScale,
      ySpdScale,
      segments,
      fullSpdLinePath: spdLineGen(points) ?? '',
      xTicks: xScale.ticks(Math.max(4, Math.min(10, Math.floor(innerW / 110)))),
      eleTicks: yEleScale.ticks(3),
      spdTicks: ySpdScale.ticks(3),
      bisect,
    };
  }, [points, totalDurationSec, innerW, innerH, isImperial]);

  const currentPt = useMemo(() => {
    if (points.length === 0) return null;
    const idx = d3Data.bisect(points, ridePlayheadSec);
    return points[Math.max(0, Math.min(points.length - 1, idx))] ?? null;
  }, [points, d3Data, ridePlayheadSec]);

  const pointFromClientX = (clientX: number, svgEl: SVGSVGElement) => {
    const rect = svgEl.getBoundingClientRect();
    const localX = Math.max(
      0,
      Math.min(innerW, clientX - rect.left - margin.left)
    );
    const tlSec = Math.max(
      0,
      Math.min(totalDurationSec, d3Data.xScale.invert(localX))
    );
    const idx = d3Data.bisect(points, tlSec);
    const pt = points[Math.max(0, Math.min(points.length - 1, idx))];
    return { tlSec, pt };
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    draggingRef.current = true;
    const { tlSec, pt } = pointFromClientX(e.clientX, svg);
    onSeek(introDur + tlSec);
    if (pt) {
      setHoverPoint({
        pt,
        xPx: d3Data.xScale(pt.tlSec),
        yElePx: d3Data.yEleScale(pt.eleVal),
        ySpdPx: d3Data.ySpdScale(pt.speedVal),
      });
    }

    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const next = pointFromClientX(ev.clientX, svg);
      onSeek(introDur + next.tlSec);
      if (next.pt) {
        setHoverPoint({
          pt: next.pt,
          xPx: d3Data.xScale(next.pt.tlSec),
          yElePx: d3Data.yEleScale(next.pt.eleVal),
          ySpdPx: d3Data.ySpdScale(next.pt.speedVal),
        });
      }
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (points.length === 0) return;
    const { pt } = pointFromClientX(e.clientX, e.currentTarget);
    if (!pt) return;
    setHoverPoint({
      pt,
      xPx: d3Data.xScale(pt.tlSec),
      yElePx: d3Data.yEleScale(pt.eleVal),
      ySpdPx: d3Data.ySpdScale(pt.speedVal),
    });
  };

  const activeReadout = hoverPoint?.pt ?? currentPt;
  const activeBand = activeReadout
    ? getGradeBand(activeReadout.gradePct)
    : GRADE_BANDS.flat;
  const playheadX = d3Data.xScale(ridePlayheadSec);
  const currentBand = currentPt
    ? getGradeBand(currentPt.gradePct)
    : GRADE_BANDS.flat;
  const hoverBand = hoverPoint
    ? getGradeBand(hoverPoint.pt.gradePct)
    : GRADE_BANDS.flat;

  return (
    <div
      ref={containerRef}
      className="shrink-0 border-t border-[#2D2D32] bg-[#16161A] select-none"
    >
      {/* COLLAPSIBLE HEADER BAR */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex h-[26px] w-full items-center justify-between px-3 text-[10.5px] hover:bg-white/[0.03] transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex items-center gap-1.5 font-semibold text-slate-200">
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-[#5AA9FF]" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
            )}
            <Mountain
              className="h-3 w-3"
              style={{ color: activeBand.color }}
            />
            Elevation &amp; Speed Profile
          </span>
          {activeReadout && (
            <div className="hidden sm:flex items-center gap-3 font-mono-tabular text-[10px] text-slate-400">
              <span>
                <span
                  className="font-semibold"
                  style={{ color: activeBand.color }}
                >
                  {Math.round(activeReadout.eleVal)}
                  {eleUnit}
                </span>{' '}
                <span
                  className="font-semibold"
                  style={{ color: activeBand.color }}
                >
                  ({activeReadout.gradePct >= 0 ? '+' : ''}
                  {activeReadout.gradePct.toFixed(1)}%)
                </span>
              </span>
              <span
                className="font-semibold"
                style={{ color: activeBand.speedColor }}
              >
                {activeReadout.speedVal.toFixed(1)} {speedUnit}
              </span>
              {activeReadout.powerW > 0 && (
                <span className="text-amber-300">
                  {Math.round(activeReadout.powerW)}W
                </span>
              )}
              <span className="text-slate-500">
                {activeReadout.distKm.toFixed(1)} {isImperial ? 'mi' : 'km'}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2.5 text-[10px] text-slate-500 shrink-0">
          {/* Dynamic Climb Grade Color Legend */}
          <div className="hidden lg:flex items-center gap-2 font-mono-tabular text-[9.5px]">
            {(
              [
                GRADE_BANDS.descent,
                GRADE_BANDS.flat,
                GRADE_BANDS.climb,
                GRADE_BANDS.hard,
                GRADE_BANDS.steep,
              ] as const
            ).map((band) => (
              <span
                key={band.id}
                className="inline-flex items-center gap-1 text-slate-400"
              >
                <span
                  className="h-2 w-2 rounded-[2px]"
                  style={{ backgroundColor: band.color }}
                />
                {band.label}
              </span>
            ))}
          </div>
          <span className="hidden md:inline-flex items-center gap-1 text-slate-400">
            <span className="h-[2px] w-2.5 border-t border-dashed border-white/80" />
            Speed ({speedUnit})
          </span>
          <span className="text-[#8E8E98]">
            {expanded ? 'Click chart to seek · Collapse' : 'Expand D3 Profile'}
          </span>
        </div>
      </button>

      {/* EXPANDED INTERACTIVE D3 CHART */}
      {expanded && (
        <div className="relative h-[128px] w-full border-t border-[#26262C] bg-[#121317]">
          <svg
            width={chartWidth}
            height={chartHeight}
            onMouseDown={handleSvgMouseDown}
            onMouseMove={handleSvgMouseMove}
            onMouseLeave={() => {
              if (!draggingRef.current) setHoverPoint(null);
            }}
            className="block cursor-crosshair"
          >
            <defs>
              {(Object.values(GRADE_BANDS) as GradeBandSpec[]).map((spec) => (
                <linearGradient
                  key={spec.id}
                  id={`veloD3GradeFill-${spec.id}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor={spec.color}
                    stopOpacity={spec.fillTopOpacity}
                  />
                  <stop
                    offset="100%"
                    stopColor={spec.color}
                    stopOpacity={spec.fillBottomOpacity}
                  />
                </linearGradient>
              ))}
            </defs>

            <g transform={`translate(${margin.left},${margin.top})`}>
              {/* Horizontal Gridlines & Left Elevation Axis */}
              {d3Data.eleTicks.map((val) => {
                const y = d3Data.yEleScale(val);
                return (
                  <g key={`ele-${val}`} transform={`translate(0,${y})`}>
                    <line
                      x1={0}
                      x2={innerW}
                      stroke="rgba(255,255,255,0.06)"
                      strokeDasharray="2 3"
                    />
                    <text
                      x={-6}
                      y={3}
                      textAnchor="end"
                      fill="#94A3B8"
                      fontSize="9"
                      className="font-mono-tabular"
                    >
                      {Math.round(val)}
                    </text>
                  </g>
                );
              })}

              {/* Right Speed Axis Ticks */}
              {d3Data.spdTicks.map((val) => {
                const y = d3Data.ySpdScale(val);
                return (
                  <text
                    key={`spd-${val}`}
                    x={innerW + 6}
                    y={y + 3}
                    textAnchor="start"
                    fill="#93C5FD"
                    fontSize="9"
                    className="font-mono-tabular"
                  >
                    {Math.round(val)}
                  </text>
                );
              })}

              {/* Climb / Sprint Segment Bands */}
              {(project.segments ?? []).map((seg) => {
                const x0 = d3Data.xScale(Math.max(0, seg.startTimeSec));
                const x1 = d3Data.xScale(
                  Math.min(totalDurationSec, seg.endTimeSec)
                );
                if (x1 <= x0 + 2) return null;
                return (
                  <rect
                    key={seg.id}
                    x={x0}
                    y={0}
                    width={x1 - x0}
                    height={innerH}
                    fill={
                      seg.kind === 'climb'
                        ? 'rgba(245, 158, 11, 0.08)'
                        : 'rgba(244, 63, 94, 0.08)'
                    }
                  />
                );
              })}

              {/* Grade-Colored D3 Elevation Area Slices */}
              {d3Data.segments.map((seg) =>
                seg.eleAreaPath ? (
                  <path
                    key={`area-${seg.key}`}
                    d={seg.eleAreaPath}
                    fill={`url(#veloD3GradeFill-${seg.band})`}
                  />
                ) : null
              )}

              {/* Grade-Colored D3 Elevation Ridge Line */}
              {d3Data.segments.map((seg) =>
                seg.eleLinePath ? (
                  <path
                    key={`ele-${seg.key}`}
                    d={seg.eleLinePath}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null
              )}

              {/* Dark Halo Casing Under Speed Line for Clear Separation */}
              {d3Data.fullSpdLinePath && (
                <path
                  d={d3Data.fullSpdLinePath}
                  fill="none"
                  stroke="#121317"
                  strokeWidth="3.6"
                  strokeOpacity="0.8"
                  strokeLinecap="round"
                />
              )}

              {/* Grade-Colored D3 Speed Profile Segments (crisp dashed accent over casing) */}
              {d3Data.segments.map((seg) =>
                seg.spdLinePath ? (
                  <path
                    key={`spd-${seg.key}`}
                    d={seg.spdLinePath}
                    fill="none"
                    stroke={seg.speedColor}
                    strokeWidth="1.65"
                    strokeDasharray="4 2.5"
                    strokeLinecap="round"
                  />
                ) : null
              )}

              {/* X Axis Time Ticks */}
              <line
                x1={0}
                x2={innerW}
                y1={innerH}
                y2={innerH}
                stroke="#2B2B33"
              />
              {d3Data.xTicks.map((tSec) => {
                const x = d3Data.xScale(tSec);
                return (
                  <g key={`x-${tSec}`} transform={`translate(${x},${innerH})`}>
                    <line y1={0} y2={4} stroke="#444450" />
                    <text
                      y={14}
                      textAnchor="middle"
                      fill="#7D7D8A"
                      fontSize="9"
                      className="font-mono-tabular"
                    >
                      {formatClock(tSec)}
                    </text>
                  </g>
                );
              })}

              {/* Hover Crosshair */}
              {hoverPoint && (
                <g pointerEvents="none">
                  <line
                    x1={hoverPoint.xPx}
                    x2={hoverPoint.xPx}
                    y1={0}
                    y2={innerH}
                    stroke="rgba(255,255,255,0.35)"
                    strokeDasharray="3 2"
                  />
                  <circle
                    cx={hoverPoint.xPx}
                    cy={hoverPoint.yElePx}
                    r={3.5}
                    fill={hoverBand.color}
                    stroke="#0F1115"
                    strokeWidth="1.2"
                  />
                  <circle
                    cx={hoverPoint.xPx}
                    cy={hoverPoint.ySpdPx}
                    r={3}
                    fill={hoverBand.speedColor}
                    stroke="#0F1115"
                    strokeWidth="1.2"
                  />
                </g>
              )}

              {/* Active Playhead Line */}
              <g pointerEvents="none">
                <line
                  x1={playheadX}
                  x2={playheadX}
                  y1={0}
                  y2={innerH}
                  stroke={currentBand.color}
                  strokeWidth="1.5"
                />
                {currentPt && (
                  <>
                    <circle
                      cx={playheadX}
                      cy={d3Data.yEleScale(currentPt.eleVal)}
                      r={3.8}
                      fill={currentBand.color}
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                    <circle
                      cx={playheadX}
                      cy={d3Data.ySpdScale(currentPt.speedVal)}
                      r={3.3}
                      fill={currentBand.speedColor}
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />
                  </>
                )}
              </g>
            </g>
          </svg>

          {/* FLOATING HOVER TOOLTIP */}
          {hoverPoint && (
            <div
              style={{
                left: `${Math.min(
                  Math.max(margin.left + 8, margin.left + hoverPoint.xPx + 10),
                  Math.max(margin.left + 8, chartWidth - 235)
                )}px`,
              }}
              className="pointer-events-none absolute top-2 z-20 flex items-center gap-2.5 rounded border border-white/15 bg-[#111318]/95 px-2.5 py-1 font-mono-tabular text-[10px] shadow-lg"
            >
              <span className="text-slate-300">
                {formatClock(hoverPoint.pt.tlSec)}
              </span>
              <span
                className="font-semibold"
                style={{ color: hoverBand.speedColor }}
              >
                {hoverPoint.pt.speedVal.toFixed(1)} {speedUnit}
              </span>
              <span
                className="font-semibold"
                style={{ color: hoverBand.color }}
              >
                {Math.round(hoverPoint.pt.eleVal)}
                {eleUnit}
              </span>
              <span
                className="rounded px-1 py-0.5 font-bold"
                style={{
                  color: hoverBand.color,
                  backgroundColor: `${hoverBand.color}22`,
                }}
              >
                {hoverPoint.pt.gradePct >= 0 ? '+' : ''}
                {hoverPoint.pt.gradePct.toFixed(1)}%
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
