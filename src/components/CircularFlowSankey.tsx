import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme, LoadingState } from "@trustgraph/trustkit";
import { useCircularFlowData } from "../hooks/useCircularFlowData";
import type { MoneyFlow, FlowType } from "../hooks/useCircularFlowData";

const PAD_TOP = 60;
const PAD_BOTTOM = 30;
const PAD_X = 150;
const NODE_W = 18;
const NODE_GAP = 8;
const LABEL_PAD = 8;

const COL_HEADERS = ["CAPITAL PROVIDERS", "RECIPIENTS", "HARDWARE VENDORS"];

interface LayoutNode {
  id: string;
  uri: string;
  label: string;
  col: number;
  x: number;
  y: number;
  height: number;
  flowCount: number;
  isCircular: boolean;
  color: string;
}

interface LayoutLink {
  sourceId: string;
  targetId: string;
  y0: number;
  y1: number;
  height: number;
  type: FlowType;
  isCircular: boolean;
  sourceLabel: string;
  targetLabel: string;
}

function nodeKey(col: number, uri: string) { return `${col}:${uri}`; }

export function CircularFlowSankey() {
  const { theme, sz } = useTheme();
  const data = useCircularFlowData();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState({ w: 800, h: 500 });
  const [hoveredLink, setHoveredLink] = useState<number | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const setRef = useCallback((el: HTMLDivElement | null) => {
    containerRef.current = el;
    if (el) setContainerSize({ w: el.clientWidth, h: el.clientHeight });
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setContainerSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const investColor = "#60A5FA";
  const fundsColor = "#818CF8";
  const buysColor = "#F59E0B";
  const circularColor = "#EF4444";

  const flowColor = (type: FlowType, circular: boolean) => {
    if (circular) return circularColor;
    if (type === "funds") return fundsColor;
    if (type === "invests") return investColor;
    return buysColor;
  };

  const { nodes, links, colPositions } = useMemo(() => {
    if (data.flows.length === 0) return { nodes: [], links: [], colPositions: [0, 0, 0] };

    const availW = containerSize.w - PAD_X * 2 - NODE_W;
    const colSpacing = availW / 2;
    const colX = [PAD_X, PAD_X + colSpacing, PAD_X + colSpacing * 2];

    // Assign flows to columns
    // funds/invests: col 0 → col 1
    // buys: col 1 → col 2
    const nodeFlowCount = new Map<string, number>();
    const inc = (id: string) => nodeFlowCount.set(id, (nodeFlowCount.get(id) || 0) + 1);

    const sankeyFlows: { sourceKey: string; targetKey: string; flow: MoneyFlow; isCircular: boolean }[] = [];

    for (const f of data.flows) {
      if (f.type === "funds" || f.type === "invests") {
        const sk = nodeKey(0, f.source);
        const tk = nodeKey(1, f.target);
        const isCirc = data.circularEntities.has(f.source);
        sankeyFlows.push({ sourceKey: sk, targetKey: tk, flow: f, isCircular: isCirc });
        inc(sk);
        inc(tk);
      } else {
        const sk = nodeKey(1, f.source);
        const tk = nodeKey(2, f.target);
        const isCirc = data.circularEntities.has(f.target);
        sankeyFlows.push({ sourceKey: sk, targetKey: tk, flow: f, isCircular: isCirc });
        inc(sk);
        inc(tk);
      }
    }

    // Build unique nodes per column
    const nodeMap = new Map<string, { uri: string; label: string; col: number }>();
    for (const sf of sankeyFlows) {
      if (!nodeMap.has(sf.sourceKey)) {
        const col = parseInt(sf.sourceKey.split(":")[0]);
        const f = sf.flow;
        const uri = col === 0 ? f.source : f.source;
        const label = col === 0 ? f.sourceLabel : f.sourceLabel;
        nodeMap.set(sf.sourceKey, { uri, label, col });
      }
      if (!nodeMap.has(sf.targetKey)) {
        const col = parseInt(sf.targetKey.split(":")[0]);
        const f = sf.flow;
        const uri = col === 1 ? f.target : f.target;
        const label = col === 1 ? f.targetLabel : f.targetLabel;
        nodeMap.set(sf.targetKey, { uri, label, col });
      }
    }

    // Group by column and sort by flow count
    const columns: string[][] = [[], [], []];
    for (const [key, info] of nodeMap) {
      columns[info.col].push(key);
    }
    for (const col of columns) {
      col.sort((a, b) => (nodeFlowCount.get(b) || 0) - (nodeFlowCount.get(a) || 0));
    }

    // Calculate node positions
    const availH = containerSize.h - PAD_TOP - PAD_BOTTOM;
    const totalFlows = sankeyFlows.length;
    const linkH = Math.max(Math.min(availH / (totalFlows * 0.8), 24), 6);

    const layoutNodes = new Map<string, LayoutNode>();

    for (let c = 0; c < 3; c++) {
      const col = columns[c];
      const totalNodeFlows = col.reduce((s, k) => s + (nodeFlowCount.get(k) || 1), 0);
      const totalNodeHeight = totalNodeFlows * linkH;
      const totalGap = Math.max(0, col.length - 1) * NODE_GAP;
      const scale = totalNodeHeight + totalGap > availH
        ? (availH - totalGap) / totalNodeHeight
        : 1;

      let y = PAD_TOP;
      for (const key of col) {
        const info = nodeMap.get(key)!;
        const fc = nodeFlowCount.get(key) || 1;
        const height = fc * linkH * scale;
        const isCirc = data.circularEntities.has(info.uri);

        layoutNodes.set(key, {
          id: key,
          uri: info.uri,
          label: info.label,
          col: c,
          x: colX[c],
          y,
          height,
          flowCount: fc,
          isCircular: isCirc,
          color: isCirc ? circularColor : (c === 0 ? investColor : c === 2 ? buysColor : theme.text.secondary),
        });

        y += height + NODE_GAP;
      }
    }

    // Calculate link positions (track y-offsets on each node)
    const nodeOutOffset = new Map<string, number>();
    const nodeInOffset = new Map<string, number>();

    // Sort links: circular first, then by target position
    const sortedFlows = [...sankeyFlows].sort((a, b) => {
      if (a.isCircular !== b.isCircular) return a.isCircular ? -1 : 1;
      const aTarget = layoutNodes.get(a.targetKey);
      const bTarget = layoutNodes.get(b.targetKey);
      return (aTarget?.y || 0) - (bTarget?.y || 0);
    });

    const layoutLinks: LayoutLink[] = [];
    for (const sf of sortedFlows) {
      const source = layoutNodes.get(sf.sourceKey);
      const target = layoutNodes.get(sf.targetKey);
      if (!source || !target) continue;

      const outOff = nodeOutOffset.get(sf.sourceKey) || 0;
      const inOff = nodeInOffset.get(sf.targetKey) || 0;
      const h = source.height / source.flowCount;

      layoutLinks.push({
        sourceId: sf.sourceKey,
        targetId: sf.targetKey,
        y0: source.y + outOff,
        y1: target.y + inOff,
        height: h,
        type: sf.flow.type,
        isCircular: sf.isCircular,
        sourceLabel: sf.flow.sourceLabel,
        targetLabel: sf.flow.targetLabel,
      });

      nodeOutOffset.set(sf.sourceKey, outOff + h);
      nodeInOffset.set(sf.targetKey, inOff + h);
    }

    return {
      nodes: [...layoutNodes.values()],
      links: layoutLinks,
      colPositions: colX,
    };
  }, [data.flows, data.circularEntities, containerSize, theme.text.secondary]);

  if (data.isLoading) return <LoadingState />;
  if (data.error) return <LoadingState variant="error" message={data.error} />;
  if (data.flows.length === 0) {
    return (
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "center",
        height: "100%", color: theme.text.hint, fontSize: sz(13), fontStyle: "italic",
      }}>
        No capital flow data found
      </div>
    );
  }

  const isLinkHighlighted = (li: number, link: LayoutLink) => {
    if (hoveredLink === li) return true;
    if (hoveredNode && (link.sourceId === hoveredNode || link.targetId === hoveredNode)) return true;
    return false;
  };

  return (
    <div ref={setRef} style={{ width: "100%", height: "100%", overflow: "auto", background: theme.surface.base }}>
      <svg width={containerSize.w} height={containerSize.h} style={{ display: "block", overflow: "visible" }}>

        {/* Column headers */}
        {colPositions.map((x, i) => (
          <text key={`hdr-${i}`}
            x={x + NODE_W / 2} y={22}
            textAnchor="middle"
            fill={i === 0 ? investColor : i === 2 ? buysColor : theme.text.faint}
            fontSize={sz(9)}
            fontFamily="'IBM Plex Mono', monospace"
            style={{ letterSpacing: "0.08em" }}
          >
            {COL_HEADERS[i]}
          </text>
        ))}

        {/* Column separators */}
        {[1, 2].map(i => {
          const x = (colPositions[i - 1] + NODE_W + colPositions[i]) / 2;
          return (
            <line key={`sep-${i}`}
              x1={x} y1={PAD_TOP - 10} x2={x} y2={containerSize.h - PAD_BOTTOM + 10}
              stroke={theme.border.subtle} strokeWidth={1}
              strokeDasharray="3 5" opacity={0.2}
            />
          );
        })}

        {/* Links */}
        {links.map((link, i) => {
          const highlighted = isLinkHighlighted(i, link);
          const color = flowColor(link.type, link.isCircular);
          const x1 = colPositions[parseInt(link.sourceId[0])] + NODE_W;
          const x2 = colPositions[parseInt(link.targetId[0])];
          const cx = (x1 + x2) / 2;

          return (
            <g key={`link-${i}`}>
              <path
                d={[
                  `M ${x1} ${link.y0}`,
                  `C ${cx} ${link.y0}, ${cx} ${link.y1}, ${x2} ${link.y1}`,
                  `L ${x2} ${link.y1 + link.height}`,
                  `C ${cx} ${link.y1 + link.height}, ${cx} ${link.y0 + link.height}, ${x1} ${link.y0 + link.height}`,
                  "Z",
                ].join(" ")}
                fill={color}
                opacity={highlighted ? 0.5 : 0.15}
                stroke={highlighted ? color : "none"}
                strokeWidth={0.5}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoveredLink(i)}
                onMouseLeave={() => setHoveredLink(null)}
              />
              {highlighted && (
                <text
                  x={cx} y={(link.y0 + link.y1) / 2 + link.height / 2}
                  textAnchor="middle" dominantBaseline="central"
                  fill={theme.text.primary}
                  fontSize={sz(8)}
                  fontFamily="'IBM Plex Mono', monospace"
                  style={{ pointerEvents: "none" }}
                >
                  {link.type === "buys" ? "buys hardware" : link.type === "funds" ? "funds" : "invests"}
                </text>
              )}
            </g>
          );
        })}

        {/* Nodes */}
        {nodes.map(node => {
          const isHovered = hoveredNode === node.id;
          const isConnected = hoveredNode
            ? links.some(l => (l.sourceId === hoveredNode && l.targetId === node.id) ||
                              (l.targetId === hoveredNode && l.sourceId === node.id))
            : false;
          const highlight = isHovered || isConnected;

          const labelX = node.col === 2
            ? node.x + NODE_W + LABEL_PAD
            : node.col === 0
              ? node.x - LABEL_PAD
              : node.x + NODE_W + LABEL_PAD;
          const labelAnchor = node.col === 0 ? "end" : "start";

          return (
            <g key={node.id}
              onMouseEnter={() => setHoveredNode(node.id)}
              onMouseLeave={() => setHoveredNode(null)}
              style={{ cursor: "default" }}
            >
              <rect
                x={node.x} y={node.y}
                width={NODE_W} height={Math.max(node.height, 2)}
                rx={3}
                fill={highlight ? node.color + "80" : node.color + "50"}
                stroke={node.isCircular ? circularColor : node.color}
                strokeWidth={node.isCircular ? 2 : 1}
              />
              {node.isCircular && (
                <rect
                  x={node.x - 2} y={node.y - 2}
                  width={NODE_W + 4} height={Math.max(node.height + 4, 6)}
                  rx={5}
                  fill="none"
                  stroke={circularColor}
                  strokeWidth={1}
                  opacity={0.3}
                />
              )}
              <text
                x={labelX}
                y={node.y + Math.max(node.height, 2) / 2}
                textAnchor={labelAnchor}
                dominantBaseline="central"
                fill={highlight ? theme.text.primary : theme.text.secondary}
                fontSize={sz(node.isCircular ? 10.5 : 9.5)}
                fontFamily="'IBM Plex Sans', sans-serif"
                fontWeight={node.isCircular || highlight ? 600 : 400}
              >
                {node.label.length > 24 ? node.label.slice(0, 22) + "\u2026" : node.label}
              </text>
            </g>
          );
        })}

        {/* Legend */}
        <g transform={`translate(${PAD_X}, ${containerSize.h - 20})`}>
          <rect x={0} y={0} width={10} height={10} rx={2} fill={investColor + "50"} />
          <text x={14} y={9} fill={theme.text.secondary} fontSize={sz(8)}
            fontFamily="'IBM Plex Mono', monospace">Invests</text>

          <rect x={80} y={0} width={10} height={10} rx={2} fill={fundsColor + "50"} />
          <text x={94} y={9} fill={theme.text.secondary} fontSize={sz(8)}
            fontFamily="'IBM Plex Mono', monospace">Funds customer</text>

          <rect x={200} y={0} width={10} height={10} rx={2} fill={buysColor + "50"} />
          <text x={214} y={9} fill={theme.text.secondary} fontSize={sz(8)}
            fontFamily="'IBM Plex Mono', monospace">Buys hardware</text>

          <rect x={320} y={0} width={10} height={10} rx={2} fill={circularColor + "50"}
            stroke={circularColor} strokeWidth={1} />
          <text x={334} y={9} fill={theme.text.secondary} fontSize={sz(8)}
            fontFamily="'IBM Plex Mono', monospace">Circular flow</text>
        </g>
      </svg>
    </div>
  );
}
