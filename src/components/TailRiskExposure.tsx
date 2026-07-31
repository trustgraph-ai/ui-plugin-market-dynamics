import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme, LoadingState } from "@trustgraph/trustkit";
import { useTailRiskData } from "../hooks/useTailRiskData";
import type { TailRisk, ExposedOrg } from "../hooks/useTailRiskData";

const PAD = { top: 60, bottom: 30 };
const RISK_COL_W = 300;
const ORG_COL_W = 180;
const LINK_GAP = 200;
const ROW_H = 95;
const RISK_R = 24;
const ORG_R = 16;

function formatUSD(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toFixed(0)}`;
}

const RISK_COLORS: Record<string, string> = {
  obsolescence: "#F97316",
  "cost-of-capital": "#EF4444",
  macro: "#A855F7",
  spof: "#F97316",
  grid: "#F59E0B",
  bottleneck: "#EF4444",
  technical: "#6366F1",
  regulatory: "#A855F7",
  risk: "#6B7280",
};

const RISK_ICONS: Record<string, string> = {
  obsolescence: "⏳",
  "cost-of-capital": "💰",
  macro: "🌊",
  spof: "⚠",
  grid: "⚡",
  bottleneck: "🔒",
  technical: "⚙",
  regulatory: "📋",
  risk: "●",
};

interface TailRiskExposureProps {
  onEntitySelect?: (uri: string) => void;
}

export function TailRiskExposure({ onEntitySelect }: TailRiskExposureProps) {
  const { theme, sz } = useTheme();
  const data = useTailRiskData();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerW, setContainerW] = useState(1000);
  const [hovered, setHovered] = useState<string | null>(null);
  const [selectedRisk, setSelectedRisk] = useState<TailRisk | null>(null);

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

  const panelW = 260;
  const svgW = containerW - panelW;

  const layout = useMemo(() => {
    if (data.risks.length === 0) return null;

    const riskX = RISK_COL_W / 2 + 20;
    const orgX = RISK_COL_W + LINK_GAP + ORG_COL_W / 2;

    const allOrgs = new Map<string, { label: string; risks: string[] }>();
    for (const r of data.risks) {
      for (const org of r.exposedOrgs) {
        if (!allOrgs.has(org.uri)) allOrgs.set(org.uri, { label: org.label, risks: [] });
        allOrgs.get(org.uri)!.risks.push(r.uri);
      }
    }

    const orgList = [...allOrgs.entries()]
      .sort((a, b) => b[1].risks.length - a[1].risks.length);

    const riskPositions = data.risks.map((r, i) => ({
      risk: r,
      x: riskX,
      y: PAD.top + i * ROW_H + ROW_H / 2,
    }));

    const orgSpacing = Math.max(ROW_H * 0.7, (data.risks.length * ROW_H) / Math.max(orgList.length, 1));
    const orgPositions = orgList.map(([uri, info], i) => ({
      uri,
      label: info.label,
      riskUris: info.risks,
      x: orgX,
      y: PAD.top + i * orgSpacing + orgSpacing / 2,
    }));

    const svgH = PAD.top + Math.max(data.risks.length * ROW_H, orgList.length * orgSpacing) + PAD.bottom;

    return { riskPositions, orgPositions, svgH };
  }, [data.risks]);

  if (data.isLoading) return <LoadingState />;
  if (data.error) return <LoadingState variant="error" message={data.error} />;
  if (data.risks.length === 0 || !layout) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100%", color: theme.text.hint, fontSize: sz(13), fontStyle: "italic",
      }}>
        No tail risk data found
      </div>
    );
  }

  const highlightedRiskUris = hovered
    ? layout.orgPositions.find(o => o.uri === hovered)?.riskUris || (data.risks.find(r => r.uri === hovered) ? [hovered] : [])
    : selectedRisk ? [selectedRisk.uri] : [];

  const highlightedOrgUris = hovered
    ? data.risks.find(r => r.uri === hovered)?.exposedOrgs.map(o => o.uri) || (layout.orgPositions.find(o => o.uri === hovered) ? [hovered] : [])
    : selectedRisk ? selectedRisk.exposedOrgs.map(o => o.uri) : [];

  return (
    <div style={{ width: "100%", height: "100%", overflow: "hidden", background: theme.surface.base, display: "flex" }}>
      <div ref={setRef} style={{ flex: 1, overflow: "auto" }}>
        <svg width={svgW} height={layout.svgH} style={{ display: "block" }}>

          {/* Title */}
          <text
            x={svgW / 2} y={24}
            textAnchor="middle" fill={theme.text.primary} fontSize={sz(14)}
            fontFamily="'IBM Plex Sans', sans-serif" fontWeight={600}
          >
            Tail Risk Exposure
          </text>
          <text
            x={svgW / 2} y={42}
            textAnchor="middle" fill={theme.text.hint} fontSize={sz(9)}
            fontFamily="'IBM Plex Mono', monospace"
          >
            {data.risks.length} risk factors · Obsolescence, talent drain, infrastructure concentration
          </text>

          {/* Links */}
          {layout.riskPositions.map(({ risk, x: rx, y: ry }) =>
            layout.orgPositions
              .filter(o => o.riskUris.includes(risk.uri))
              .map(org => {
                const color = RISK_COLORS[risk.riskType] || "#6B7280";
                const isActive = highlightedRiskUris.includes(risk.uri) || highlightedOrgUris.includes(org.uri);
                const midX = rx + (org.x - rx) / 2;
                return (
                  <path
                    key={`${risk.uri}-${org.uri}`}
                    d={`M ${rx + RISK_R} ${ry} C ${midX} ${ry}, ${midX} ${org.y}, ${org.x - ORG_R} ${org.y}`}
                    fill="none"
                    stroke={color}
                    strokeWidth={isActive ? 1.5 : 0.8}
                    opacity={isActive ? 0.5 : 0.12}
                    style={{ transition: "opacity 0.2s" }}
                  />
                );
              })
          )}

          {/* Risk nodes */}
          {layout.riskPositions.map(({ risk, x, y }) => {
            const color = RISK_COLORS[risk.riskType] || "#6B7280";
            const isActive = highlightedRiskUris.includes(risk.uri) || hovered === risk.uri;
            const isSel = selectedRisk?.uri === risk.uri;

            return (
              <g key={risk.uri}>
                {isActive && (
                  <circle cx={x} cy={y} r={RISK_R + 5}
                    fill="none" stroke={color} strokeWidth={1} opacity={0.3}
                  />
                )}
                <circle
                  cx={x} cy={y} r={RISK_R}
                  fill={`${color}${isActive ? "33" : "1a"}`}
                  stroke={color} strokeWidth={isSel ? 2.5 : 1.5}
                  style={{ cursor: "pointer", transition: "all 0.15s" }}
                  onMouseEnter={() => setHovered(risk.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setSelectedRisk(prev => prev?.uri === risk.uri ? null : risk)}
                />
                <text
                  x={x} y={y + 1}
                  textAnchor="middle" dominantBaseline="central"
                  fontSize={sz(12)}
                  style={{ pointerEvents: "none" }}
                >
                  {RISK_ICONS[risk.riskType] || "●"}
                </text>

                {/* Risk label (below node) */}
                <text
                  x={x} y={y + RISK_R + 14}
                  textAnchor="middle"
                  fill={isActive ? theme.text.primary : theme.text.secondary}
                  fontSize={sz(8)} fontWeight={isActive ? 600 : 400}
                  fontFamily="'IBM Plex Sans', sans-serif"
                  style={{ pointerEvents: "none" }}
                >
                  {risk.label.length > 30 ? risk.label.slice(0, 28) + "\u2026" : risk.label}
                </text>

                {/* Metric badge (below label) */}
                {(risk.obsolescenceRate !== null || risk.amountUSD !== null) && (
                  <text
                    x={x} y={y + RISK_R + 26}
                    textAnchor="middle"
                    fill={color} fontSize={sz(7)} opacity={0.7}
                    fontFamily="'IBM Plex Mono', monospace"
                    style={{ pointerEvents: "none" }}
                  >
                    {risk.obsolescenceRate !== null ? `${risk.obsolescenceRate}%/yr` : ""}
                    {risk.obsolescenceRate !== null && risk.amountUSD !== null ? " · " : ""}
                    {risk.amountUSD !== null ? formatUSD(risk.amountUSD) : ""}
                  </text>
                )}

                {/* Count badge */}
                <text
                  x={x + RISK_R + 6} y={y + 1}
                  dominantBaseline="central"
                  fill={color} fontSize={sz(8)} fontWeight={600}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ pointerEvents: "none" }}
                >
                  {risk.exposedOrgs.length}
                </text>
              </g>
            );
          })}

          {/* Org nodes */}
          {layout.orgPositions.map(org => {
            const isActive = highlightedOrgUris.includes(org.uri) || hovered === org.uri;
            const riskColors = org.riskUris.map(ru => {
              const r = data.risks.find(rr => rr.uri === ru);
              return r ? (RISK_COLORS[r.riskType] || "#6B7280") : "#6B7280";
            });
            const primaryColor = riskColors[0] || "#6B7280";

            return (
              <g key={org.uri}>
                <circle
                  cx={org.x} cy={org.y} r={isActive ? ORG_R + 2 : ORG_R}
                  fill={`${primaryColor}${isActive ? "33" : "18"}`}
                  stroke={primaryColor} strokeWidth={isActive ? 1.5 : 0.8}
                  style={{ cursor: "pointer", transition: "all 0.15s" }}
                  onMouseEnter={() => setHovered(org.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onEntitySelect?.(org.uri)}
                />
                {org.riskUris.length > 1 && (
                  <text
                    x={org.x} y={org.y + 1}
                    textAnchor="middle" dominantBaseline="central"
                    fill={primaryColor} fontSize={sz(8)} fontWeight={600}
                    fontFamily="'IBM Plex Mono', monospace"
                    style={{ pointerEvents: "none" }}
                  >
                    {org.riskUris.length}
                  </text>
                )}
                <text
                  x={org.x + ORG_R + 8} y={org.y + 1}
                  dominantBaseline="central"
                  fill={isActive ? theme.text.primary : theme.text.subtle}
                  fontSize={sz(9)} fontWeight={isActive ? 500 : 400}
                  fontFamily="'IBM Plex Sans', sans-serif"
                  style={{ cursor: onEntitySelect ? "pointer" : "default", pointerEvents: "auto" }}
                  onClick={() => onEntitySelect?.(org.uri)}
                >
                  {org.label}
                </text>
              </g>
            );
          })}

        </svg>
      </div>

      {/* Side panel */}
      <div style={{
        width: panelW,
        flexShrink: 0,
        borderLeft: `1px solid ${theme.border.default}`,
        overflowY: "auto",
        padding: "16px 14px",
        background: theme.surface.overlay,
      }}>
        {selectedRisk ? (
          <div>
            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: RISK_COLORS[selectedRisk.riskType], letterSpacing: "0.08em", marginBottom: 4,
            }}>
              {selectedRisk.riskType.toUpperCase().replace(/-/g, " ")}
            </div>
            <div style={{
              fontSize: sz(12), fontFamily: "'IBM Plex Sans', sans-serif",
              color: theme.text.primary, fontWeight: 600, marginBottom: 8,
              cursor: onEntitySelect ? "pointer" : "default",
            }}
              onClick={() => onEntitySelect?.(selectedRisk.uri)}
            >
              {selectedRisk.label}
            </div>
            {selectedRisk.description && (
              <div style={{
                fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                color: theme.text.subtle, marginBottom: 12, lineHeight: 1.5,
              }}>
                {selectedRisk.description}
              </div>
            )}

            {/* Metrics */}
            <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
              {selectedRisk.obsolescenceRate !== null && (
                <div style={{
                  padding: "8px 10px", borderRadius: 6, flex: 1, minWidth: 90,
                  background: "#F9731608", border: "1px solid #F9731622",
                }}>
                  <div style={{ fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace", color: theme.text.hint, marginBottom: 3 }}>
                    DEPRECIATION
                  </div>
                  <div style={{ fontSize: sz(16), fontFamily: "'IBM Plex Mono', monospace", color: "#F97316", fontWeight: 600 }}>
                    {selectedRisk.obsolescenceRate}%
                  </div>
                  <div style={{ fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace", color: theme.text.faint }}>
                    per year
                  </div>
                </div>
              )}
              {selectedRisk.amountUSD !== null && (
                <div style={{
                  padding: "8px 10px", borderRadius: 6, flex: 1, minWidth: 90,
                  background: "#EF444408", border: "1px solid #EF444422",
                }}>
                  <div style={{ fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace", color: theme.text.hint, marginBottom: 3 }}>
                    EXPOSURE
                  </div>
                  <div style={{ fontSize: sz(16), fontFamily: "'IBM Plex Mono', monospace", color: "#EF4444", fontWeight: 600 }}>
                    {formatUSD(selectedRisk.amountUSD)}
                  </div>
                </div>
              )}
            </div>

            <div style={{
              fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 8,
            }}>
              EXPOSED ENTITIES ({selectedRisk.exposedOrgs.length})
            </div>
            {selectedRisk.exposedOrgs.map(org => (
              <div
                key={org.uri}
                style={{
                  padding: "5px 8px", marginBottom: 2, borderRadius: 4,
                  cursor: "pointer",
                  background: hovered === org.uri ? `${theme.text.primary}08` : "transparent",
                }}
                onMouseEnter={() => setHovered(org.uri)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onEntitySelect?.(org.uri)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{
                    fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                    color: theme.text.secondary, flex: 1,
                  }}>
                    {org.label}
                  </span>
                  <span style={{
                    fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace",
                    color: theme.text.faint, padding: "1px 4px", borderRadius: 3,
                    background: `${theme.text.primary}06`,
                  }}>
                    {org.relationship}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 12,
            }}>
              RISK FACTORS
            </div>
            {data.risks.map(r => {
              const color = RISK_COLORS[r.riskType];
              return (
                <div
                  key={r.uri}
                  style={{
                    padding: "6px 8px", marginBottom: 2, borderRadius: 4,
                    cursor: "pointer",
                    background: hovered === r.uri ? `${theme.text.primary}08` : "transparent",
                  }}
                  onMouseEnter={() => setHovered(r.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setSelectedRisk(r)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: sz(10) }}>{RISK_ICONS[r.riskType]}</span>
                    <span style={{
                      fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                      color: theme.text.secondary, flex: 1,
                    }}>
                      {r.label.length > 30 ? r.label.slice(0, 28) + "\u2026" : r.label}
                    </span>
                    <span style={{
                      fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                      color, flexShrink: 0,
                    }}>
                      {r.exposedOrgs.length}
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
                RISK TYPES
              </div>
              {[
                { icon: "⏳", label: "Hardware Obsolescence", color: "#F97316" },
                { icon: "💰", label: "Cost of Capital", color: "#EF4444" },
                { icon: "🌊", label: "Macro Factor", color: "#A855F7" },
                { icon: "⚡", label: "Grid Reliability", color: "#F59E0B" },
                { icon: "⚠", label: "Single Point of Failure", color: "#F97316" },
              ].map(z => (
                <div key={z.label} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <span style={{ fontSize: sz(9), width: 16, textAlign: "center" }}>{z.icon}</span>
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
