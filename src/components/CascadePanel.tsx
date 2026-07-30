import { useState, useCallback } from "react";
import { useTheme } from "@trustgraph/trustkit";
import type { RawNode } from "@trustgraph/trustkit";
import type { CascadeLevel } from "../hooks/useCascadeData";

interface CascadePanelProps {
  startLabel: string;
  startUri: string | null;
  levels: CascadeLevel[];
  maxDepth: number;
  isRunning: boolean;
  stats: string;
  searchNodes: (query: string) => Promise<RawNode[]>;
  onStart: (uri: string, depth: number) => void;
  onDepthChange: (depth: number) => void;
  onReset: () => void;
}

const DEPTH_LABELS = ["Epicenter", "Direct impact", "Secondary", "Tertiary", "Quaternary"];

export function CascadePanel({
  startLabel,
  startUri,
  levels,
  maxDepth,
  isRunning,
  stats,
  searchNodes,
  onStart,
  onDepthChange,
  onReset,
}: CascadePanelProps) {
  const { theme, sz } = useTheme();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<RawNode[]>([]);
  const [searching, setSearching] = useState(false);

  const handleSearch = useCallback(async (q: string) => {
    setQuery(q);
    if (q.length < 2) { setResults([]); return; }
    setSearching(true);
    const found = await searchNodes(q);
    setResults(found);
    setSearching(false);
  }, [searchNodes]);

  const handleSelect = useCallback((node: RawNode) => {
    setQuery("");
    setResults([]);
    onStart(node.id, maxDepth);
  }, [onStart, maxDepth]);

  return (
    <div style={{ padding: 20, width: 280 }}>
      {/* Title */}
      <div style={{
        fontSize: sz(10),
        fontFamily: "'IBM Plex Mono', monospace",
        fontWeight: 600,
        color: "#EF4444",
        letterSpacing: "0.1em",
        marginBottom: 16,
      }}>
        CASCADE SIMULATOR
      </div>

      {/* Search */}
      <div style={{ marginBottom: 16 }}>
        <div style={{
          fontSize: sz(9),
          fontFamily: "'IBM Plex Mono', monospace",
          color: theme.text.faint,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          marginBottom: 6,
        }}>
          Select chokepoint
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="Search entities..."
          style={{
            width: "100%",
            padding: "8px 10px",
            borderRadius: 6,
            border: `1px solid ${theme.border.default}`,
            background: theme.surface.card,
            color: theme.text.primary,
            fontSize: sz(11),
            fontFamily: "'IBM Plex Sans', sans-serif",
            outline: "none",
            boxSizing: "border-box",
          }}
        />

        {/* Search results */}
        {results.length > 0 && (
          <div style={{
            marginTop: 4,
            maxHeight: 200,
            overflowY: "auto",
            borderRadius: 6,
            border: `1px solid ${theme.border.default}`,
            background: theme.surface.overlay,
          }}>
            {results.map(node => (
              <button
                key={node.id}
                onClick={() => handleSelect(node)}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "8px 10px",
                  border: "none",
                  borderBottom: `1px solid ${theme.border.subtle}`,
                  background: "transparent",
                  color: theme.text.primary,
                  fontSize: sz(11),
                  fontFamily: "'IBM Plex Sans', sans-serif",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = theme.surface.card; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
              >
                {node.label}
              </button>
            ))}
          </div>
        )}

        {searching && (
          <div style={{
            fontSize: sz(10),
            fontFamily: "'IBM Plex Mono', monospace",
            color: theme.text.hint,
            marginTop: 4,
          }}>
            searching...
          </div>
        )}
      </div>

      {/* Depth control */}
      <div style={{ marginBottom: 20 }}>
        <div style={{
          fontSize: sz(9),
          fontFamily: "'IBM Plex Mono', monospace",
          color: theme.text.faint,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          marginBottom: 6,
        }}>
          Cascade depth
        </div>
        <div style={{ display: "flex", gap: 4 }}>
          {[1, 2, 3, 4].map(d => (
            <button
              key={d}
              onClick={() => {
                onDepthChange(d);
                if (startUri) onStart(startUri, d);
              }}
              style={{
                flex: 1,
                padding: "5px 0",
                borderRadius: 4,
                border: `1px solid ${d === maxDepth ? "#EF444444" : theme.border.default}`,
                background: d === maxDepth ? "#EF44441a" : "transparent",
                color: d === maxDepth ? "#EF4444" : theme.text.subtle,
                fontSize: sz(11),
                fontFamily: "'IBM Plex Mono', monospace",
                cursor: "pointer",
              }}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {/* Active cascade info */}
      {startUri && (
        <>
          {/* Chokepoint */}
          <div style={{
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid #EF444444",
            background: "#EF44441a",
            marginBottom: 16,
          }}>
            <div style={{
              fontSize: sz(9),
              fontFamily: "'IBM Plex Mono', monospace",
              color: "#EF4444",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              marginBottom: 4,
            }}>
              Chokepoint
            </div>
            <div style={{
              fontSize: sz(13),
              fontWeight: 700,
              color: theme.text.primary,
            }}>
              {startLabel}
            </div>
          </div>

          {/* Loading */}
          {isRunning && (
            <div style={{
              fontSize: sz(10),
              fontFamily: "'IBM Plex Mono', monospace",
              color: theme.palette.amber,
              marginBottom: 12,
            }}>
              Tracing cascade...
            </div>
          )}

          {/* Cascade levels */}
          {levels.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              <div style={{
                fontSize: sz(9),
                fontFamily: "'IBM Plex Mono', monospace",
                color: theme.text.faint,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
                marginBottom: 8,
              }}>
                Impact levels
              </div>
              {levels.map(level => (
                <div
                  key={level.depth}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 0",
                    borderBottom: `1px solid ${theme.border.subtle}`,
                  }}
                >
                  <span style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    background: level.color,
                    flexShrink: 0,
                  }} />
                  <span style={{
                    flex: 1,
                    fontSize: sz(10),
                    fontFamily: "'IBM Plex Mono', monospace",
                    color: theme.text.secondary,
                  }}>
                    {DEPTH_LABELS[level.depth] || `Level ${level.depth}`}
                  </span>
                  <span style={{
                    fontSize: sz(10),
                    fontFamily: "'IBM Plex Mono', monospace",
                    color: level.color,
                    fontWeight: 600,
                  }}>
                    {level.nodeCount}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Stats */}
          {stats && (
            <div style={{
              fontSize: sz(10),
              fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint,
              marginBottom: 16,
            }}>
              {stats}
            </div>
          )}

          {/* Reset */}
          <button
            onClick={onReset}
            style={{
              padding: "6px 14px",
              borderRadius: 6,
              border: `1px solid ${theme.border.default}`,
              background: "transparent",
              color: theme.text.subtle,
              fontSize: sz(10),
              fontFamily: "'IBM Plex Mono', monospace",
              cursor: "pointer",
            }}
          >
            Reset cascade
          </button>
        </>
      )}

      {/* Hint when no cascade is active */}
      {!startUri && !isRunning && (
        <div style={{
          fontSize: sz(11),
          fontFamily: "'IBM Plex Sans', sans-serif",
          color: theme.text.hint,
          lineHeight: 1.5,
        }}>
          Search for a chokepoint, constraint, or risk entity to trace its cascade impact through the graph.
        </div>
      )}
    </div>
  );
}
