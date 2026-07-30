import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme, LoadingState } from "@trustgraph/trustkit";
import { useEnterpriseROIData } from "../hooks/useEnterpriseROIData";
import type { EnterpriseApp } from "../hooks/useEnterpriseROIData";

const PAD = { top: 70, right: 240, bottom: 60, left: 70 };
const DOT_R = 7;

function pct(n: number): string { return `${(n * 100).toFixed(0)}%`; }

interface EnterpriseDeathValleyProps {
  onAppSelect?: (uri: string) => void;
}

export function EnterpriseDeathValley({ onAppSelect }: EnterpriseDeathValleyProps) {
  const { theme, sz } = useTheme();
  const data = useEnterpriseROIData();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dims, setDims] = useState({ w: 900, h: 500 });
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<EnterpriseApp | null>(null);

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

  const chartW = dims.w - PAD.left - PAD.right;
  const chartH = dims.h - PAD.top - PAD.bottom;

  const layout = useMemo(() => {
    if (data.apps.length === 0) return null;

    const maxConv = Math.max(...data.apps.map(a => a.conversionRate), 0.6);
    const maxChurn = Math.max(...data.apps.map(a => a.churnRate), 0.15);
    const convCeil = Math.ceil(maxConv * 10) / 10;
    const churnCeil = Math.ceil(maxChurn * 100) / 100;

    const xScale = (conv: number) => PAD.left + (conv / convCeil) * chartW;
    const yScale = (churn: number) => PAD.top + (churn / churnCeil) * chartH;

    const xTicks: number[] = [];
    for (let v = 0; v <= convCeil + 0.001; v += 0.1) xTicks.push(Math.round(v * 10) / 10);

    const churnStep = churnCeil > 0.1 ? 0.02 : 0.01;
    const yTicks: number[] = [];
    for (let v = 0; v <= churnCeil + 0.0001; v += churnStep) yTicks.push(Math.round(v * 1000) / 1000);

    return { convCeil, churnCeil, xScale, yScale, xTicks, yTicks };
  }, [data.apps, chartW, chartH]);

  if (data.isLoading) return <LoadingState />;
  if (data.error) return <LoadingState variant="error" message={data.error} />;
  if (data.apps.length === 0 || !layout) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100%", color: theme.text.hint, fontSize: sz(13), fontStyle: "italic",
      }}>
        No enterprise app data found
      </div>
    );
  }

  const deathZoneX = layout.xScale(0.25);
  const deathZoneY = layout.yScale(0.05);
  const deathZoneW = PAD.left + chartW - deathZoneX;
  const deathZoneH = PAD.top + chartH - deathZoneY;

  const thriveZoneX = layout.xScale(0.35);
  const thriveZoneW = PAD.left + chartW - thriveZoneX;
  const thriveZoneH = deathZoneY - PAD.top;

  const dotColor = (app: EnterpriseApp) => {
    if (app.conversionRate < 0.25 && app.churnRate > 0.05) return "#EF4444";
    if (app.conversionRate >= 0.35 && app.churnRate <= 0.05) return "#10B981";
    return "#F59E0B";
  };

  return (
    <div ref={setRef} style={{ width: "100%", height: "100%", overflow: "hidden", background: theme.surface.base, display: "flex" }}>
      <svg width={dims.w - PAD.right + 20} height={dims.h} style={{ display: "block", flexShrink: 0 }}>

        {/* Death valley zone */}
        <rect
          x={PAD.left} y={deathZoneY}
          width={deathZoneX - PAD.left} height={deathZoneH}
          fill="#EF444408" stroke="#EF444422" strokeWidth={1} strokeDasharray="6 4"
        />
        <text
          x={PAD.left + (deathZoneX - PAD.left) / 2} y={deathZoneY + 18}
          textAnchor="middle" fill="#EF444455" fontSize={sz(9)}
          fontFamily="'IBM Plex Mono', monospace"
          style={{ letterSpacing: "0.1em" }}
        >
          DEATH VALLEY
        </text>

        {/* Thrive zone */}
        <rect
          x={thriveZoneX} y={PAD.top}
          width={thriveZoneW} height={thriveZoneH}
          fill="#10B98108" stroke="#10B98122" strokeWidth={1} strokeDasharray="6 4"
        />
        <text
          x={thriveZoneX + thriveZoneW / 2} y={PAD.top + 18}
          textAnchor="middle" fill="#10B98155" fontSize={sz(9)}
          fontFamily="'IBM Plex Mono', monospace"
          style={{ letterSpacing: "0.1em" }}
        >
          PRODUCTION SCALE
        </text>

        {/* Grid lines */}
        {layout.xTicks.map(v => (
          <g key={`xt-${v}`}>
            <line
              x1={layout.xScale(v)} y1={PAD.top}
              x2={layout.xScale(v)} y2={PAD.top + chartH}
              stroke={theme.border.default} strokeWidth={0.5} opacity={0.3}
            />
            <text
              x={layout.xScale(v)} y={PAD.top + chartH + 20}
              textAnchor="middle" fill={theme.text.hint} fontSize={sz(8)}
              fontFamily="'IBM Plex Mono', monospace"
            >
              {pct(v)}
            </text>
          </g>
        ))}
        {layout.yTicks.map(v => (
          <g key={`yt-${v}`}>
            <line
              x1={PAD.left} y1={layout.yScale(v)}
              x2={PAD.left + chartW} y2={layout.yScale(v)}
              stroke={theme.border.default} strokeWidth={0.5} opacity={0.3}
            />
            <text
              x={PAD.left - 8} y={layout.yScale(v) + 3}
              textAnchor="end" fill={theme.text.hint} fontSize={sz(8)}
              fontFamily="'IBM Plex Mono', monospace"
            >
              {pct(v)}
            </text>
          </g>
        ))}

        {/* Axis labels */}
        <text
          x={PAD.left + chartW / 2} y={PAD.top + chartH + 45}
          textAnchor="middle" fill={theme.text.subtle} fontSize={sz(10)}
          fontFamily="'IBM Plex Mono', monospace"
        >
          Pilot → Production Conversion Rate
        </text>
        <text
          x={16} y={PAD.top + chartH / 2}
          textAnchor="middle" fill={theme.text.subtle} fontSize={sz(10)}
          fontFamily="'IBM Plex Mono', monospace"
          transform={`rotate(-90, 16, ${PAD.top + chartH / 2})`}
        >
          Monthly Active User Churn
        </text>

        {/* Title */}
        <text
          x={PAD.left + chartW / 2} y={24}
          textAnchor="middle" fill={theme.text.primary} fontSize={sz(14)}
          fontFamily="'IBM Plex Sans', sans-serif" fontWeight={600}
        >
          Enterprise AI — ROI Death Valley
        </text>
        <text
          x={PAD.left + chartW / 2} y={44}
          textAnchor="middle" fill={theme.text.hint} fontSize={sz(9)}
          fontFamily="'IBM Plex Mono', monospace"
        >
          Low conversion + high churn = stuck in death valley
        </text>

        {/* Average reference lines */}
        <line
          x1={layout.xScale(data.avgConversion)} y1={PAD.top}
          x2={layout.xScale(data.avgConversion)} y2={PAD.top + chartH}
          stroke={theme.palette.cyan} strokeWidth={1} strokeDasharray="4 4" opacity={0.5}
        />
        <text
          x={layout.xScale(data.avgConversion) + 4} y={PAD.top + chartH - 4}
          fill={theme.palette.cyan} fontSize={sz(7)}
          fontFamily="'IBM Plex Mono', monospace" opacity={0.7}
        >
          avg {pct(data.avgConversion)}
        </text>
        <line
          x1={PAD.left} y1={layout.yScale(data.avgChurn)}
          x2={PAD.left + chartW} y2={layout.yScale(data.avgChurn)}
          stroke={theme.palette.cyan} strokeWidth={1} strokeDasharray="4 4" opacity={0.5}
        />
        <text
          x={PAD.left + 4} y={layout.yScale(data.avgChurn) - 4}
          fill={theme.palette.cyan} fontSize={sz(7)}
          fontFamily="'IBM Plex Mono', monospace" opacity={0.7}
        >
          avg {pct(data.avgChurn)}
        </text>

        {/* Data points */}
        {data.apps.map(app => {
          const cx = layout.xScale(app.conversionRate);
          const cy = layout.yScale(app.churnRate);
          const color = dotColor(app);
          const isHov = hovered === app.uri;
          const isSel = selected?.uri === app.uri;
          const r = isHov || isSel ? DOT_R + 3 : DOT_R;

          return (
            <g key={app.uri}>
              <circle
                cx={cx} cy={cy} r={r}
                fill={color + (isHov || isSel ? "55" : "33")}
                stroke={color}
                strokeWidth={isSel ? 2 : 1}
                style={{ cursor: "pointer", transition: "r 0.15s" }}
                onMouseEnter={() => setHovered(app.uri)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => setSelected(prev => prev?.uri === app.uri ? null : app)}
              />
              {(isHov || isSel) && (
                <text
                  x={cx} y={cy - r - 4}
                  textAnchor="middle" fill={theme.text.primary} fontSize={sz(9)}
                  fontFamily="'IBM Plex Sans', sans-serif" fontWeight={500}
                  style={{ pointerEvents: "none" }}
                >
                  {app.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Axes */}
        <line
          x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + chartH}
          stroke={theme.border.default} strokeWidth={1}
        />
        <line
          x1={PAD.left} y1={PAD.top + chartH} x2={PAD.left + chartW} y2={PAD.top + chartH}
          stroke={theme.border.default} strokeWidth={1}
        />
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
        <div style={{
          fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
          color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 12,
        }}>
          {selected ? "SELECTED APP" : "ALL APPS"}
        </div>

        {selected ? (
          <div>
            <div style={{
              fontSize: sz(13), fontFamily: "'IBM Plex Sans', sans-serif",
              color: theme.text.primary, fontWeight: 600, marginBottom: 8,
              cursor: onAppSelect ? "pointer" : "default",
            }}
              onClick={() => onAppSelect?.(selected.uri)}
            >
              {selected.label}
            </div>
            {selected.description && (
              <div style={{
                fontSize: sz(10), fontFamily: "'IBM Plex Sans', sans-serif",
                color: theme.text.subtle, marginBottom: 12, lineHeight: 1.4,
              }}>
                {selected.description}
              </div>
            )}
            <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
              <div style={{
                flex: 1, padding: "8px 10px", borderRadius: 6,
                background: `${dotColor(selected)}11`,
                border: `1px solid ${dotColor(selected)}33`,
              }}>
                <div style={{
                  fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                  color: theme.text.hint, marginBottom: 4,
                }}>
                  CONVERSION
                </div>
                <div style={{
                  fontSize: sz(16), fontFamily: "'IBM Plex Mono', monospace",
                  color: dotColor(selected), fontWeight: 600,
                }}>
                  {pct(selected.conversionRate)}
                </div>
              </div>
              <div style={{
                flex: 1, padding: "8px 10px", borderRadius: 6,
                background: `${dotColor(selected)}11`,
                border: `1px solid ${dotColor(selected)}33`,
              }}>
                <div style={{
                  fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                  color: theme.text.hint, marginBottom: 4,
                }}>
                  CHURN/MO
                </div>
                <div style={{
                  fontSize: sz(16), fontFamily: "'IBM Plex Mono', monospace",
                  color: dotColor(selected), fontWeight: 600,
                }}>
                  {pct(selected.churnRate)}
                </div>
              </div>
            </div>
            {selected.constraints.length > 0 && (
              <div>
                <div style={{
                  fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                  color: theme.text.hint, marginBottom: 4, letterSpacing: "0.08em",
                }}>
                  CONSTRAINTS
                </div>
                {selected.constraints.map((c, i) => (
                  <div key={i} style={{
                    fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                    color: theme.text.subtle, padding: "2px 0",
                  }}>
                    • {c}
                  </div>
                ))}
              </div>
            )}
            {onAppSelect && (
              <button
                onClick={() => onAppSelect(selected.uri)}
                style={{
                  marginTop: 12, width: "100%", padding: "6px 12px",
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
            {data.apps.map(app => {
              const color = dotColor(app);
              return (
                <div
                  key={app.uri}
                  style={{
                    padding: "6px 8px", marginBottom: 2, borderRadius: 4,
                    cursor: "pointer",
                    background: hovered === app.uri ? `${theme.text.primary}08` : "transparent",
                  }}
                  onMouseEnter={() => setHovered(app.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setSelected(app)}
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
                      {app.label}
                    </span>
                    <span style={{
                      fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
                      color, flexShrink: 0,
                    }}>
                      {pct(app.conversionRate)}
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
                ZONES
              </div>
              {[
                { color: "#EF4444", label: "Death Valley", desc: "<25% conv, >5% churn" },
                { color: "#F59E0B", label: "Transition", desc: "mixed signals" },
                { color: "#10B981", label: "Production Scale", desc: ">35% conv, <5% churn" },
              ].map(z => (
                <div key={z.label} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: "50%",
                    background: z.color + "55", border: `1px solid ${z.color}`,
                    flexShrink: 0,
                  }} />
                  <span style={{
                    fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                    color: theme.text.subtle,
                  }}>
                    {z.label}
                  </span>
                  <span style={{
                    fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                    color: theme.text.faint, marginLeft: "auto",
                  }}>
                    {z.desc}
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
