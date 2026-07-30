import { useTheme } from "@trustgraph/trustkit";
import type { ClassCategory } from "../hooks/useMarketDynamicsState";

interface MarketDynamicsLegendProps {
  categories: ClassCategory[];
  hiddenCategories: Set<string>;
  onToggle: (categoryLabel: string) => void;
}

export function MarketDynamicsLegend({
  categories,
  hiddenCategories,
  onToggle,
}: MarketDynamicsLegendProps) {
  const { theme, sz } = useTheme();

  if (categories.length === 0) return null;

  return (
    <div style={{
      display: "flex",
      flexWrap: "wrap",
      gap: 6,
      padding: "0 4px",
    }}>
      {categories.map(cat => {
        const hidden = hiddenCategories.has(cat.id);
        return (
          <button
            key={cat.id}
            onClick={() => onToggle(cat.id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              padding: "3px 8px",
              borderRadius: 4,
              border: `1px solid ${hidden ? theme.border.default : cat.color + "44"}`,
              background: hidden ? "transparent" : `${cat.color}11`,
              cursor: "pointer",
              opacity: hidden ? 0.4 : 1,
              transition: "all 0.2s",
            }}
          >
            <span style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: cat.color,
              opacity: hidden ? 0.3 : 1,
              flexShrink: 0,
            }} />
            <span style={{
              fontSize: sz(9),
              fontFamily: "'IBM Plex Mono', monospace",
              color: hidden ? theme.text.faint : theme.text.subtle,
              whiteSpace: "nowrap",
            }}>
              {cat.label}
            </span>
            <span style={{
              fontSize: sz(8),
              fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint,
            }}>
              {cat.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
