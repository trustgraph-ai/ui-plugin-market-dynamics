import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme, LoadingState } from "@trustgraph/trustkit";
import { useSupplyChainData } from "../hooks/useSupplyChainData";
import type { Chokepoint, Dependent } from "../hooks/useSupplyChainData";

const HUB_R = 28;
const DEP_R = 14;
const SPOKE_LEN = 140;
const ROW_H = 320;
const COL_W = 360;
const PAD = { top: 60, left: 40, right: 260, bottom: 40 };

const TYPE_COLORS: Record<string, string> = {
  bottleneck: "#EF4444",
  spof: "#F97316",
  regulatory: "#A855F7",
  resilience: "#F59E0B",
};

const TYPE_LABELS: Record<string, string> = {
  bottleneck: "Physical Bottleneck",
  spof: "Single Point of Failure",
  regulatory: "Regulatory Barrier",
  resilience: "Resilience Risk",
};

const REL_LABELS: Record<string, string> = {
  constrainedBy: "constrained by",
  vulnerableToRisk: "vulnerable to",
  buysHardwareFrom: "buys from",
};

interface SupplyChainChokepointsProps {
  onEntitySelect?: (uri: string) => void;
}

export function SupplyChainChokepoints({ onEntitySelect }: SupplyChainChokepointsProps) {
  const { theme, sz } = useTheme();
  const data = useSupplyChainData();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerW, setContainerW] = useState(1000);
  const [hovered, setHovered] = useState<string | null>(null);
  const [selectedCp, setSelectedCp] = useState<Chokepoint | null>(null);
  const [selectedDep, setSelectedDep] = useState<Dependent | null>(null);

  const setRef = useCallback((el: HTMLDivElement | null) => {
    containerRef.current = el;
    if (el) setContainerW(el.clientWidth);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setContainerW(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const chartW = containerW - PAD.right;
  const cols = Math.max(Math.floor(chartW / COL_W), 1);

  const layout = useMemo(() => {
    if (data.chokepoints.length === 0) return null;

    const positions: { cp: Chokepoint; cx: number; cy: number; deps: { d: Dependent; x: number; y: number; angle: number }[] }[] = [];

    data.chokepoints.forEach((cp, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = PAD.left + col * COL_W + COL_W / 2;
      const cy = PAD.top + row * ROW_H + ROW_H / 2;

      const deps = cp.dependents.map((d, di) => {
        const count = cp.dependents.length;
        const angleSpan = Math.min(Math.PI * 1.6, count * 0.45);
        const startAngle = -Math.PI / 2 - angleSpan / 2;
        const angle = count === 1 ? -Math.PI / 2 : startAngle + (di / (count - 1)) * angleSpan;
        const dist = SPOKE_LEN + (di % 2) * 30;
        return {
          d,
          x: cx + Math.cos(angle) * dist,
          y: cy + Math.sin(angle) * dist,
          angle,
        };
      });

      positions.push({ cp, cx, cy, deps });
    });

    const rows = Math.ceil(data.chokepoints.length / cols);
    const svgH = PAD.top + rows * ROW_H + PAD.bottom;

    return { positions, svgH };
  }, [data.chokepoints, cols]);

  if (data.isLoading) return <LoadingState />;
  if (data.error) return <LoadingState variant="error" message={data.error} />;
  if (data.chokepoints.length === 0 || !layout) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100%", color: theme.text.hint, fontSize: sz(13), fontStyle: "italic",
      }}>
        No supply chain data found
      </div>
    );
  }

  const selected = selectedCp || null;
  const detail = selectedDep || null;

  return (
    <div style={{ width: "100%", height: "100%", overflow: "hidden", background: theme.surface.base, display: "flex" }}>
      <div ref={setRef} style={{ flex: 1, overflow: "auto" }}>
        <svg width={chartW} height={layout.svgH} style={{ display: "block" }}>

          {/* Title */}
          <text
            x={chartW / 2} y={24}
            textAnchor="middle" fill={theme.text.primary} fontSize={sz(14)}
            fontFamily="'IBM Plex Sans', sans-serif" fontWeight={600}
          >
            Supply Chain Chokepoints
          </text>
          <text
            x={chartW / 2} y={42}
            textAnchor="middle" fill={theme.text.hint} fontSize={sz(9)}
            fontFamily="'IBM Plex Mono', monospace"
          >
            {data.chokepoints.length} chokepoints · {data.chokepoints.reduce((s, c) => s + c.dependents.length, 0)} dependencies
          </text>

          {layout.positions.map(({ cp, cx, cy, deps }) => {
            const color = TYPE_COLORS[cp.type] || "#EF4444";
            const isCpHovered = hovered === cp.uri;
            const isCpSelected = selectedCp?.uri === cp.uri;
            const isActive = isCpHovered || isCpSelected;

            return (
              <g key={cp.uri}>
                {/* Spokes */}
                {deps.map(({ d, x, y }) => {
                  const isDepHovered = hovered === d.uri;
                  const opacity = isActive || isDepHovered ? 0.6 : 0.2;
                  const strokeW = d.concentration >= 70 ? 2.5 : d.concentration >= 40 ? 1.5 : 1;
                  return (
                    <line
                      key={d.uri}
                      x1={cx} y1={cy} x2={x} y2={y}
                      stroke={color} strokeWidth={strokeW} opacity={opacity}
                      strokeDasharray={d.relationship === "vulnerableToRisk" ? "4 3" : undefined}
                      style={{ transition: "opacity 0.2s" }}
                    />
                  );
                })}

                {/* Hub glow */}
                {isActive && (
                  <circle cx={cx} cy={cy} r={HUB_R + 6}
                    fill="none" stroke={color} strokeWidth={1} opacity={0.3}
                  />
                )}

                {/* Hub */}
                <circle
                  cx={cx} cy={cy} r={HUB_R}
                  fill={`${color}${isActive ? "33" : "1a"}`}
                  stroke={color} strokeWidth={isCpSelected ? 2.5 : 1.5}
                  style={{ cursor: "pointer", transition: "all 0.15s" }}
                  onMouseEnter={() => setHovered(cp.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => {
                    setSelectedCp(prev => prev?.uri === cp.uri ? null : cp);
                    setSelectedDep(null);
                  }}
                />

                {/* Hub count */}
                <text
                  x={cx} y={cy - 3}
                  textAnchor="middle" dominantBaseline="central"
                  fill={color} fontSize={sz(14)} fontWeight={700}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ pointerEvents: "none" }}
                >
                  {cp.dependents.length}
                </text>

                {/* Hub label */}
                <text
                  x={cx} y={cy + HUB_R + 14}
                  textAnchor="middle" fill={isActive ? theme.text.primary : theme.text.secondary}
                  fontSize={sz(9)} fontWeight={500}
                  fontFamily="'IBM Plex Sans', sans-serif"
                  style={{ pointerEvents: "none" }}
                >
                  {cp.label.length > 28 ? cp.label.slice(0, 26) + "\u2026" : cp.label}
                </text>

                {/* Hub type badge */}
                <text
                  x={cx} y={cy + HUB_R + 26}
                  textAnchor="middle" fill={color} opacity={0.6}
                  fontSize={sz(7)}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ letterSpacing: "0.08em", pointerEvents: "none" }}
                >
                  {TYPE_LABELS[cp.type]?.toUpperCase()}
                </text>

                {/* Dependent nodes */}
                {deps.map(({ d, x, y }) => {
                  const isDepHovered = hovered === d.uri;
                  const isDepSelected = selectedDep?.uri === d.uri;
                  const depActive = isDepHovered || isDepSelected;
                  const concColor = d.concentration >= 70 ? "#EF4444"
                    : d.concentration >= 40 ? "#F59E0B"
                    : "#10B981";

                  return (
                    <g key={d.uri}>
                      <circle
                        cx={x} cy={y} r={depActive ? DEP_R + 2 : DEP_R}
                        fill={`${concColor}${depActive ? "44" : "22"}`}
                        stroke={concColor} strokeWidth={depActive ? 1.5 : 0.8}
                        style={{ cursor: "pointer", transition: "all 0.15s" }}
                        onMouseEnter={() => setHovered(d.uri)}
                        onMouseLeave={() => setHovered(null)}
                        onClick={() => {
                          setSelectedCp(cp);
                          setSelectedDep(prev => prev?.uri === d.uri ? null : d);
                        }}
                      />
                      {d.concentration > 0 && (
                        <text
                          x={x} y={y + 1}
                          textAnchor="middle" dominantBaseline="central"
                          fill={concColor} fontSize={sz(7)} fontWeight={600}
                          fontFamily="'IBM Plex Mono', monospace"
                          style={{ pointerEvents: "none" }}
                        >
                          {d.concentration}%
                        </text>
                      )}
                      {depActive && (
                        <text
                          x={x} y={y - DEP_R - 6}
                          textAnchor="middle" fill={theme.text.primary}
                          fontSize={sz(8)}
                          fontFamily="'IBM Plex Sans', sans-serif"
                          style={{ pointerEvents: "none" }}
                        >
                          {d.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            );
          })}

        </svg>
      </div>

      {/* Side panel */}
      <div style={{
        width: PAD.right,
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
              color: TYPE_COLORS[selected.type], letterSpacing: "0.08em", marginBottom: 4,
            }}>
              {TYPE_LABELS[selected.type]?.toUpperCase()}
            </div>
            <div style={{
              fontSize: sz(13), fontFamily: "'IBM Plex Sans', sans-serif",
              color: theme.text.primary, fontWeight: 600, marginBottom: 4,
              cursor: onEntitySelect ? "pointer" : "default",
            }}
              onClick={() => onEntitySelect?.(selected.uri)}
            >
              {selected.label}
            </div>
            <div style={{
              fontSize: sz(10), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, marginBottom: 16,
            }}>
              {selected.dependents.length} dependent entities
            </div>

            {detail && (
              <div style={{
                padding: "10px 12px", marginBottom: 16, borderRadius: 6,
                background: `${theme.text.primary}06`,
                border: `1px solid ${theme.border.default}`,
              }}>
                <div style={{
                  fontSize: sz(11), fontFamily: "'IBM Plex Sans', sans-serif",
                  color: theme.text.primary, fontWeight: 500, marginBottom: 6,
                  cursor: onEntitySelect ? "pointer" : "default",
                }}
                  onClick={() => onEntitySelect?.(detail.uri)}
                >
                  {detail.label}
                </div>
                <div style={{ display: "flex", gap: 8, marginBottom: 6 }}>
                  <div style={{
                    fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                    color: theme.text.hint, padding: "2px 6px", borderRadius: 4,
                    background: `${theme.text.primary}08`,
                  }}>
                    {REL_LABELS[detail.relationship]}
                  </div>
                  {detail.concentration > 0 && (
                    <div style={{
                      fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                      color: detail.concentration >= 70 ? "#EF4444" : detail.concentration >= 40 ? "#F59E0B" : "#10B981",
                      padding: "2px 6px", borderRadius: 4,
                      background: `${detail.concentration >= 70 ? "#EF4444" : "#F59E0B"}11`,
                    }}>
                      {detail.concentration}% concentration
                    </div>
                  )}
                </div>
                {onEntitySelect && (
                  <button
                    onClick={() => onEntitySelect(detail.uri)}
                    style={{
                      marginTop: 4, width: "100%", padding: "5px 10px",
                      borderRadius: 6, border: `1px solid ${theme.border.default}`,
                      background: "transparent", color: theme.palette.cyan,
                      fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
                      cursor: "pointer",
                    }}
                  >
                    View in Graph →
                  </button>
                )}
              </div>
            )}

            <div style={{
              fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 8,
            }}>
              DEPENDENTS
            </div>
            {selected.dependents.map(d => {
              const concColor = d.concentration >= 70 ? "#EF4444"
                : d.concentration >= 40 ? "#F59E0B"
                : "#10B981";
              return (
                <div
                  key={d.uri}
                  style={{
                    padding: "5px 8px", marginBottom: 2, borderRadius: 4,
                    cursor: "pointer",
                    background: hovered === d.uri || selectedDep?.uri === d.uri
                      ? `${theme.text.primary}08` : "transparent",
                  }}
                  onMouseEnter={() => setHovered(d.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setSelectedDep(prev => prev?.uri === d.uri ? null : d)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{
                      width: 7, height: 7, borderRadius: "50%",
                      background: concColor + "55", border: `1px solid ${concColor}`,
                      flexShrink: 0,
                    }} />
                    <span style={{
                      fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                      color: theme.text.secondary, flex: 1,
                    }}>
                      {d.label}
                    </span>
                    {d.concentration > 0 && (
                      <span style={{
                        fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                        color: concColor, flexShrink: 0,
                      }}>
                        {d.concentration}%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div>
            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 12,
            }}>
              CHOKEPOINTS
            </div>
            {data.chokepoints.map(cp => {
              const color = TYPE_COLORS[cp.type];
              return (
                <div
                  key={cp.uri}
                  style={{
                    padding: "6px 8px", marginBottom: 2, borderRadius: 4,
                    cursor: "pointer",
                    background: hovered === cp.uri ? `${theme.text.primary}08` : "transparent",
                  }}
                  onMouseEnter={() => setHovered(cp.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => { setSelectedCp(cp); setSelectedDep(null); }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{
                      width: 8, height: 8, borderRadius: "50%",
                      background: color + "55", border: `1px solid ${color}`,
                      flexShrink: 0,
                    }} />
                    <span style={{
                      fontSize: sz(10), fontFamily: "'IBM Plex Sans', sans-serif",
                      color: theme.text.secondary, flex: 1,
                    }}>
                      {cp.label}
                    </span>
                    <span style={{
                      fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
                      color: theme.text.hint, flexShrink: 0,
                    }}>
                      {cp.dependents.length}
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
                CHOKEPOINT TYPE
              </div>
              {Object.entries(TYPE_LABELS).map(([key, label]) => (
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

              <div style={{
                fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                color: theme.text.hint, letterSpacing: "0.08em", marginTop: 12, marginBottom: 8,
              }}>
                CONCENTRATION
              </div>
              {[
                { color: "#EF4444", label: "Critical (≥70%)" },
                { color: "#F59E0B", label: "High (40-69%)" },
                { color: "#10B981", label: "Moderate (<40%)" },
              ].map(z => (
                <div key={z.label} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: "50%",
                    background: z.color + "55", border: `1px solid ${z.color}`,
                    flexShrink: 0,
                  }} />
                  <span style={{
                    fontSize: sz(8), fontFamily: "'IBM Plex Sans', sans-serif",
                    color: theme.text.subtle,
                  }}>
                    {z.label}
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
