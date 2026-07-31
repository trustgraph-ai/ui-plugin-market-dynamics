import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme, LoadingState } from "@trustgraph/trustkit";
import { useVentureFlowData } from "../hooks/useVentureFlowData";
import type { VentureDeal } from "../hooks/useVentureFlowData";

const PAD = { top: 70, bottom: 40 };
const NODE_H = 36;
const NODE_GAP = 12;
const COL_W = 200;
const LANE_GAP = 120;
const NODE_RX = 6;
const PANEL_W = 260;

function formatUSD(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toFixed(0)}`;
}

const VENTURE_COLOR = "#10B981";
const CIRCULAR_COLOR = "#F59E0B";
const HARDWARE_COLOR = "#EF4444";
const FUNDING_COLOR = "#8B5CF6";

interface VentureFlowProps {
  onEntitySelect?: (uri: string) => void;
}

export function VentureFlow({ onEntitySelect }: VentureFlowProps) {
  const { theme, sz } = useTheme();
  const data = useVentureFlowData();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerW, setContainerW] = useState(1000);
  const [hovered, setHovered] = useState<string | null>(null);
  const [selectedDeal, setSelectedDeal] = useState<VentureDeal | null>(null);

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

  const layout = useMemo(() => {
    if (data.deals.length === 0) return null;

    const investorSet = new Map<string, { label: string; dealCount: number; totalUSD: number }>();
    const recipientSet = new Map<string, { label: string; dealCount: number; totalUSD: number }>();

    for (const deal of data.deals) {
      for (const inv of deal.investors) {
        const existing = investorSet.get(inv.uri);
        if (existing) { existing.dealCount++; existing.totalUSD += deal.amountUSD; }
        else investorSet.set(inv.uri, { label: inv.label, dealCount: 1, totalUSD: deal.amountUSD });
      }
      if (deal.ownerUri) {
        const existing = recipientSet.get(deal.ownerUri);
        if (existing) { existing.dealCount++; existing.totalUSD += deal.amountUSD; }
        else recipientSet.set(deal.ownerUri, { label: deal.ownerLabel, dealCount: 1, totalUSD: deal.amountUSD });
      }
    }

    for (const fl of data.fundingLinks) {
      if (!investorSet.has(fl.fromUri)) {
        investorSet.set(fl.fromUri, { label: fl.fromLabel, dealCount: 1, totalUSD: 0 });
      }
    }

    const investors = [...investorSet.entries()]
      .sort((a, b) => b[1].totalUSD - a[1].totalUSD)
      .map(([uri, info], i) => ({ uri, ...info, y: PAD.top + i * (NODE_H + NODE_GAP) + NODE_H / 2 }));

    const deals = data.deals.map((d, i) => ({
      deal: d,
      y: PAD.top + i * (NODE_H + NODE_GAP) + NODE_H / 2,
    }));

    const recipients = [...recipientSet.entries()]
      .sort((a, b) => b[1].totalUSD - a[1].totalUSD)
      .map(([uri, info], i) => ({ uri, ...info, y: PAD.top + i * (NODE_H + NODE_GAP) + NODE_H / 2 }));

    const maxRows = Math.max(investors.length, deals.length, recipients.length);
    const svgH = PAD.top + maxRows * (NODE_H + NODE_GAP) + PAD.bottom;

    const svgW = containerW - PANEL_W;
    const totalContentW = COL_W * 3 + LANE_GAP * 2;
    const offsetX = Math.max((svgW - totalContentW) / 2, 20);

    const col1X = offsetX;
    const col2X = offsetX + COL_W + LANE_GAP;
    const col3X = offsetX + (COL_W + LANE_GAP) * 2;

    return { investors, deals, recipients, svgH, svgW, col1X, col2X, col3X };
  }, [data.deals, data.fundingLinks, containerW]);

  if (data.isLoading) return <LoadingState />;
  if (data.error) return <LoadingState variant="error" message={data.error} />;
  if (data.deals.length === 0 || !layout) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100%", color: theme.text.hint, fontSize: sz(13), fontStyle: "italic",
      }}>
        No venture flow data found
      </div>
    );
  }

  const isRelated = (uri: string) => {
    if (!hovered) return false;
    if (uri === hovered) return true;
    const hovDeal = data.deals.find(d => d.uri === hovered);
    if (hovDeal) return hovDeal.ownerUri === uri || hovDeal.investors.some(i => i.uri === uri);
    const dealsForInv = data.deals.filter(d => d.investors.some(i => i.uri === hovered));
    if (dealsForInv.length > 0) return dealsForInv.some(d => d.uri === uri || d.ownerUri === uri);
    const dealsForRecip = data.deals.filter(d => d.ownerUri === hovered);
    if (dealsForRecip.length > 0) return dealsForRecip.some(d => d.uri === uri || d.investors.some(i => i.uri === uri));
    return false;
  };

  const bandW = (amount: number) => {
    const maxAmt = Math.max(...data.deals.map(d => d.amountUSD), 1);
    return 1 + (Math.sqrt(amount) / Math.sqrt(maxAmt)) * 4;
  };

  return (
    <div style={{ width: "100%", height: "100%", overflow: "hidden", background: theme.surface.base, display: "flex" }}>
      <div ref={setRef} style={{ flex: 1, overflow: "auto" }}>
        <svg width={layout.svgW} height={layout.svgH} style={{ display: "block" }}>

          {/* Title */}
          <text
            x={layout.svgW / 2} y={24}
            textAnchor="middle" fill={theme.text.primary} fontSize={sz(14)}
            fontFamily="'IBM Plex Sans', sans-serif" fontWeight={600}
          >
            Venture Capital Flow
          </text>
          <text
            x={layout.svgW / 2} y={42}
            textAnchor="middle" fill={theme.text.hint} fontSize={sz(9)}
            fontFamily="'IBM Plex Mono', monospace"
          >
            {formatUSD(data.totalVenture)} venture · {formatUSD(data.totalCircular)} circular · {data.deals.length} deals
          </text>

          {/* Column headers */}
          {[
            { x: layout.col1X + COL_W / 2, label: "INVESTORS", color: FUNDING_COLOR },
            { x: layout.col2X + COL_W / 2, label: "DEALS", color: theme.text.hint },
            { x: layout.col3X + COL_W / 2, label: "RECIPIENTS", color: VENTURE_COLOR },
          ].map(h => (
            <text key={h.label}
              x={h.x} y={PAD.top - 16}
              textAnchor="middle" fill={h.color} fontSize={sz(8)}
              fontFamily="'IBM Plex Mono', monospace"
              style={{ letterSpacing: "0.1em" }}
            >
              {h.label}
            </text>
          ))}

          {/* Investor → Deal links */}
          {layout.deals.map(({ deal, y: dealY }) =>
            deal.investors.map(inv => {
              const invNode = layout.investors.find(i => i.uri === inv.uri);
              if (!invNode) return null;
              const color = deal.isCircular ? CIRCULAR_COLOR : FUNDING_COLOR;
              const active = isRelated(deal.uri) || isRelated(inv.uri);
              const x1 = layout.col1X + COL_W;
              const x2 = layout.col2X;
              const midX = (x1 + x2) / 2;
              return (
                <path key={`${inv.uri}-${deal.uri}`}
                  d={`M ${x1} ${invNode.y} C ${midX} ${invNode.y}, ${midX} ${dealY}, ${x2} ${dealY}`}
                  fill="none" stroke={color}
                  strokeWidth={bandW(deal.amountUSD)}
                  opacity={active ? 0.5 : 0.15}
                  style={{ transition: "opacity 0.2s" }}
                />
              );
            })
          )}

          {/* Deal → Recipient links */}
          {layout.deals.map(({ deal, y: dealY }) => {
            const recipNode = layout.recipients.find(r => r.uri === deal.ownerUri);
            if (!recipNode) return null;
            const color = deal.isCircular ? CIRCULAR_COLOR : VENTURE_COLOR;
            const active = isRelated(deal.uri) || isRelated(deal.ownerUri);
            const x1 = layout.col2X + COL_W;
            const x2 = layout.col3X;
            const midX = (x1 + x2) / 2;
            return (
              <path key={`${deal.uri}-recv`}
                d={`M ${x1} ${dealY} C ${midX} ${dealY}, ${midX} ${recipNode.y}, ${x2} ${recipNode.y}`}
                fill="none" stroke={color}
                strokeWidth={bandW(deal.amountUSD)}
                opacity={active ? 0.5 : 0.15}
                style={{ transition: "opacity 0.2s" }}
              />
            );
          })}

          {/* Hardware buy-back arrows (circular loops) */}
          {data.hardwareLinks.map(hl => {
            const buyer = layout.recipients.find(r => r.uri === hl.buyerUri);
            const vendor = layout.investors.find(i => i.uri === hl.vendorUri);
            if (!buyer || !vendor) return null;
            const active = isRelated(hl.buyerUri) || isRelated(hl.vendorUri);
            const loopY = Math.max(buyer.y, vendor.y) + NODE_H + 8;
            const x1 = layout.col3X + COL_W / 2;
            const x2 = layout.col1X + COL_W / 2;
            return (
              <g key={`hw-${hl.buyerUri}-${hl.vendorUri}`}>
                <path
                  d={`M ${x1} ${buyer.y + NODE_H / 2} Q ${x1 + 30} ${loopY + 20}, ${(x1 + x2) / 2} ${loopY + 20} Q ${x2 - 30} ${loopY + 20}, ${x2} ${vendor.y + NODE_H / 2}`}
                  fill="none" stroke={HARDWARE_COLOR}
                  strokeWidth={1.5} strokeDasharray="6 4"
                  opacity={active ? 0.6 : 0.15}
                  markerEnd="none"
                  style={{ transition: "opacity 0.2s" }}
                />
                {active && (
                  <text
                    x={(x1 + x2) / 2} y={loopY + 16}
                    textAnchor="middle" fill={HARDWARE_COLOR} fontSize={sz(7)}
                    fontFamily="'IBM Plex Mono', monospace" opacity={0.7}
                  >
                    buys hardware back
                  </text>
                )}
              </g>
            );
          })}

          {/* Investor nodes */}
          {layout.investors.map(inv => {
            const active = isRelated(inv.uri);
            return (
              <g key={inv.uri}>
                <rect
                  x={layout.col1X} y={inv.y - NODE_H / 2}
                  width={COL_W} height={NODE_H} rx={NODE_RX}
                  fill={`${FUNDING_COLOR}${active ? "22" : "0d"}`}
                  stroke={FUNDING_COLOR} strokeWidth={active ? 1.5 : 0.8}
                  opacity={active ? 1 : 0.6}
                  style={{ cursor: "pointer", transition: "all 0.15s" }}
                  onMouseEnter={() => setHovered(inv.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onEntitySelect?.(inv.uri)}
                />
                <text
                  x={layout.col1X + 10} y={inv.y - 3}
                  fill={active ? theme.text.primary : theme.text.secondary}
                  fontSize={sz(9)} fontWeight={active ? 600 : 400}
                  fontFamily="'IBM Plex Sans', sans-serif"
                  style={{ pointerEvents: "none" }}
                >
                  {inv.label.length > 24 ? inv.label.slice(0, 22) + "\u2026" : inv.label}
                </text>
                {inv.totalUSD > 0 && (
                  <text
                    x={layout.col1X + 10} y={inv.y + 10}
                    fill={FUNDING_COLOR} fontSize={sz(7)} opacity={0.7}
                    fontFamily="'IBM Plex Mono', monospace"
                    style={{ pointerEvents: "none" }}
                  >
                    {formatUSD(inv.totalUSD)} · {inv.dealCount} deal{inv.dealCount > 1 ? "s" : ""}
                  </text>
                )}
              </g>
            );
          })}

          {/* Deal nodes */}
          {layout.deals.map(({ deal, y }) => {
            const active = isRelated(deal.uri);
            const isSel = selectedDeal?.uri === deal.uri;
            const color = deal.isCircular ? CIRCULAR_COLOR : VENTURE_COLOR;
            return (
              <g key={deal.uri}>
                <rect
                  x={layout.col2X} y={y - NODE_H / 2}
                  width={COL_W} height={NODE_H} rx={NODE_RX}
                  fill={`${color}${active || isSel ? "22" : "0d"}`}
                  stroke={color} strokeWidth={isSel ? 2 : active ? 1.5 : 0.8}
                  opacity={active || isSel ? 1 : 0.6}
                  style={{ cursor: "pointer", transition: "all 0.15s" }}
                  onMouseEnter={() => setHovered(deal.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setSelectedDeal(prev => prev?.uri === deal.uri ? null : deal)}
                />
                <text
                  x={layout.col2X + 10} y={y - 3}
                  fill={active || isSel ? theme.text.primary : theme.text.secondary}
                  fontSize={sz(8)} fontWeight={active || isSel ? 600 : 400}
                  fontFamily="'IBM Plex Sans', sans-serif"
                  style={{ pointerEvents: "none" }}
                >
                  {deal.label.length > 26 ? deal.label.slice(0, 24) + "\u2026" : deal.label}
                </text>
                <text
                  x={layout.col2X + 10} y={y + 10}
                  fill={color} fontSize={sz(7)} opacity={0.8}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ pointerEvents: "none" }}
                >
                  {formatUSD(deal.amountUSD)}
                  {deal.isCircular ? " · CIRCULAR" : ""}
                </text>
              </g>
            );
          })}

          {/* Recipient nodes */}
          {layout.recipients.map(rec => {
            const active = isRelated(rec.uri);
            return (
              <g key={rec.uri}>
                <rect
                  x={layout.col3X} y={rec.y - NODE_H / 2}
                  width={COL_W} height={NODE_H} rx={NODE_RX}
                  fill={`${VENTURE_COLOR}${active ? "22" : "0d"}`}
                  stroke={VENTURE_COLOR} strokeWidth={active ? 1.5 : 0.8}
                  opacity={active ? 1 : 0.6}
                  style={{ cursor: "pointer", transition: "all 0.15s" }}
                  onMouseEnter={() => setHovered(rec.uri)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onEntitySelect?.(rec.uri)}
                />
                <text
                  x={layout.col3X + 10} y={rec.y - 3}
                  fill={active ? theme.text.primary : theme.text.secondary}
                  fontSize={sz(9)} fontWeight={active ? 600 : 400}
                  fontFamily="'IBM Plex Sans', sans-serif"
                  style={{ pointerEvents: "none" }}
                >
                  {rec.label.length > 24 ? rec.label.slice(0, 22) + "\u2026" : rec.label}
                </text>
                <text
                  x={layout.col3X + 10} y={rec.y + 10}
                  fill={VENTURE_COLOR} fontSize={sz(7)} opacity={0.7}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ pointerEvents: "none" }}
                >
                  {formatUSD(rec.totalUSD)} · {rec.dealCount} deal{rec.dealCount > 1 ? "s" : ""}
                </text>
              </g>
            );
          })}

        </svg>
      </div>

      {/* Side panel */}
      <div style={{
        width: PANEL_W,
        flexShrink: 0,
        borderLeft: `1px solid ${theme.border.default}`,
        overflowY: "auto",
        padding: "16px 14px",
        background: theme.surface.overlay,
      }}>
        {selectedDeal ? (
          <div>
            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: selectedDeal.isCircular ? CIRCULAR_COLOR : VENTURE_COLOR,
              letterSpacing: "0.08em", marginBottom: 4,
            }}>
              {selectedDeal.isCircular ? "CIRCULAR DEAL" : "VENTURE INVESTMENT"}
            </div>
            <div style={{
              fontSize: sz(12), fontFamily: "'IBM Plex Sans', sans-serif",
              color: theme.text.primary, fontWeight: 600, marginBottom: 8,
              cursor: onEntitySelect ? "pointer" : "default",
            }}
              onClick={() => onEntitySelect?.(selectedDeal.uri)}
            >
              {selectedDeal.label}
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              <div style={{
                flex: 1, padding: "8px 10px", borderRadius: 6,
                background: `${VENTURE_COLOR}08`, border: `1px solid ${VENTURE_COLOR}22`,
              }}>
                <div style={{ fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace", color: theme.text.hint, marginBottom: 3 }}>
                  AMOUNT
                </div>
                <div style={{ fontSize: sz(16), fontFamily: "'IBM Plex Mono', monospace", color: VENTURE_COLOR, fontWeight: 600 }}>
                  {formatUSD(selectedDeal.amountUSD)}
                </div>
              </div>
              {selectedDeal.fiscalPeriod && (
                <div style={{
                  flex: 1, padding: "8px 10px", borderRadius: 6,
                  background: `${theme.text.primary}04`, border: `1px solid ${theme.border.default}`,
                }}>
                  <div style={{ fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace", color: theme.text.hint, marginBottom: 3 }}>
                    PERIOD
                  </div>
                  <div style={{ fontSize: sz(14), fontFamily: "'IBM Plex Mono', monospace", color: theme.text.primary, fontWeight: 600 }}>
                    {selectedDeal.fiscalPeriod}
                  </div>
                </div>
              )}
            </div>

            <div style={{
              fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 6,
            }}>
              RECIPIENT
            </div>
            <div
              style={{
                padding: "6px 8px", marginBottom: 12, borderRadius: 4,
                cursor: "pointer", fontSize: sz(10),
                fontFamily: "'IBM Plex Sans', sans-serif",
                color: theme.text.primary,
              }}
              onClick={() => onEntitySelect?.(selectedDeal.ownerUri)}
            >
              {selectedDeal.ownerLabel}
            </div>

            {selectedDeal.investors.length > 0 && (
              <>
                <div style={{
                  fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
                  color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 6,
                }}>
                  INVESTORS ({selectedDeal.investors.length})
                </div>
                {selectedDeal.investors.map(inv => (
                  <div
                    key={inv.uri}
                    style={{
                      padding: "5px 8px", marginBottom: 2, borderRadius: 4,
                      cursor: "pointer",
                      fontSize: sz(9), fontFamily: "'IBM Plex Sans', sans-serif",
                      color: theme.text.secondary,
                    }}
                    onClick={() => onEntitySelect?.(inv.uri)}
                  >
                    {inv.label}
                  </div>
                ))}
              </>
            )}

            {selectedDeal.isCircular && (
              <div style={{
                marginTop: 12, padding: "8px 10px", borderRadius: 6,
                background: `${CIRCULAR_COLOR}08`, border: `1px solid ${CIRCULAR_COLOR}22`,
                fontSize: sz(8), fontFamily: "'IBM Plex Sans', sans-serif",
                color: CIRCULAR_COLOR, lineHeight: 1.5,
              }}>
                Circular: investor funds recipient, recipient buys hardware back from investor
              </div>
            )}

            {onEntitySelect && (
              <button
                onClick={() => onEntitySelect(selectedDeal.uri)}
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
            <div style={{
              fontSize: sz(9), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 12,
            }}>
              FLOW SUMMARY
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              <div style={{
                flex: 1, padding: "8px 10px", borderRadius: 6,
                background: `${VENTURE_COLOR}08`, border: `1px solid ${VENTURE_COLOR}22`,
              }}>
                <div style={{ fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace", color: theme.text.hint, marginBottom: 3 }}>
                  VENTURE
                </div>
                <div style={{ fontSize: sz(14), fontFamily: "'IBM Plex Mono', monospace", color: VENTURE_COLOR, fontWeight: 600 }}>
                  {formatUSD(data.totalVenture)}
                </div>
              </div>
              <div style={{
                flex: 1, padding: "8px 10px", borderRadius: 6,
                background: `${CIRCULAR_COLOR}08`, border: `1px solid ${CIRCULAR_COLOR}22`,
              }}>
                <div style={{ fontSize: sz(7), fontFamily: "'IBM Plex Mono', monospace", color: theme.text.hint, marginBottom: 3 }}>
                  CIRCULAR
                </div>
                <div style={{ fontSize: sz(14), fontFamily: "'IBM Plex Mono', monospace", color: CIRCULAR_COLOR, fontWeight: 600 }}>
                  {formatUSD(data.totalCircular)}
                </div>
              </div>
            </div>

            {/* Legend */}
            <div style={{
              fontSize: sz(8), fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint, letterSpacing: "0.08em", marginBottom: 8,
            }}>
              LEGEND
            </div>
            {[
              { color: FUNDING_COLOR, label: "Investor flow", style: "solid" },
              { color: VENTURE_COLOR, label: "Venture investment", style: "solid" },
              { color: CIRCULAR_COLOR, label: "Circular deal", style: "solid" },
              { color: HARDWARE_COLOR, label: "Hardware buy-back loop", style: "dashed" },
            ].map(item => (
              <div key={item.label} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <div style={{
                  width: 20, height: 2,
                  background: item.style === "dashed" ? "transparent" : item.color,
                  borderTop: item.style === "dashed" ? `2px dashed ${item.color}` : "none",
                  flexShrink: 0,
                }} />
                <span style={{
                  fontSize: sz(8), fontFamily: "'IBM Plex Sans', sans-serif",
                  color: theme.text.subtle,
                }}>
                  {item.label}
                </span>
              </div>
            ))}

            <div style={{
              marginTop: 16, padding: "8px 0",
              borderTop: `1px solid ${theme.border.default}`,
              fontSize: sz(8), fontFamily: "'IBM Plex Sans', sans-serif",
              color: theme.text.faint, lineHeight: 1.5,
            }}>
              Hover to trace flows. Click deals for details. Click investors or recipients to navigate to graph.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
