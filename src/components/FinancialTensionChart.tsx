import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme, LoadingState } from "@trustgraph/trustkit";
import { useFinancialTensionData } from "../hooks/useFinancialTensionData";
import type { OrgFinancials } from "../hooks/useFinancialTensionData";

const ROW_H = 44;
const ROW_GAP = 4;
const PAD_TOP = 60;
const PAD_BOTTOM = 50;
const LABEL_W = 200;
const GAP_LABEL_W = 100;
const PAD_X = 20;
const BAR_H = 28;

function formatUSD(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(0)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toFixed(0)}`;
}

function formatGap(n: number): string {
  const sign = n < 0 ? "\u2212" : "+";
  return `${sign}${formatUSD(Math.abs(n))}`;
}

interface FinancialTensionChartProps {
  onOrgSelect?: (orgUri: string) => void;
}

export function FinancialTensionChart({ onOrgSelect }: FinancialTensionChartProps) {
  const { theme, sz } = useTheme();
  const data = useFinancialTensionData();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerW, setContainerW] = useState(800);
  const [hoveredOrg, setHoveredOrg] = useState<string | null>(null);
  const [expandedOrg, setExpandedOrg] = useState<string | null>(null);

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

  const capexColor = "#EF4444";
  const revenueColor = "#10B981";
  const circularColor = "#F59E0B";

  const chart = useMemo(() => {
    if (data.orgs.length === 0) return null;

    const barAreaW = containerW - PAD_X * 2 - LABEL_W - GAP_LABEL_W;
    const halfW = Math.max(barAreaW / 2, 80);
    const centerX = PAD_X + LABEL_W + halfW;

    const maxVal = Math.max(
      ...data.orgs.map(o => Math.max(o.totalCapex, o.totalRevenue)),
      1,
    );
    const scale = (v: number) => (Math.sqrt(v) / Math.sqrt(maxVal)) * halfW;

    let totalH = PAD_TOP;
    const rowPositions: { org: OrgFinancials; y: number; detailY: number; detailH: number }[] = [];

    for (const org of data.orgs) {
      const y = totalH;
      const isExpanded = expandedOrg === org.orgUri;
      const detailH = isExpanded ? org.metrics.length * 22 + 12 : 0;
      rowPositions.push({ org, y, detailY: y + ROW_H, detailH });
      totalH += ROW_H + detailH + ROW_GAP;
    }
    totalH += PAD_BOTTOM;

    return { centerX, halfW, scale, svgH: totalH, rowPositions };
  }, [data.orgs, containerW, expandedOrg]);

  if (data.isLoading) return <LoadingState />;
  if (data.error) return <LoadingState variant="error" message={data.error} />;
  if (data.orgs.length === 0 || !chart) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100%", color: theme.text.hint, fontSize: sz(13), fontStyle: "italic",
      }}>
        No financial data found
      </div>
    );
  }

  return (
    <div ref={setRef} style={{ width: "100%", height: "100%", overflow: "auto", background: theme.surface.base }}>
      <svg width={containerW} height={chart.svgH} style={{ display: "block" }}>

        {/* Header labels */}
        <text
          x={chart.centerX - chart.halfW / 2} y={20}
          textAnchor="middle"
          fill={capexColor} fontSize={sz(9)}
          fontFamily="'IBM Plex Mono', monospace"
          style={{ letterSpacing: "0.08em" }}
        >
          CAPITAL EXPENDITURE
        </text>
        <text
          x={chart.centerX + chart.halfW / 2} y={20}
          textAnchor="middle"
          fill={revenueColor} fontSize={sz(9)}
          fontFamily="'IBM Plex Mono', monospace"
          style={{ letterSpacing: "0.08em" }}
        >
          REVENUE
        </text>
        <text
          x={chart.centerX} y={38}
          textAnchor="middle"
          fill={theme.text.hint} fontSize={sz(8)}
          fontFamily="'IBM Plex Mono', monospace"
        >
          {"← spending | earnings →"}
        </text>
        <text
          x={containerW - PAD_X - GAP_LABEL_W / 2} y={38}
          textAnchor="middle"
          fill={theme.text.hint} fontSize={sz(8)}
          fontFamily="'IBM Plex Mono', monospace"
        >
          GAP
        </text>

        {/* Center axis */}
        <line
          x1={chart.centerX} y1={PAD_TOP - 8}
          x2={chart.centerX} y2={chart.svgH - PAD_BOTTOM}
          stroke={theme.border.default} strokeWidth={1} opacity={0.4}
        />

        {/* Rows */}
        {chart.rowPositions.map(({ org, y, detailY, detailH }) => {
          const isHovered = hoveredOrg === org.orgUri;
          const isExpanded = expandedOrg === org.orgUri;
          const capexW = chart.scale(org.totalCapex);
          const revenueW = chart.scale(org.totalRevenue);
          const circularW = org.totalCircular > 0 ? chart.scale(org.totalCircular) : 0;
          const barY = y + (ROW_H - BAR_H) / 2;

          return (
            <g key={org.orgUri}>
              {/* Row hover background */}
              {isHovered && (
                <rect x={0} y={y} width={containerW} height={ROW_H + detailH}
                  fill={theme.text.primary} opacity={0.03} />
              )}

              {/* Clickable row area */}
              <rect x={0} y={y} width={containerW} height={ROW_H}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoveredOrg(org.orgUri)}
                onMouseLeave={() => setHoveredOrg(null)}
                onClick={() => setExpandedOrg(prev => prev === org.orgUri ? null : org.orgUri)}
              />

              {/* Org label */}
              <text
                x={PAD_X + LABEL_W - 12} y={y + ROW_H / 2}
                textAnchor="end" dominantBaseline="central"
                fill={isHovered ? theme.text.primary : theme.text.secondary}
                fontSize={sz(11)}
                fontFamily="'IBM Plex Sans', sans-serif"
                fontWeight={isHovered || isExpanded ? 600 : 400}
                style={{ cursor: onOrgSelect ? "pointer" : "default" }}
                onClick={(e) => {
                  if (onOrgSelect) { e.stopPropagation(); onOrgSelect(org.orgUri); }
                }}
              >
                {org.orgLabel.length > 30 ? org.orgLabel.slice(0, 28) + "\u2026" : org.orgLabel}
              </text>

              {/* CapEx bar (grows left from center) */}
              {org.totalCapex > 0 && (
                <rect
                  x={chart.centerX - capexW} y={barY}
                  width={capexW} height={BAR_H} rx={4}
                  fill={capexColor + (isHovered ? "50" : "30")}
                  stroke={capexColor + "55"}
                  strokeWidth={1}
                  style={{ pointerEvents: "none" }}
                />
              )}

              {/* CapEx amount inside bar */}
              {capexW > 65 && (
                <text
                  x={chart.centerX - capexW + 10} y={y + ROW_H / 2}
                  dominantBaseline="central"
                  fill={capexColor} fontSize={sz(9)}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ pointerEvents: "none" }}
                >
                  {formatUSD(org.totalCapex)}
                </text>
              )}

              {/* Circular deals overlay on capex */}
              {circularW > 0 && (
                <rect
                  x={chart.centerX - circularW} y={barY}
                  width={circularW} height={BAR_H} rx={4}
                  fill={circularColor + "20"}
                  stroke={circularColor + "44"}
                  strokeWidth={1}
                  strokeDasharray="4 3"
                  style={{ pointerEvents: "none" }}
                />
              )}

              {/* Revenue bar (grows right from center) */}
              {org.totalRevenue > 0 && (
                <rect
                  x={chart.centerX} y={barY}
                  width={revenueW} height={BAR_H} rx={4}
                  fill={revenueColor + (isHovered ? "50" : "30")}
                  stroke={revenueColor + "55"}
                  strokeWidth={1}
                  style={{ pointerEvents: "none" }}
                />
              )}

              {/* Revenue amount inside bar */}
              {revenueW > 65 && (
                <text
                  x={chart.centerX + revenueW - 10} y={y + ROW_H / 2}
                  textAnchor="end" dominantBaseline="central"
                  fill={revenueColor} fontSize={sz(9)}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ pointerEvents: "none" }}
                >
                  {formatUSD(org.totalRevenue)}
                </text>
              )}

              {/* Gap label */}
              <text
                x={containerW - PAD_X - 8} y={y + ROW_H / 2}
                textAnchor="end" dominantBaseline="central"
                fill={org.gap < 0 ? capexColor : revenueColor}
                fontSize={sz(10)}
                fontFamily="'IBM Plex Mono', monospace"
                fontWeight={600}
                opacity={isHovered ? 1 : 0.7}
                style={{ pointerEvents: "none" }}
              >
                {formatGap(org.gap)}
              </text>

              {/* Expanded detail: individual metrics */}
              {isExpanded && org.metrics.map((m, mi) => {
                const my = detailY + 6 + mi * 22;
                const mColor = m.type === "capex" ? capexColor
                  : m.type === "revenue" ? revenueColor
                  : m.type === "circular" ? circularColor
                  : theme.text.hint;
                return (
                  <g key={m.uri}>
                    <circle cx={PAD_X + 20} cy={my + 8} r={3}
                      fill={mColor + "66"} stroke={mColor} strokeWidth={1} />
                    <text
                      x={PAD_X + 30} y={my + 8}
                      dominantBaseline="central"
                      fill={theme.text.subtle} fontSize={sz(9)}
                      fontFamily="'IBM Plex Sans', sans-serif"
                    >
                      {m.label.length > 55 ? m.label.slice(0, 53) + "\u2026" : m.label}
                    </text>
                    <text
                      x={containerW - PAD_X - 8} y={my + 8}
                      textAnchor="end" dominantBaseline="central"
                      fill={mColor} fontSize={sz(9)}
                      fontFamily="'IBM Plex Mono', monospace"
                    >
                      {formatUSD(m.amountUSD)}
                      {m.fiscalPeriod ? ` (${m.fiscalPeriod})` : ""}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* Legend */}
        <g transform={`translate(${PAD_X}, ${chart.svgH - PAD_BOTTOM + 14})`}>
          <rect x={0} y={0} width={10} height={10} rx={2} fill={capexColor + "50"} />
          <text x={14} y={9} fill={theme.text.hint} fontSize={sz(8)}
            fontFamily="'IBM Plex Mono', monospace">
            CapEx / Commitments
          </text>
          <rect x={150} y={0} width={10} height={10} rx={2} fill={revenueColor + "50"} />
          <text x={164} y={9} fill={theme.text.hint} fontSize={sz(8)}
            fontFamily="'IBM Plex Mono', monospace">
            Revenue
          </text>
          <rect x={260} y={0} width={10} height={10} rx={2}
            fill={circularColor + "30"} stroke={circularColor + "44"}
            strokeWidth={1} strokeDasharray="4 3" />
          <text x={274} y={9} fill={theme.text.hint} fontSize={sz(8)}
            fontFamily="'IBM Plex Mono', monospace">
            Circular Deals
          </text>
          <text x={400} y={9} fill={theme.text.faint} fontSize={sz(8)}
            fontFamily="'IBM Plex Mono', monospace">
            Click row to expand details
          </text>
        </g>
      </svg>
    </div>
  );
}
