import { useState, useMemo, useCallback } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import type { GeoPermissibleObjects } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology } from "topojson-specification";
import { LoadingState, useTheme } from "@trustgraph/trustkit";
import { usePowerDemandData } from "../hooks/usePowerDemandData";
import type { PowerSite } from "../hooks/usePowerDemandData";

import worldTopo from "world-atlas/countries-110m.json";

const MAP_W = 960;
const MAP_H = 500;
const CELL_SIZE = 10;

interface GridCell {
  key: string;
  latCell: number;
  lonCell: number;
  avgLat: number;
  avgLng: number;
  totalMW: number;
  hasConstraints: boolean;
  sites: PowerSite[];
}

function buildGridCells(sites: PowerSite[]): GridCell[] {
  const cells = new Map<string, GridCell>();
  for (const site of sites) {
    const latCell = Math.floor(site.lat / CELL_SIZE) * CELL_SIZE;
    const lonCell = Math.floor(site.lng / CELL_SIZE) * CELL_SIZE;
    const key = `${latCell},${lonCell}`;
    let cell = cells.get(key);
    if (!cell) {
      cell = { key, latCell, lonCell, avgLat: 0, avgLng: 0, totalMW: 0, hasConstraints: false, sites: [] };
      cells.set(key, cell);
    }
    cell.totalMW += site.powerMW;
    if (site.constraints.length > 0) cell.hasConstraints = true;
    cell.sites.push(site);
  }
  for (const cell of cells.values()) {
    cell.avgLat = cell.sites.reduce((s, p) => s + p.lat, 0) / cell.sites.length;
    cell.avgLng = cell.sites.reduce((s, p) => s + p.lng, 0) / cell.sites.length;
  }
  return [...cells.values()].sort((a, b) => b.totalMW - a.totalMW);
}

function colorForMW(mw: number, hasConstraints: boolean): string {
  if (hasConstraints) return "#F87171";
  if (mw >= 5000) return "#FB923C";
  if (mw >= 1000) return "#FBBF24";
  return "#34D399";
}

function formatMW(mw: number): string {
  if (mw >= 1000) return `${(mw / 1000).toFixed(1)}GW`;
  return `${Math.round(mw)}MW`;
}

interface PowerDemandMapProps {
  onClusterSelect?: (uri: string) => void;
}

export function PowerDemandMap({ onClusterSelect }: PowerDemandMapProps) {
  const { theme, sz } = useTheme();
  const { sites, totalDemandMW, isLoading, error } = usePowerDemandData();
  const [selectedCellKey, setSelectedCellKey] = useState<string | null>(null);
  const [hoveredCellKey, setHoveredCellKey] = useState<string | null>(null);

  const worldGeo = useMemo(() =>
    feature(worldTopo as unknown as Topology, (worldTopo as any).objects.countries) as unknown as GeoJSON.FeatureCollection,
  []);

  const projection = useMemo(() => {
    const p = geoNaturalEarth1();
    p.fitSize([MAP_W - 20, MAP_H - 20], worldGeo);
    return p;
  }, [worldGeo]);

  const pathGen = useMemo(() => geoPath(projection), [projection]);

  const countryPaths = useMemo(() =>
    worldGeo.features.map((f, i) => ({
      key: (f.properties as any)?.name || `c-${i}`,
      d: pathGen(f as GeoPermissibleObjects) || "",
      name: (f.properties as any)?.name || "",
    })),
  [worldGeo, pathGen]);

  const gridCells = useMemo(() => buildGridCells(sites), [sites]);

  const maxMW = useMemo(
    () => Math.max(...gridCells.map(c => c.totalMW), 1),
    [gridCells],
  );

  const projectedCells = useMemo(() =>
    gridCells.map(c => {
      const pt = projection([c.avgLng, c.avgLat]);
      return { ...c, x: pt?.[0] || 0, y: pt?.[1] || 0 };
    }).filter(c => c.x > 0 && c.y > 0),
  [gridCells, projection]);

  const selectedCell = useMemo(() => {
    if (!selectedCellKey) return null;
    return gridCells.find(c => c.key === selectedCellKey) || null;
  }, [gridCells, selectedCellKey]);

  const handleCellClick = useCallback((key: string) => {
    setSelectedCellKey(prev => prev === key ? null : key);
  }, []);

  if (isLoading) return <LoadingState />;
  if (error) return <LoadingState variant="error" message={error} />;

  const orgMap = new Map<string, { label: string; uri: string; totalMW: number }>();
  for (const site of sites) {
    const existing = orgMap.get(site.orgLabel);
    if (existing) {
      existing.totalMW += site.powerMW;
    } else {
      orgMap.set(site.orgLabel, { label: site.orgLabel, uri: site.orgUri, totalMW: site.powerMW });
    }
  }
  const sortedOrgs = [...orgMap.values()].sort((a, b) => b.totalMW - a.totalMW);

  return (
    <div style={{ display: "flex", height: "100%" }}>
      {/* Map */}
      <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        <svg
          viewBox={`0 0 ${MAP_W} ${MAP_H}`}
          style={{ width: "100%", height: "100%", background: "transparent" }}
        >
          <defs>
            <pattern id="power-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.02)" strokeWidth="0.5" />
            </pattern>
            <filter id="power-glow">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <rect width={MAP_W} height={MAP_H} fill="url(#power-grid)" />

          {/* Country polygons */}
          {countryPaths.map(cp => (
            <path
              key={cp.key}
              d={cp.d}
              fill={theme.palette.emerald + "12"}
              stroke={theme.palette.emerald + "44"}
              strokeWidth={0.5}
            >
              <title>{cp.name}</title>
            </path>
          ))}

          {/* Grid cell clusters */}
          {projectedCells.map(c => {
            const isSelected = selectedCellKey === c.key;
            const isHovered = hoveredCellKey === c.key;
            const t = Math.sqrt(c.totalMW / maxMW);
            const r = 4 + t * 18;
            const glowR = r + 4 + t * 8;
            const color = colorForMW(c.totalMW, c.hasConstraints);
            return (
              <g
                key={c.key}
                style={{ cursor: "pointer" }}
                onClick={(e) => { e.stopPropagation(); handleCellClick(c.key); }}
                onMouseEnter={() => setHoveredCellKey(c.key)}
                onMouseLeave={() => setHoveredCellKey(null)}
              >
                {/* Glow */}
                <circle
                  cx={c.x} cy={c.y}
                  r={isSelected ? glowR + 4 : isHovered ? glowR + 2 : glowR}
                  fill={color}
                  opacity={isSelected ? 0.15 : isHovered ? 0.1 : 0.04}
                  style={{ transition: "all 0.2s" }}
                />
                {/* Main circle */}
                <circle
                  cx={c.x} cy={c.y}
                  r={isSelected ? r + 1 : isHovered ? r + 0.5 : r}
                  fill={color}
                  opacity={0.15 + t * 0.45}
                  stroke={color}
                  strokeWidth={isSelected ? 1.5 : isHovered ? 1 : 0.5}
                  strokeOpacity={isSelected ? 0.8 : isHovered ? 0.6 : 0.3}
                  style={{ transition: "all 0.2s" }}
                  filter={isSelected ? "url(#power-glow)" : undefined}
                />
                {/* MW label */}
                <text
                  x={c.x} y={c.y + 3}
                  fill={theme.text.primary}
                  fontSize={r > 10 ? sz(8) : sz(6)}
                  fontFamily="'IBM Plex Mono', monospace"
                  fontWeight={600}
                  textAnchor="middle"
                  opacity={isSelected ? 1 : isHovered ? 0.9 : 0.7}
                  style={{ pointerEvents: "none" }}
                >
                  {formatMW(c.totalMW)}
                </text>
                {/* Site count badge */}
                {c.sites.length > 1 && (
                  <text
                    x={c.x} y={c.y + r + 10}
                    fill={theme.text.hint}
                    fontSize={sz(6)}
                    fontFamily="'IBM Plex Mono', monospace"
                    textAnchor="middle"
                    opacity={isHovered || isSelected ? 0.8 : 0.5}
                    style={{ pointerEvents: "none" }}
                  >
                    {c.sites.length} sites
                  </text>
                )}
                <title>{`${c.totalMW.toLocaleString()} MW · ${c.sites.length} cluster${c.sites.length > 1 ? "s" : ""}`}</title>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Side panel */}
      <div style={{
        width: 300,
        flexShrink: 0,
        borderLeft: `1px solid ${theme.border.default}`,
        overflowY: "auto",
        background: theme.surface.overlay,
        padding: "16px",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}>
        {/* Summary */}
        <div>
          <div style={{
            fontSize: sz(11),
            fontFamily: "'IBM Plex Mono', monospace",
            color: theme.text.muted,
            marginBottom: 4,
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}>
            Total Compute Demand
          </div>
          <div style={{
            fontSize: sz(28),
            fontWeight: 700,
            color: theme.palette.amber,
            fontFamily: "'IBM Plex Mono', monospace",
          }}>
            {totalDemandMW.toLocaleString()} MW
          </div>
          <div style={{
            fontSize: sz(10),
            color: theme.text.hint,
            fontFamily: "'IBM Plex Mono', monospace",
          }}>
            {sites.length} clusters · {gridCells.length} regions
          </div>
        </div>

        {/* Selected cell detail */}
        {selectedCell ? (
          <div style={{
            borderTop: `1px solid ${theme.border.default}`,
            paddingTop: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}>
            <div>
              <div style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 4,
              }}>
                <div style={{
                  fontSize: sz(10),
                  fontFamily: "'IBM Plex Mono', monospace",
                  color: theme.text.muted,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}>
                  Selected Region
                </div>
                <button
                  onClick={() => setSelectedCellKey(null)}
                  style={{
                    background: "none",
                    border: "none",
                    color: theme.text.hint,
                    fontSize: sz(10),
                    cursor: "pointer",
                    fontFamily: "'IBM Plex Mono', monospace",
                  }}
                >
                  ✕
                </button>
              </div>
              <div style={{
                fontSize: sz(18),
                fontWeight: 700,
                color: theme.palette.amber,
                fontFamily: "'IBM Plex Mono', monospace",
              }}>
                {selectedCell.totalMW.toLocaleString()} MW
              </div>
              <div style={{
                fontSize: sz(10),
                color: theme.text.hint,
                fontFamily: "'IBM Plex Mono', monospace",
              }}>
                {selectedCell.sites.length} cluster{selectedCell.sites.length > 1 ? "s" : ""}
              </div>
            </div>

            {selectedCell.sites.map(site => (
              <div key={site.clusterUri} style={{
                padding: "8px 10px",
                borderRadius: 6,
                background: theme.surface.card,
                border: `1px solid ${theme.border.default}`,
              }}>
                <div
                  onClick={onClusterSelect ? () => onClusterSelect(site.clusterUri) : undefined}
                  style={{
                    fontSize: sz(12),
                    fontWeight: 600,
                    color: theme.text.primary,
                    marginBottom: 3,
                    cursor: onClusterSelect ? "pointer" : "default",
                    textDecoration: onClusterSelect ? "underline" : "none",
                    textDecorationColor: theme.text.hint,
                    textUnderlineOffset: 2,
                  }}
                >
                  {site.clusterLabel}
                </div>
                <div style={{
                  fontSize: sz(10),
                  color: theme.text.subtle,
                  fontFamily: "'IBM Plex Mono', monospace",
                  marginBottom: 1,
                }}>
                  {site.orgLabel}
                </div>
                <div style={{
                  fontSize: sz(11),
                  color: colorForMW(site.powerMW, site.constraints.length > 0),
                  fontFamily: "'IBM Plex Mono', monospace",
                  fontWeight: 600,
                }}>
                  {site.powerMW.toLocaleString()} MW
                </div>
                {site.constraints.length > 0 && (
                  <div style={{ marginTop: 4 }}>
                    {site.constraints.map((c, i) => (
                      <div key={i} style={{
                        fontSize: sz(9),
                        color: "#F87171",
                        fontFamily: "'IBM Plex Mono', monospace",
                      }}>
                        ⚠ {c}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* Legend */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{
                fontSize: sz(10),
                fontFamily: "'IBM Plex Mono', monospace",
                color: theme.text.muted,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                marginBottom: 2,
              }}>
                Legend
              </div>
              {[
                { color: "#34D399", label: "< 1,000 MW" },
                { color: "#FBBF24", label: "1,000–5,000 MW" },
                { color: "#FB923C", label: "> 5,000 MW" },
                { color: "#F87171", label: "Grid constrained" },
              ].map(item => (
                <div key={item.label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: item.color,
                    flexShrink: 0,
                  }} />
                  <span style={{
                    fontSize: sz(10),
                    fontFamily: "'IBM Plex Mono', monospace",
                    color: theme.text.subtle,
                  }}>
                    {item.label}
                  </span>
                </div>
              ))}
            </div>

            {/* By organization */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{
                fontSize: sz(10),
                fontFamily: "'IBM Plex Mono', monospace",
                color: theme.text.muted,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}>
                By Organization
              </div>
              {sortedOrgs.map(org => {
                const pct = (org.totalMW / totalDemandMW) * 100;
                return (
                  <div key={org.label}>
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "baseline",
                      marginBottom: 2,
                    }}>
                      <span
                        onClick={onClusterSelect && org.uri ? () => onClusterSelect(org.uri) : undefined}
                        style={{
                          fontSize: sz(11),
                          color: theme.text.primary,
                          fontFamily: "'IBM Plex Mono', monospace",
                          cursor: onClusterSelect && org.uri ? "pointer" : "default",
                          textDecoration: onClusterSelect && org.uri ? "underline" : "none",
                          textDecorationColor: theme.text.hint,
                          textUnderlineOffset: 2,
                        }}
                      >
                        {org.label}
                      </span>
                      <span style={{
                        fontSize: sz(10),
                        color: theme.text.subtle,
                        fontFamily: "'IBM Plex Mono', monospace",
                      }}>
                        {org.totalMW.toLocaleString()} MW
                      </span>
                    </div>
                    <div style={{
                      height: 4,
                      borderRadius: 2,
                      background: theme.surface.card,
                      overflow: "hidden",
                    }}>
                      <div style={{
                        width: `${pct}%`,
                        height: "100%",
                        borderRadius: 2,
                        background: theme.palette.amber,
                        opacity: 0.7,
                      }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
