import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme, LoadingState } from "@trustgraph/trustkit";
import { useTailRiskData } from "../hooks/useTailRiskData";
import type { TailRisk } from "../hooks/useTailRiskData";

const LABEL_W = 240;
const COL_W = 44;
const ROW_H = 40;
const PAD = { top: 140, left: 20, right: 260, bottom: 30 };
const CELL_R = 14;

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

const RISK_TYPE_LABELS: Record<string, string> = {
  obsolescence: "Obsolescence",
  "cost-of-capital": "Cost of Capital",
  macro: "Macro Factor",
  spof: "SPOF",
  grid: "Grid Risk",
  bottleneck: "Bottleneck",
  technical: "Technical",
  regulatory: "Regulatory",
  risk: "Risk",
};

interface TailRiskExposureProps {
  onEntitySelect?: (uri: string) => void;
}

export function TailRiskExposure({ onEntitySelect }: TailRiskExposureProps) {
  const { theme, sz } = useTheme();
  const data = useTailRiskData();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerW, setContainerW] = useState(1000);
  const [hoveredRisk, setHoveredRisk] = useState<string | null>(null);
  const [hoveredOrg, setHoveredOrg] = useState<string | null>(null);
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

  const matrix = useMemo(() => {
    if (data.risks.length === 0) return null;

    const orgMap = new Map<string, { label: string; count: number }>();
    for (const r of data.risks) {
      for (const org of r.exposedOrgs) {
        const existing = orgMap.get(org.uri);
        if (existing) existing.count++;
        else orgMap.set(org.uri, { label: org.label, count: 1 });
      }
    }

    const orgs = [...orgMap.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([uri, info]) => ({ uri, label: info.label, count: info.count }));

    const exposureSet = new Set<string>();
    for (const r of data.risks) {
      for (const org of r.exposedOrgs) {
        exposureSet.add(`${r.uri}|${org.uri}`);
      }
    }

    return { orgs, exposureSet };
  }, [data.risks]);

  if (data.isLoading) return <LoadingState />;
  if (data.error) return <LoadingState variant="error" message={data.error} />;
  if (data.risks.length === 0 || !matrix) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100%", color: theme.text.hint, fontSize: sz(13), fontStyle: "italic",
      }}>
        No tail risk data found
      </div>
    );
  }

  const gridLeft = PAD.left + LABEL_W;
  const svgW = gridLeft + matrix.orgs.length * COL_W + 20;
  const svgH = PAD.top + data.risks.length * ROW_H + PAD.bottom;

  return (
    <div style={{ width: "100%", height: "100%", overflow: "hidden", background: theme.surface.base, display: "flex" }}>
      <div ref={setRef} style={{ flex: 1, overflow: "auto" }}>
        <svg width={Math.max(svgW, containerW - PAD.right)} height={svgH} style={{ display: "block" }}>

          {/* Title */}
          <text
            x={PAD.left + LABEL_W / 2} y={24}
            textAnchor="middle" fill={theme.text.primary} fontSize={sz(14)}
            fontFamily="'IBM Plex Sans', sans-serif" fontWeight={600}
          >
            Tail Risk Exposure Matrix
          </text>
          <text
            x={PAD.left + LABEL_W / 2} y={42}
            textAnchor="middle" fill={theme.text.hint} fontSize={sz(9)}
            fontFamily="'IBM Plex Mono', monospace"
          >
            {data.risks.length} risks · {matrix.orgs.length} exposed entities
          </text>

          {/* Column headers (org names, rotated) */}
          {matrix.orgs.map((org, ci) => {
            const x = gridLeft + ci * COL_W + COL_W / 2;
            const isHov = hoveredOrg === org.uri;
            return (
              <g key={org.uri}>
                <text
                  x={x} y={PAD.top - 10}
                  textAnchor="start"
                  fill={isHov ? theme.text.primary : theme.text.subtle}
                  fontSize={sz(8)} fontWeight={isHov ? 600 : 400}
                  fontFamily="'IBM Plex Sans', sans-serif"
                  transform={`rotate(-55, ${x}, ${PAD.top - 10})`}
                  style={{ cursor: onEntitySelect ? "pointer" : "default" }}
                  onMouseEnter={() => setHoveredOrg(org.uri)}
                  onMouseLeave={() => setHoveredOrg(null)}
                  onClick={() => onEntitySelect?.(org.uri)}
                >
                  {org.label.length > 24 ? org.label.slice(0, 22) + "\u2026" : org.label}
                </text>
              </g>
            );
          })}

          {/* Rows */}
          {data.risks.map((risk, ri) => {
            const y = PAD.top + ri * ROW_H + ROW_H / 2;
            const color = RISK_COLORS[risk.riskType] || "#6B7280";
            const isRiskHov = hoveredRisk === risk.uri;
            const isSel = selectedRisk?.uri === risk.uri;
            const isActive = isRiskHov || isSel;

            return (
              <g key={risk.uri}>
                {/* Row hover bg */}
                {isActive && (
                  <rect x={0} y={y - ROW_H / 2} width={svgW} height={ROW_H}
                    fill={theme.text.primary} opacity={0.03} />
                )}

                {/* Risk label */}
                <text
                  x={PAD.left + LABEL_W - 12} y={y - 4}
                  textAnchor="end" dominantBaseline="central"
                  fill={isActive ? theme.text.primary : theme.text.secondary}
                  fontSize={sz(9)} fontWeight={isActive ? 600 : 400}
                  fontFamily="'IBM Plex Sans', sans-serif"
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredRisk(risk.uri)}
                  onMouseLeave={() => setHoveredRisk(null)}
                  onClick={() => setSelectedRisk(prev => prev?.uri === risk.uri ? null : risk)}
                >
                  {risk.label.length > 38 ? risk.label.slice(0, 36) + "\u2026" : risk.label}
                </text>

                {/* Risk type badge */}
                <text
                  x={PAD.left + LABEL_W - 12} y={y + 10}
                  textAnchor="end"
                  fill={color} fontSize={sz(7)} opacity={0.6}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ pointerEvents: "none" }}
                >
                  {RISK_TYPE_LABELS[risk.riskType] || risk.riskType}
                  {risk.obsolescenceRate !== null ? ` · ${risk.obsolescenceRate}%/yr` : ""}
                  {risk.amountUSD !== null ? ` · ${formatUSD(risk.amountUSD)}` : ""}
                </text>

                {/* Cells */}
                {matrix.orgs.map((org, ci) => {
                  const cx = gridLeft + ci * COL_W + COL_W / 2;
                  const exposed = matrix.exposureSet.has(`${risk.uri}|${org.uri}`);
                  const isOrgHov = hoveredOrg === org.uri;
                  const cellActive = isActive || isOrgHov;

                  if (!exposed) {
                    return (
                      <circle
                        key={org.uri}
                        cx={cx} cy={y} r={2}
                        fill={theme.border.default} opacity={cellActive ? 0.3 : 0.15}
                      />
                    );
                  }

                  const orgData = risk.exposedOrgs.find(o => o.uri === org.uri);
                  const rel = orgData?.relationship || "vulnerable";
                  const fillOpacity = cellActive ? "55" : "33";

                  return (
                    <g key={org.uri}>
                      <circle
                        cx={cx} cy={y} r={CELL_R}
                        fill={`${color}${fillOpacity}`}
                        stroke={color}
                        strokeWidth={cellActive ? 1.5 : 0.8}
                        strokeDasharray={rel === "invested" ? "3 2" : undefined}
                        style={{ cursor: "pointer", transition: "all 0.15s" }}
                        onMouseEnter={() => { setHoveredRisk(risk.uri); setHoveredOrg(org.uri); }}
                        onMouseLeave={() => { setHoveredRisk(null); setHoveredOrg(null); }}
                        onClick={() => setSelectedRisk(risk)}
                      />
                      <text
                        x={cx} y={y + 1}
                        textAnchor="middle" dominantBaseline="central"
                        fill={color} fontSize={sz(6)}
                        fontFamily="'IBM Plex Mono', monospace" fontWeight={600}
                        style={{ pointerEvents: "none" }}
                      >
                        {rel === "invested" ? "INV" : rel === "impacted" ? "IMP" : "VUL"}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Column highlight lines */}
          {hoveredOrg && matrix.orgs.map((org, ci) => {
            if (org.uri !== hoveredOrg) return null;
            const cx = gridLeft + ci * COL_W + COL_W / 2;
            return (
              <line key="col-hl"
                x1={cx} y1={PAD.top} x2={cx} y2={PAD.top + data.risks.length * ROW_H}
                stroke={theme.text.primary} strokeWidth={1} opacity={0.06}
              />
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
        {selectedRisk ? (
          <div>
            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: RISK_COLORS[selectedRisk.riskType], letterSpacing: "0.08em", marginBottom: 4,
            }}>
              {(RISK_TYPE_LABELS[selectedRisk.riskType] || selectedRisk.riskType).toUpperCase()}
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
                  background: hoveredOrg === org.uri ? `${theme.text.primary}08` : "transparent",
                }}
                onMouseEnter={() => setHoveredOrg(org.uri)}
                onMouseLeave={() => setHoveredOrg(null)}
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
              LEGEND
            </div>
            {[
              { code: "VUL", label: "Vulnerable to risk", style: "solid" },
              { code: "IMP", label: "Impacted by macro factor", style: "solid" },
              { code: "INV", label: "Invested / financially exposed", style: "dashed" },
            ].map(item => (
              <div key={item.code} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <div style={{
                  width: 28, height: 28, borderRadius: "50%", display: "flex",
                  alignItems: "center", justifyContent: "center",
                  background: "#6B728022", border: `1px ${item.style === "dashed" ? "dashed" : "solid"} #6B728066`,
                  fontSize: sz(6), fontFamily: "'IBM Plex Mono', monospace",
                  color: "#6B7280", fontWeight: 600,
                }}>
                  {item.code}
                </div>
                <span style={{
                  fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                  color: theme.text.subtle,
                }}>
                  {item.label}
                </span>
              </div>
            ))}

            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginTop: 16, marginBottom: 8,
            }}>
              RISK TYPES
            </div>
            {Object.entries(RISK_TYPE_LABELS)
              .filter(([key]) => data.risks.some(r => r.riskType === key))
              .map(([key, label]) => (
                <div key={key} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: "50%",
                    background: (RISK_COLORS[key] || "#6B7280") + "55",
                    border: `1px solid ${RISK_COLORS[key] || "#6B7280"}`,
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
              marginTop: 16, padding: "8px 0",
              borderTop: `1px solid ${theme.border.default}`,
              fontSize: sz(8), fontFamily: "'IBM Plex Sans', sans-serif",
              color: theme.text.faint, lineHeight: 1.5,
            }}>
              Click a row to see risk details. Click a column header to navigate to that entity.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
