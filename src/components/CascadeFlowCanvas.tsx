import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { useTheme } from "@trustgraph/trustkit";
import type { RawNode, RawEdge } from "@trustgraph/trustkit";

interface CascadeFlowCanvasProps {
  nodes: RawNode[];
  edges: RawEdge[];
  depthMap: Map<string, number>;
  selectedNodeId: string | null;
  onNodeClick: (node: RawNode) => void;
}

const NODE_W = 170;
const NODE_H = 34;
const ROW_GAP = 14;
const PAD_X = 40;
const PAD_TOP = 50;
const PAD_BOTTOM = 30;

const DEPTH_LABELS = ["Epicenter", "Direct impact", "Secondary", "Tertiary", "Quaternary"];

export function CascadeFlowCanvas({
  nodes, edges, depthMap, selectedNodeId, onNodeClick,
}: CascadeFlowCanvasProps) {
  const { theme, sz } = useTheme();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState({ w: 600, h: 400 });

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

  const layout = useMemo(() => {
    const columns = new Map<number, RawNode[]>();
    for (const node of nodes) {
      const d = depthMap.get(node.id) ?? 0;
      if (!columns.has(d)) columns.set(d, []);
      columns.get(d)!.push(node);
    }
    for (const col of columns.values()) {
      col.sort((a, b) => a.label.localeCompare(b.label));
    }

    const depths = [...columns.keys()].sort((a, b) => a - b);
    const maxRows = Math.max(1, ...depths.map(d => columns.get(d)!.length));

    const svgW = containerSize.w;
    const naturalH = PAD_TOP + PAD_BOTTOM + maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP;
    const svgH = Math.max(naturalH, containerSize.h);

    const colSpacing = depths.length > 1
      ? (svgW - PAD_X * 2 - NODE_W) / (depths.length - 1)
      : 0;

    const positions = new Map<string, { x: number; y: number; depth: number }>();

    for (let ci = 0; ci < depths.length; ci++) {
      const depth = depths[ci];
      const col = columns.get(depth)!;
      const x = PAD_X + ci * colSpacing;

      for (let ri = 0; ri < col.length; ri++) {
        positions.set(col[ri].id, {
          x,
          y: PAD_TOP + ri * (NODE_H + ROW_GAP),
          depth,
        });
      }
    }

    return { positions, columns, depths, width: svgW, height: svgH, colSpacing };
  }, [nodes, depthMap, containerSize]);

  const flowEdges = useMemo(() => {
    const result: { from: string; to: string; predicate: string; color: string; sameDepth: boolean }[] = [];
    const seen = new Set<string>();

    for (const e of edges) {
      const pFrom = layout.positions.get(e.from);
      const pTo = layout.positions.get(e.to);
      if (!pFrom || !pTo) continue;

      let from = e.from, to = e.to;
      let fromP = pFrom, toP = pTo;
      if (fromP.depth > toP.depth) {
        [from, to] = [to, from];
        [fromP, toP] = [toP, fromP];
      }

      const key = `${from}\u2192${to}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const sourceNode = nodes.find(n => n.id === from);
      result.push({
        from, to, predicate: e.predicate,
        color: sourceNode?.color || theme.border.default,
        sameDepth: fromP.depth === toP.depth,
      });
    }
    return result;
  }, [edges, layout.positions, nodes, theme.border.default]);

  return (
    <div ref={setRef} style={{ width: "100%", height: "100%", overflow: "auto", background: theme.surface.base }}>
      <svg width={layout.width} height={layout.height} style={{ display: "block" }}>
        <defs>
          <marker id="cascade-arrow" viewBox="0 0 10 7" refX="9" refY="3.5"
            markerWidth={7} markerHeight={5} orient="auto-start-reverse">
            <polygon points="0 0, 10 3.5, 0 7" fill={theme.text.faint} opacity={0.5} />
          </marker>
        </defs>

        {/* Column headers */}
        {layout.depths.map((depth, i) => {
          const x = PAD_X + i * layout.colSpacing + NODE_W / 2;
          const col = layout.columns.get(depth)!;
          const depthColor = col[0]?.color || theme.text.faint;
          return (
            <g key={`hdr-${depth}`}>
              <text
                x={x} y={22}
                textAnchor="middle"
                fill={depthColor}
                fontSize={sz(9)}
                fontFamily="'IBM Plex Mono', monospace"
                style={{ letterSpacing: "0.08em" }}
              >
                {(DEPTH_LABELS[depth] || `LEVEL ${depth}`).toUpperCase()}
              </text>
              <text
                x={x} y={36}
                textAnchor="middle"
                fill={theme.text.hint}
                fontSize={sz(8)}
                fontFamily="'IBM Plex Mono', monospace"
              >
                {col.length} {col.length === 1 ? "entity" : "entities"}
              </text>
            </g>
          );
        })}

        {/* Column separators */}
        {layout.depths.map((depth, i) => {
          if (i === 0) return null;
          const x = PAD_X + i * layout.colSpacing - (layout.colSpacing - NODE_W) / 2;
          return (
            <line key={`sep-${depth}`}
              x1={x} y1={PAD_TOP - 6}
              x2={x} y2={layout.height - PAD_BOTTOM + 6}
              stroke={theme.border.subtle} strokeWidth={1}
              strokeDasharray="3 5" opacity={0.25}
            />
          );
        })}

        {/* Edges */}
        {flowEdges.map((edge, i) => {
          const from = layout.positions.get(edge.from);
          const to = layout.positions.get(edge.to);
          if (!from || !to) return null;

          const isHighlighted = hoveredId === edge.from || hoveredId === edge.to ||
            selectedNodeId === edge.from || selectedNodeId === edge.to;

          if (edge.sameDepth) {
            const arcX = from.x + NODE_W + 25;
            const y1 = from.y + NODE_H / 2;
            const y2 = to.y + NODE_H / 2;
            return (
              <path key={`e-${i}`}
                d={`M ${from.x + NODE_W} ${y1} C ${arcX} ${y1}, ${arcX} ${y2}, ${to.x + NODE_W} ${y2}`}
                stroke={edge.color} strokeWidth={isHighlighted ? 2 : 1}
                fill="none" opacity={isHighlighted ? 0.6 : 0.15}
              />
            );
          }

          const x1 = from.x + NODE_W;
          const y1 = from.y + NODE_H / 2;
          const x2 = to.x;
          const y2 = to.y + NODE_H / 2;
          const dx = x2 - x1;
          const cp = dx * 0.4;

          return (
            <g key={`e-${i}`}>
              <path
                d={`M ${x1} ${y1} C ${x1 + cp} ${y1}, ${x2 - cp} ${y2}, ${x2} ${y2}`}
                stroke={edge.color} strokeWidth={isHighlighted ? 2.5 : 1.5}
                fill="none" opacity={isHighlighted ? 0.7 : 0.25}
                markerEnd="url(#cascade-arrow)"
              />
              {isHighlighted && edge.predicate && (
                <text
                  x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 8}
                  textAnchor="middle"
                  fill={theme.text.hint} fontSize={sz(8)}
                  fontFamily="'IBM Plex Mono', monospace"
                >
                  {edge.predicate}
                </text>
              )}
            </g>
          );
        })}

        {/* Nodes */}
        {nodes.map(node => {
          const pos = layout.positions.get(node.id);
          if (!pos) return null;
          const isSelected = node.id === selectedNodeId;
          const isHovered = node.id === hoveredId;
          const highlight = isSelected || isHovered;

          return (
            <g key={node.id}
              transform={`translate(${pos.x}, ${pos.y})`}
              onClick={() => onNodeClick(node)}
              onMouseEnter={() => setHoveredId(node.id)}
              onMouseLeave={() => setHoveredId(null)}
              style={{ cursor: "pointer" }}
            >
              {highlight && (
                <rect x={-3} y={-3}
                  width={NODE_W + 6} height={NODE_H + 6}
                  rx={11} fill="none"
                  stroke={node.color} strokeWidth={1} opacity={0.3}
                />
              )}
              <rect
                width={NODE_W} height={NODE_H} rx={8}
                fill={highlight ? node.color + "3a" : node.color + "25"}
                stroke={highlight ? node.color : node.color + "66"}
                strokeWidth={highlight ? 2 : 1.5}
              />
              <text
                x={NODE_W / 2} y={NODE_H / 2}
                textAnchor="middle" dominantBaseline="central"
                fill={highlight ? theme.text.primary : theme.text.secondary}
                fontSize={sz(10.5)}
                fontFamily="'IBM Plex Sans', sans-serif"
                fontWeight={isSelected ? 600 : 400}
              >
                {node.label.length > 22 ? node.label.slice(0, 20) + "\u2026" : node.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
