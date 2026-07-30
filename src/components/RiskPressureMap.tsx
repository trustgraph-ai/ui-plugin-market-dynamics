import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { LoadingState, useTheme } from "@trustgraph/trustkit";
import { useRiskPressureData } from "../hooks/useRiskPressureData";
import type { PressureEntity, PressureCategory } from "../hooks/useRiskPressureData";

interface TreemapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TreemapNode {
  entity: PressureEntity;
  rect: TreemapRect;
}

interface CategoryBlock {
  category: PressureCategory;
  rect: TreemapRect;
  nodes: TreemapNode[];
}

interface RiskPressureMapProps {
  onEntitySelect?: (entity: PressureEntity) => void;
}

function squarify(
  items: { value: number; data: PressureEntity }[],
  rect: TreemapRect,
): TreemapNode[] {
  const totalValue = items.reduce((s, it) => s + it.value, 0);
  if (totalValue === 0 || items.length === 0) return [];
  if (rect.width <= 0 || rect.height <= 0) return [];

  const sorted = [...items].sort((a, b) => b.value - a.value);
  const result: TreemapNode[] = [];
  layoutStrip(sorted, rect, totalValue, result);
  return result;
}

function layoutStrip(
  items: { value: number; data: PressureEntity }[],
  rect: TreemapRect,
  totalValue: number,
  result: TreemapNode[],
) {
  if (items.length === 0 || rect.width <= 0 || rect.height <= 0) return;

  if (items.length === 1) {
    result.push({ entity: items[0].data, rect: { ...rect } });
    return;
  }

  const isWide = rect.width >= rect.height;
  let bestSplit = 1;
  let bestWorst = Infinity;

  for (let i = 1; i <= items.length; i++) {
    const rowValue = items.slice(0, i).reduce((s, it) => s + it.value, 0);
    const rowFraction = rowValue / totalValue;
    const rowSize = isWide
      ? rect.width * rowFraction
      : rect.height * rowFraction;

    let worstAspect = 0;
    for (let j = 0; j < i; j++) {
      const itemFraction = items[j].value / rowValue;
      const itemSize = isWide
        ? rect.height * itemFraction
        : rect.width * itemFraction;
      if (itemSize <= 0 || rowSize <= 0) continue;
      const aspect = Math.max(rowSize / itemSize, itemSize / rowSize);
      worstAspect = Math.max(worstAspect, aspect);
    }

    if (worstAspect <= bestWorst) {
      bestWorst = worstAspect;
      bestSplit = i;
    } else {
      break;
    }
  }

  const rowItems = items.slice(0, bestSplit);
  const remaining = items.slice(bestSplit);
  const rowValue = rowItems.reduce((s, it) => s + it.value, 0);
  const rowFraction = rowValue / totalValue;

  let offset = 0;
  for (const item of rowItems) {
    const itemFraction = item.value / rowValue;
    if (isWide) {
      const w = rect.width * rowFraction;
      const h = rect.height * itemFraction;
      result.push({
        entity: item.data,
        rect: { x: rect.x, y: rect.y + offset, width: w, height: h },
      });
      offset += h;
    } else {
      const w = rect.width * itemFraction;
      const h = rect.height * rowFraction;
      result.push({
        entity: item.data,
        rect: { x: rect.x + offset, y: rect.y, width: w, height: h },
      });
      offset += w;
    }
  }

  if (remaining.length > 0) {
    const remainingValue = totalValue - rowValue;
    const newRect: TreemapRect = isWide
      ? { x: rect.x + rect.width * rowFraction, y: rect.y, width: rect.width * (1 - rowFraction), height: rect.height }
      : { x: rect.x, y: rect.y + rect.height * rowFraction, width: rect.width, height: rect.height * (1 - rowFraction) };
    layoutStrip(remaining, newRect, remainingValue, result);
  }
}

function formatValue(value: number): string {
  if (value >= 1e12) return `$${(value / 1e12).toFixed(1)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(0)}M`;
  if (value >= 1000) return `$${(value / 1000).toFixed(0)}K`;
  return `${value}`;
}

function isFinancialValue(value: number): boolean {
  return value >= 1e6;
}

export function RiskPressureMap({ onEntitySelect }: RiskPressureMapProps) {
  const { categories, isLoading, error, stats } = useRiskPressureData();
  const { theme, sz } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [hovered, setHovered] = useState<string | null>(null);
  const [hoveredPos, setHoveredPos] = useState({ x: 0, y: 0 });
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const setContainerRef = useCallback((el: HTMLDivElement | null) => {
    (containerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setContainerSize({ width: rect.width, height: rect.height });
    }
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        setContainerSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [categories]);

  const PADDING = 4;
  const HEADER_HEIGHT = 22;

  const layout = useMemo((): CategoryBlock[] => {
    if (containerSize.width === 0 || categories.length === 0) return [];

    // Drill-down: show single category filling the whole area
    if (selectedCategory) {
      const cat = categories.find(c => c.id === selectedCategory);
      if (cat) {
        const fullRect: TreemapRect = { x: 0, y: 0, width: containerSize.width, height: containerSize.height };
        const innerRect: TreemapRect = {
          x: PADDING,
          y: HEADER_HEIGHT + PADDING,
          width: containerSize.width - PADDING * 2,
          height: containerSize.height - HEADER_HEIGHT - PADDING * 2,
        };
        const entityNodes = squarify(
          cat.entities.map(e => ({ value: Math.sqrt(Math.max(e.value, 1)), data: e })),
          innerRect,
        );
        return [{ category: cat, rect: fullRect, nodes: entityNodes }];
      }
    }

    // Size categories by entity count so all categories get fair space
    const catNodes: TreemapNode[] = squarify(
      categories.map(c => ({
        value: c.entities.length,
        data: c as unknown as PressureEntity,
      })),
      { x: 0, y: 0, width: containerSize.width, height: containerSize.height },
    );

    const blocks: CategoryBlock[] = [];
    for (let i = 0; i < categories.length && i < catNodes.length; i++) {
      const cat = categories[i];
      const catRect = catNodes[i].rect;

      const innerRect: TreemapRect = {
        x: catRect.x + PADDING,
        y: catRect.y + HEADER_HEIGHT + PADDING,
        width: catRect.width - PADDING * 2,
        height: catRect.height - HEADER_HEIGHT - PADDING * 2,
      };

      // Square root scale: preserves relative differences without crushing small items
      const entityNodes = squarify(
        cat.entities.map(e => ({ value: Math.sqrt(Math.max(e.value, 1)), data: e })),
        innerRect,
      );

      blocks.push({ category: cat, rect: catRect, nodes: entityNodes });
    }

    return blocks;
  }, [categories, containerSize, selectedCategory]);

  const hoveredEntity = useMemo(() => {
    if (!hovered) return null;
    for (const block of layout) {
      for (const node of block.nodes) {
        if (node.entity.id === hovered) return node.entity;
      }
    }
    return null;
  }, [hovered, layout]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      setHoveredPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && selectedCategory) setSelectedCategory(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selectedCategory]);

  const overlayContent = isLoading ? (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <LoadingState />
    </div>
  ) : error ? (
    <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <LoadingState variant="error" message={error.message} />
    </div>
  ) : categories.length === 0 ? (
    <div style={{
      position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center",
      color: "#9CA3AF", fontSize: 14, fontStyle: "italic",
    }}>
      No typed entities found in the knowledge graph
    </div>
  ) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      {/* Stats bar */}
      <div style={{
        padding: "8px 28px",
        borderBottom: `1px solid ${theme.border.default}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
      }}>
        {selectedCategory ? (
          <button
            onClick={() => setSelectedCategory(null)}
            style={{
              padding: "4px 12px",
              borderRadius: 6,
              border: `1px solid ${theme.border.default}`,
              background: "transparent",
              color: theme.text.subtle,
              fontSize: sz(10),
              fontFamily: "'IBM Plex Mono', monospace",
              cursor: "pointer",
            }}
          >
            ← All categories
          </button>
        ) : (
          <span style={{
            fontSize: sz(11),
            fontFamily: "'IBM Plex Mono', monospace",
            color: theme.text.subtle,
          }}>
            Sized by financial exposure (USD) or connection count · Click category to drill down
          </span>
        )}
        <span style={{
          fontSize: sz(10),
          fontFamily: "'IBM Plex Mono', monospace",
          color: theme.text.hint,
        }}>
          {stats}
        </span>
      </div>

      {/* Treemap */}
      <div
        ref={setContainerRef}
        style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }}
        onMouseMove={handleMouseMove}
      >
        {overlayContent}
        {containerSize.width > 0 && (
          <svg
            width={containerSize.width}
            height={containerSize.height}
            style={{ display: "block" }}
          >
            {layout.map((block) => (
              <g key={block.category.id}>
                {/* Category background */}
                <rect
                  x={block.rect.x + 1}
                  y={block.rect.y + 1}
                  width={Math.max(0, block.rect.width - 2)}
                  height={Math.max(0, block.rect.height - 2)}
                  fill={block.category.color + "08"}
                  stroke={block.category.color + "33"}
                  strokeWidth={1}
                  rx={4}
                />

                {/* Category label (clickable to drill down) */}
                {block.rect.width > 60 && (
                  <text
                    x={block.rect.x + 8}
                    y={block.rect.y + 15}
                    fill={block.category.color}
                    fontSize={sz(selectedCategory ? 11 : 9)}
                    fontWeight={700}
                    fontFamily="'IBM Plex Mono', monospace"
                    letterSpacing="0.05em"
                    style={{ cursor: selectedCategory ? "default" : "pointer" }}
                    onClick={(e) => {
                      if (!selectedCategory) {
                        e.stopPropagation();
                        setSelectedCategory(block.category.id);
                      }
                    }}
                  >
                    {block.category.label.toUpperCase()}
                  </text>
                )}

                {/* Entity rectangles */}
                {block.nodes.map((node) => {
                  const isHovered = hovered === node.entity.id;
                  const r = node.rect;
                  const minDim = Math.min(r.width, r.height);

                  return (
                    <g
                      key={node.entity.id}
                      style={{ cursor: "pointer" }}
                      onMouseEnter={() => setHovered(node.entity.id)}
                      onMouseLeave={() => setHovered(null)}
                      onClick={() => onEntitySelect?.(node.entity)}
                    >
                      <rect
                        x={r.x + 1}
                        y={r.y + 1}
                        width={Math.max(0, r.width - 2)}
                        height={Math.max(0, r.height - 2)}
                        fill={isHovered ? block.category.color + "30" : block.category.color + "18"}
                        stroke={isHovered ? block.category.color + "88" : block.category.color + "44"}
                        strokeWidth={isHovered ? 1.5 : 0.5}
                        rx={3}
                      />

                      {/* Entity label */}
                      {r.width > 50 && r.height > 20 && (
                        <text
                          x={r.x + 6}
                          y={r.y + 14}
                          fill={theme.text.primary}
                          fillOpacity={isHovered ? 1 : 0.85}
                          fontSize={sz(minDim > 60 ? 9 : 7.5)}
                          fontWeight={600}
                          fontFamily="'IBM Plex Sans', sans-serif"
                        >
                          {node.entity.label.length > Math.floor(r.width / 6)
                            ? node.entity.label.slice(0, Math.floor(r.width / 6)) + "…"
                            : node.entity.label}
                        </text>
                      )}

                      {/* Value label */}
                      {r.width > 50 && r.height > 34 && (
                        <text
                          x={r.x + 6}
                          y={r.y + 27}
                          fill={block.category.color}
                          fillOpacity={0.8}
                          fontSize={sz(7.5)}
                          fontFamily="'IBM Plex Mono', monospace"
                        >
                          {isFinancialValue(node.entity.value)
                            ? formatValue(node.entity.value)
                            : `${node.entity.inDegree + node.entity.outDegree} connections`}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            ))}
          </svg>
        )}

        {/* Tooltip */}
        {hoveredEntity && (
          <div style={{
            position: "absolute",
            left: Math.min(hoveredPos.x + 16, containerSize.width - 280),
            top: Math.min(hoveredPos.y - 10, containerSize.height - 120),
            background: theme.surface.overlay,
            border: `1px solid ${hoveredEntity.categoryColor}44`,
            borderRadius: 8,
            padding: "10px 14px",
            pointerEvents: "none",
            backdropFilter: "blur(12px)",
            zIndex: 10,
            minWidth: 200,
            maxWidth: 280,
          }}>
            <div style={{
              color: hoveredEntity.categoryColor,
              fontWeight: 700,
              fontSize: sz(12),
              fontFamily: "'IBM Plex Sans', sans-serif",
              marginBottom: 4,
            }}>
              {hoveredEntity.label}
            </div>
            <div style={{
              fontSize: sz(9),
              fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint,
              marginBottom: 6,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
            }}>
              {hoveredEntity.category}
            </div>

            {isFinancialValue(hoveredEntity.value) && (
              <div style={{
                fontSize: sz(11),
                fontFamily: "'IBM Plex Mono', monospace",
                color: theme.text.primary,
                marginBottom: 2,
              }}>
                {formatValue(hoveredEntity.value)}
              </div>
            )}

            <div style={{
              fontSize: sz(10),
              fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.subtle,
            }}>
              {hoveredEntity.outDegree} outgoing · {hoveredEntity.inDegree} incoming
            </div>

            {Object.entries(hoveredEntity.properties).slice(0, 4).map(([key, values]) => (
              <div key={key} style={{ marginTop: 4 }}>
                <span style={{
                  fontSize: sz(8),
                  fontFamily: "'IBM Plex Mono', monospace",
                  color: theme.text.faint,
                  textTransform: "uppercase",
                }}>
                  {key}
                </span>
                <span style={{
                  fontSize: sz(10),
                  fontFamily: "'IBM Plex Mono', monospace",
                  color: theme.text.secondary,
                  marginLeft: 6,
                }}>
                  {values[0].length > 40 ? values[0].slice(0, 40) + "…" : values[0]}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
