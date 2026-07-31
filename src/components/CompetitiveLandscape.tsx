import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme, LoadingState } from "@trustgraph/trustkit";
import { useCompetitiveLandscapeData } from "../hooks/useCompetitiveLandscapeData";
import type { CompetitorProfile, OrgType } from "../hooks/useCompetitiveLandscapeData";

const PAD = { top: 70, right: 260, bottom: 60, left: 80 };
const MIN_R = 8;
const MAX_R = 40;

function formatUSD(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(0)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  if (abs >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${n.toFixed(0)}`;
}

function formatPower(mw: number): string {
  if (mw >= 1000) return `${(mw / 1000).toFixed(1)}GW`;
  return `${Math.round(mw)}MW`;
}

const TYPE_COLORS: Record<OrgType, string> = {
  hyperscaler: "#3B82F6",
  hardware: "#F97316",
  startup: "#10B981",
  neocloud: "#8B5CF6",
  venture: "#F59E0B",
  energy: "#EF4444",
  other: "#6B7280",
};

const TYPE_LABELS: Record<OrgType, string> = {
  hyperscaler: "Hyperscaler",
  hardware: "Hardware Vendor",
  startup: "AI Startup",
  neocloud: "NeoCloud",
  venture: "Venture Firm",
  energy: "Energy Provider",
  other: "Other",
};

interface CompetitiveLandscapeProps {
  onOrgSelect?: (uri: string) => void;
}

export function CompetitiveLandscape({ onOrgSelect }: CompetitiveLandscapeProps) {
  const { theme, sz } = useTheme();
  const data = useCompetitiveLandscapeData();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dims, setDims] = useState({ w: 1000, h: 600 });
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<CompetitorProfile | null>(null);

  const setRef = useCallback((el: HTMLDivElement | null) => {
    containerRef.current = el;
    if (el) setDims({ w: el.clientWidth, h: el.clientHeight });
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setDims({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const svgW = dims.w - PAD.right + 20;
  const chartW = svgW - PAD.left - 20;
  const chartH = dims.h - PAD.top - PAD.bottom;

  const layout = useMemo(() => {
    const comps = data.competitors.filter(c => c.totalCapex > 0 || c.totalRevenue > 0);
    if (comps.length === 0) return null;

    const maxCapex = Math.max(...comps.map(c => c.totalCapex), 1);
    const maxRevenue = Math.max(...comps.map(c => c.totalRevenue), 1);
    const maxPower = Math.max(...comps.map(c => c.totalPowerMW), 1);

    const xScale = (capex: number) => PAD.left + (Math.sqrt(capex) / Math.sqrt(maxCapex)) * chartW;
    const yScale = (revenue: number) => PAD.top + chartH - (Math.sqrt(revenue) / Math.sqrt(maxRevenue)) * chartH;
    const rScale = (power: number) => power > 0
      ? MIN_R + (Math.sqrt(power) / Math.sqrt(maxPower)) * (MAX_R - MIN_R)
      : MIN_R;

    const capexCeil = maxCapex;
    const revenueCeil = maxRevenue;

    const xTicks: number[] = [];
    const xStep = Math.pow(10, Math.floor(Math.log10(capexCeil)));
    for (let v = 0; v <= capexCeil * 1.05; v += xStep) xTicks.push(v);

    const yTicks: number[] = [];
    const yStep = Math.pow(10, Math.floor(Math.log10(revenueCeil)));
    for (let v = 0; v <= revenueCeil * 1.05; v += yStep) yTicks.push(v);

    return { comps, xScale, yScale, rScale, xTicks, yTicks, maxCapex, maxRevenue };
  }, [data.competitors, chartW, chartH]);

  if (data.isLoading) return <LoadingState />;
  if (data.error) return <LoadingState variant="error" message={data.error} />;
  if (!layout) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100%", color: theme.text.hint, fontSize: sz(13), fontStyle: "italic",
      }}>
        No competitive data found
      </div>
    );
  }

  return (
    <div ref={setRef} style={{ width: "100%", height: "100%", overflow: "hidden", background: theme.surface.base, display: "flex" }}>
      <svg width={svgW} height={dims.h} style={{ display: "block", flexShrink: 0 }}>

        {/* Title */}
        <text
          x={PAD.left + chartW / 2} y={24}
          textAnchor="middle" fill={theme.text.primary} fontSize={sz(14)}
          fontFamily="'IBM Plex Sans', sans-serif" fontWeight={600}
        >
          Competitive Landscape
        </text>
        <text
          x={PAD.left + chartW / 2} y={44}
          textAnchor="middle" fill={theme.text.hint} fontSize={sz(9)}
          fontFamily="'IBM Plex Mono', monospace"
        >
          Bubble size = total power draw · Position = spending vs earnings
        </text>

        {/* Break-even diagonal */}
        {(() => {
          const x0 = layout.xScale(0);
          const y0 = layout.yScale(0);
          const maxVal = Math.min(layout.maxCapex, layout.maxRevenue);
          const x1 = layout.xScale(maxVal);
          const y1 = layout.yScale(maxVal);
          return (
            <line
              x1={x0} y1={y0} x2={x1} y2={y1}
              stroke={theme.text.hint} strokeWidth={1} strokeDasharray="6 4" opacity={0.3}
            />
          );
        })()}
        <text
          x={layout.xScale(layout.maxRevenue * 0.5) + 8}
          y={layout.yScale(layout.maxRevenue * 0.5) - 6}
          fill={theme.text.faint} fontSize={sz(7)}
          fontFamily="'IBM Plex Mono', monospace"
          transform={`rotate(-35, ${layout.xScale(layout.maxRevenue * 0.5) + 8}, ${layout.yScale(layout.maxRevenue * 0.5) - 6})`}
        >
          break-even
        </text>

        {/* Grid */}
        {layout.xTicks.map(v => (
          <g key={`xt-${v}`}>
            <line
              x1={layout.xScale(v)} y1={PAD.top}
              x2={layout.xScale(v)} y2={PAD.top + chartH}
              stroke={theme.border.default} strokeWidth={0.5} opacity={0.3}
            />
            {v > 0 && (
              <text
                x={layout.xScale(v)} y={PAD.top + chartH + 20}
                textAnchor="middle" fill={theme.text.hint} fontSize={sz(8)}
                fontFamily="'IBM Plex Mono', monospace"
              >
                {formatUSD(v)}
              </text>
            )}
          </g>
        ))}
        {layout.yTicks.map(v => (
          <g key={`yt-${v}`}>
            <line
              x1={PAD.left} y1={layout.yScale(v)}
              x2={PAD.left + chartW} y2={layout.yScale(v)}
              stroke={theme.border.default} strokeWidth={0.5} opacity={0.3}
            />
            {v > 0 && (
              <text
                x={PAD.left - 8} y={layout.yScale(v) + 3}
                textAnchor="end" fill={theme.text.hint} fontSize={sz(8)}
                fontFamily="'IBM Plex Mono', monospace"
              >
                {formatUSD(v)}
              </text>
            )}
          </g>
        ))}

        {/* Axis labels */}
        <text
          x={PAD.left + chartW / 2} y={PAD.top + chartH + 48}
          textAnchor="middle" fill={theme.text.subtle} fontSize={sz(10)}
          fontFamily="'IBM Plex Mono', monospace"
        >
          Capital Expenditure →
        </text>
        <text
          x={16} y={PAD.top + chartH / 2}
          textAnchor="middle" fill={theme.text.subtle} fontSize={sz(10)}
          fontFamily="'IBM Plex Mono', monospace"
          transform={`rotate(-90, 16, ${PAD.top + chartH / 2})`}
        >
          ← Revenue
        </text>

        {/* Quadrant labels */}
        <text
          x={PAD.left + chartW * 0.15} y={PAD.top + 16}
          textAnchor="middle" fill="#10B98133" fontSize={sz(8)}
          fontFamily="'IBM Plex Mono', monospace"
          style={{ letterSpacing: "0.08em" }}
        >
          HIGH REVENUE · LOW SPEND
        </text>
        <text
          x={PAD.left + chartW * 0.85} y={PAD.top + chartH - 8}
          textAnchor="middle" fill="#EF444433" fontSize={sz(8)}
          fontFamily="'IBM Plex Mono', monospace"
          style={{ letterSpacing: "0.08em" }}
        >
          HIGH SPEND · LOW REVENUE
        </text>

        {/* Axes */}
        <line
          x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + chartH}
          stroke={theme.border.default} strokeWidth={1}
        />
        <line
          x1={PAD.left} y1={PAD.top + chartH} x2={PAD.left + chartW} y2={PAD.top + chartH}
          stroke={theme.border.default} strokeWidth={1}
        />

        {/* Bubbles — render smaller on top */}
        {[...layout.comps]
          .sort((a, b) => layout.rScale(b.totalPowerMW) - layout.rScale(a.totalPowerMW))
          .map(comp => {
            const cx = layout.xScale(comp.totalCapex);
            const cy = layout.yScale(comp.totalRevenue);
            const r = layout.rScale(comp.totalPowerMW);
            const color = TYPE_COLORS[comp.orgType];
            const isHov = hovered === comp.uri;
            const isSel = selected?.uri === comp.uri;
            const active = isHov || isSel;

            return (
              <g key={comp.uri}>
                {active && (
                  <circle cx={cx} cy={cy} r={r + 4}
                    fill="none" stroke={color} strokeWidth={1} opacity={0.4}
                  />
                )}
                <circle
                  cx={cx} cy={cy} r={r}
                  fill={`${color}${active ? "44" : "22"}`}
                  stroke={color} strokeWidth={isSel ? 2 : 1}
                  style={{ cursor: "pointer", transition: "all 0.15s" }}
                  onMouseEnter={() => setHovered(comp.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setSelected(prev => prev?.uri === comp.uri ? null : comp)}
                />
                {(active || r >= 20) && (
                  <text
                    x={cx} y={cy - r - 6}
                    textAnchor="middle" fill={active ? theme.text.primary : theme.text.subtle}
                    fontSize={sz(9)} fontWeight={active ? 600 : 400}
                    fontFamily="'IBM Plex Sans', sans-serif"
                    style={{ pointerEvents: "none" }}
                  >
                    {comp.label}
                  </text>
                )}
                {r >= 16 && comp.totalPowerMW > 0 && (
                  <text
                    x={cx} y={cy + 1}
                    textAnchor="middle" dominantBaseline="central"
                    fill={color} fontSize={sz(7)} fontWeight={600}
                    fontFamily="'IBM Plex Mono', monospace"
                    style={{ pointerEvents: "none" }}
                  >
                    {formatPower(comp.totalPowerMW)}
                  </text>
                )}
              </g>
            );
          })}

      </svg>

      {/* Side panel */}
      <div style={{
        width: PAD.right - 20,
        flexShrink: 0,
        borderLeft: `1px solid ${theme.border.default}`,
        overflowY: "auto",
        padding: "16px 14px",
        background: theme.surface.overlay,
      }}>
        {selected ? (
          <div>
            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: TYPE_COLORS[selected.orgType], letterSpacing: "0.08em", marginBottom: 4,
            }}>
              {TYPE_LABELS[selected.orgType].toUpperCase()}
            </div>
            <div style={{
              fontSize: sz(13), fontFamily: "'IBM Plex Sans', sans-serif",
              color: theme.text.primary, fontWeight: 600, marginBottom: 12,
              cursor: onOrgSelect ? "pointer" : "default",
            }}
              onClick={() => onOrgSelect?.(selected.uri)}
            >
              {selected.label}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
              {[
                { label: "CAPEX", value: formatUSD(selected.totalCapex), color: "#EF4444" },
                { label: "REVENUE", value: formatUSD(selected.totalRevenue), color: "#10B981" },
                { label: "GAP", value: `${selected.gap >= 0 ? "+" : "\u2212"}${formatUSD(Math.abs(selected.gap))}`, color: selected.gap >= 0 ? "#10B981" : "#EF4444" },
                { label: "POWER", value: selected.totalPowerMW > 0 ? formatPower(selected.totalPowerMW) : "—", color: "#F59E0B" },
                { label: "CLUSTERS", value: selected.clusterCount > 0 ? String(selected.clusterCount) : "—", color: "#8B5CF6" },
                { label: "CONSTRAINTS", value: selected.constraintCount > 0 ? String(selected.constraintCount) : "—", color: "#F97316" },
              ].map(stat => (
                <div key={stat.label} style={{
                  padding: "8px 10px", borderRadius: 6,
                  background: `${stat.color}08`,
                  border: `1px solid ${stat.color}22`,
                }}>
                  <div style={{
                    fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace",
                    color: theme.text.hint, marginBottom: 3, letterSpacing: "0.06em",
                  }}>
                    {stat.label}
                  </div>
                  <div style={{
                    fontSize: sz(14), fontFamily: "'IBM Plex Mono', monospace",
                    color: stat.color, fontWeight: 600,
                  }}>
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>

            {onOrgSelect && (
              <button
                onClick={() => onOrgSelect(selected.uri)}
                style={{
                  width: "100%", padding: "6px 12px",
                  borderRadius: 6, border: `1px solid ${theme.border.default}`,
                  background: "transparent", color: theme.palette.cyan,
                  fontSize: sz(10), fontFamily: "'IBM Plex Mono', monospace",
                  cursor: "pointer",
                }}
              >
                View in Graph →
              </button>
            )}
          </div>
        ) : (
          <div>
            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 12,
            }}>
              {layout.comps.length} COMPETITORS
            </div>
            {layout.comps.map(comp => {
              const color = TYPE_COLORS[comp.orgType];
              return (
                <div
                  key={comp.uri}
                  style={{
                    padding: "5px 8px", marginBottom: 2, borderRadius: 4,
                    cursor: "pointer",
                    background: hovered === comp.uri ? `${theme.text.primary}08` : "transparent",
                  }}
                  onMouseEnter={() => setHovered(comp.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setSelected(comp)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{
                      width: 8, height: 8, borderRadius: "50%",
                      background: color + "55", border: `1px solid ${color}`,
                      flexShrink: 0,
                    }} />
                    <span style={{
                      fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                      color: theme.text.secondary, flex: 1,
                    }}>
                      {comp.label}
                    </span>
                    <span style={{
                      fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                      color: theme.text.hint, flexShrink: 0,
                    }}>
                      {formatUSD(comp.totalCapex + comp.totalRevenue)}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Legend */}
            <div style={{
              marginTop: 16, padding: "10px 8px",
              borderTop: `1px solid ${theme.border.default}`,
            }}>
              <div style={{
                fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 8,
              }}>
                ORGANIZATION TYPE
              </div>
              {(Object.entries(TYPE_LABELS) as [OrgType, string][])
                .filter(([key]) => layout.comps.some(c => c.orgType === key))
                .map(([key, label]) => (
                  <div key={key} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                    <div style={{
                      width: 8, height: 8, borderRadius: "50%",
                      background: TYPE_COLORS[key] + "55", border: `1px solid ${TYPE_COLORS[key]}`,
                      flexShrink: 0,
                    }} />
                    <span style={{
                      fontSize: sz(8), fontFamily: "'IBM Plex Sans', sans-serif",
                      color: theme.text.subtle,
                    }}>
                      {label}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
