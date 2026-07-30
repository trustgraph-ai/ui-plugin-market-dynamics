import { useState, useCallback } from "react";
import { RawGraphCanvas, RawGraphCanvas3D, RawNodeDetailPanel, RawNodeSearch, SplitPane, LoadingState, useTheme } from "@trustgraph/trustkit";
import type { RawNode } from "@trustgraph/trustkit";
import { useMarketDynamicsState } from "../hooks/useMarketDynamicsState";
import { useCascadeData } from "../hooks/useCascadeData";
import { MarketDynamicsLegend } from "./MarketDynamicsLegend";
import { RiskPressureMap } from "./RiskPressureMap";
import { CascadePanel } from "./CascadePanel";
import { CascadeFlowCanvas } from "./CascadeFlowCanvas";
import { FinancialTensionChart } from "./FinancialTensionChart";
import { CircularFlowSankey } from "./CircularFlowSankey";
import { PowerDemandMap } from "./PowerDemandMap";
import { EnterpriseDeathValley } from "./EnterpriseDeathValley";
import { SupplyChainChokepoints } from "./SupplyChainChokepoints";
import { CompetitiveLandscape } from "./CompetitiveLandscape";
import { TailRiskExposure } from "./TailRiskExposure";
import { VentureFlow } from "./VentureFlow";

type ViewMode = "graph" | "graph3d" | "pressure" | "cascade" | "tension" | "circular" | "power" | "deathvalley" | "supplychain" | "landscape" | "tailrisk" | "venture";

interface MarketDynamicsExplorerProps {
  startUri?: string;
}

export function MarketDynamicsExplorer({ startUri }: MarketDynamicsExplorerProps) {
  const state = useMarketDynamicsState(startUri);
  const cascade = useCascadeData();
  const { theme, sz } = useTheme();
  const [showSearch, setShowSearch] = useState(false);
  const [mode, setMode] = useState<ViewMode>("graph");
  const [cascadeSelected, setCascadeSelected] = useState<RawNode | null>(null);

  const handleCascadeNodeClick = useCallback((node: RawNode) => {
    setCascadeSelected(prev => prev?.id === node.id ? null : node);
  }, []);

  if (state.initialLoading) return <LoadingState />;
  if (state.isError) return <LoadingState variant="error" message={state.error?.message || "Failed to load graph"} />;

  const isGraphMode = mode === "graph" || mode === "graph3d";

  const searchPanel = showSearch && isGraphMode ? (
    <RawNodeSearch
      searchNodes={state.searchNodes}
      onSelect={state.handleSearchSelect}
      onSubmitUri={(uri) => state.handleNodeNavigate(uri)}
      stats={state.stats}
      isFetching={state.isFetching}
    />
  ) : null;

  const detailPanel = state.selectedNode && isGraphMode ? (
    <RawNodeDetailPanel
      uri={state.selectedNode.id}
      nodeColor={state.selectedNode.color}
      onClose={state.handleClose}
      onNodeNavigate={state.handleNodeNavigate}
    />
  ) : null;

  const cascadeDetailPanel = cascadeSelected ? (
    <RawNodeDetailPanel
      uri={cascadeSelected.id}
      nodeColor={cascadeSelected.color}
      onClose={() => setCascadeSelected(null)}
      onNodeNavigate={(uri) => {
        cascade.runCascade(uri, cascade.maxDepth);
        setCascadeSelected(null);
      }}
    />
  ) : null;

  const modeButtonStyle = (active: boolean, color?: string) => ({
    padding: "5px 12px",
    borderRadius: 6,
    border: `1px solid ${active ? (color || theme.palette.cyan) + "44" : theme.border.default}`,
    background: active ? `${color || theme.palette.cyan}1a` : "transparent",
    color: active ? (color || theme.palette.cyan) : theme.text.subtle,
    fontSize: sz(11),
    fontFamily: "'IBM Plex Mono', monospace",
    cursor: "pointer" as const,
    transition: "all 0.2s",
  });

  const graphCanvas = state.visibleNodes.length > 0 ? (
    mode === "graph3d" ? (
      <RawGraphCanvas3D
        nodes={state.visibleNodes}
        edges={state.visibleEdges}
        centerUri={state.centerUri}
        highlightedNodes={state.highlightedNodes}
        activePredicate={null}
        onNodeClick={state.handleNodeClick}
        onNodeNavigate={state.handleNodeNavigate}
      />
    ) : (
      <RawGraphCanvas
        nodes={state.visibleNodes}
        edges={state.visibleEdges}
        centerUri={state.centerUri}
        highlightedNodes={state.highlightedNodes}
        activePredicate={null}
        onNodeClick={state.handleNodeClick}
        onNodeNavigate={state.handleNodeNavigate}
      />
    )
  ) : (
    <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      height: "100%",
      color: theme.text.hint,
      fontSize: sz(13),
      fontStyle: "italic",
    }}>
      Open search to find entities
    </div>
  );

  const cascadeCanvas = cascade.nodes.length > 0 ? (
    <CascadeFlowCanvas
      nodes={cascade.nodes}
      edges={cascade.edges}
      depthMap={cascade.depthMap}
      selectedNodeId={cascadeSelected?.id || null}
      onNodeClick={handleCascadeNodeClick}
    />
  ) : (
    <div style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      height: "100%",
      color: theme.text.hint,
      fontSize: sz(13),
      fontStyle: "italic",
    }}>
      Select a chokepoint to trace its cascade
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "var(--page-height)" }}>
      {/* Toolbar */}
      <div style={{
        padding: "8px 28px",
        borderBottom: `1px solid ${theme.border.default}`,
        display: "flex",
        alignItems: "center",
        gap: 8,
      }}>
        {/* Mode toggle */}
        <div style={{ display: "flex", gap: 2 }}>
          <button onClick={() => setMode("graph")} style={modeButtonStyle(mode === "graph")}>
            2D
          </button>
          <button onClick={() => setMode("graph3d")} style={modeButtonStyle(mode === "graph3d")}>
            3D
          </button>
          <button onClick={() => setMode("pressure")} style={modeButtonStyle(mode === "pressure")}>
            Pressure
          </button>
          <button onClick={() => setMode("cascade")} style={modeButtonStyle(mode === "cascade", "#EF4444")}>
            Cascade
          </button>
          <button onClick={() => setMode("tension")} style={modeButtonStyle(mode === "tension", "#F59E0B")}>
            Tension
          </button>
          <button onClick={() => setMode("circular")} style={modeButtonStyle(mode === "circular", "#818CF8")}>
            Circular
          </button>
          <button onClick={() => setMode("power")} style={modeButtonStyle(mode === "power", "#F59E0B")}>
            Power
          </button>
          <button onClick={() => setMode("deathvalley")} style={modeButtonStyle(mode === "deathvalley", "#EF4444")}>
            Death Valley
          </button>
          <button onClick={() => setMode("supplychain")} style={modeButtonStyle(mode === "supplychain", "#F97316")}>
            Supply Chain
          </button>
          <button onClick={() => setMode("landscape")} style={modeButtonStyle(mode === "landscape", "#3B82F6")}>
            Landscape
          </button>
          <button onClick={() => setMode("tailrisk")} style={modeButtonStyle(mode === "tailrisk", "#F97316")}>
            Tail Risk
          </button>
          <button onClick={() => setMode("venture")} style={modeButtonStyle(mode === "venture", "#8B5CF6")}>
            Venture
          </button>
        </div>

        <div style={{ width: 1, height: 20, background: theme.border.default, margin: "0 4px" }} />

        {isGraphMode && (
          <>
            <button
              onClick={() => setShowSearch(!showSearch)}
              style={modeButtonStyle(showSearch)}
            >
              Search
            </button>

            {state.visibleNodes.length > 0 && (
              <button
                onClick={state.handleReset}
                style={{
                  padding: "5px 12px",
                  borderRadius: 6,
                  border: `1px solid ${theme.border.default}`,
                  background: "transparent",
                  color: theme.text.faint,
                  fontSize: sz(11),
                  fontFamily: "'IBM Plex Mono', monospace",
                  cursor: "pointer",
                }}
              >
                Clear
              </button>
            )}

            <div style={{ flex: 1 }}>
              <MarketDynamicsLegend
                categories={state.categories}
                hiddenCategories={state.hiddenCategories}
                onToggle={state.toggleCategory}
              />
            </div>

            {state.isFetching && !showSearch && (
              <span style={{
                fontSize: sz(10),
                fontFamily: "'IBM Plex Mono', monospace",
                color: theme.palette.amber,
              }}>
                loading...
              </span>
            )}

            <span style={{
              fontSize: sz(10),
              fontFamily: "'IBM Plex Mono', monospace",
              color: theme.text.hint,
            }}>
              {state.stats}
            </span>
          </>
        )}

        {mode === "cascade" && (
          <>
            <div style={{ flex: 1 }} />
            {cascade.stats && (
              <span style={{
                fontSize: sz(10),
                fontFamily: "'IBM Plex Mono', monospace",
                color: theme.text.hint,
              }}>
                {cascade.stats}
              </span>
            )}
          </>
        )}

        {(mode === "pressure" || mode === "tension" || mode === "circular" || mode === "power" || mode === "deathvalley" || mode === "supplychain" || mode === "landscape" || mode === "tailrisk" || mode === "venture") && <div style={{ flex: 1 }} />}
      </div>

      {/* Content */}
      {isGraphMode ? (
        <SplitPane
          height="calc(100vh - 160px)"
          panelSide="left"
          panelBorder
          panel={searchPanel}
        >
          <SplitPane
            height="100%"
            panelSide="right"
            panelBorder
            panel={detailPanel}
          >
            {graphCanvas}
          </SplitPane>
        </SplitPane>
      ) : mode === "cascade" ? (
        <div style={{ display: "flex", height: "calc(100vh - 160px)" }}>
          <div style={{
            width: 300,
            flexShrink: 0,
            borderRight: `1px solid ${theme.border.default}`,
            overflowY: "auto",
            background: theme.surface.overlay,
          }}>
            <CascadePanel
              startLabel={cascade.startLabel}
              startUri={cascade.startUri}
              levels={cascade.levels}
              maxDepth={cascade.maxDepth}
              isRunning={cascade.isRunning}
              stats={cascade.stats}
              searchNodes={cascade.searchNodes}
              onStart={cascade.runCascade}
              onDepthChange={cascade.setMaxDepth}
              onReset={cascade.reset}
            />
          </div>
          <div style={{ flex: 1, overflow: "hidden" }}>
            {cascadeCanvas}
          </div>
          {cascadeDetailPanel && (
            <div style={{
              width: 320,
              flexShrink: 0,
              borderLeft: `1px solid ${theme.border.default}`,
              overflowY: "auto",
              background: theme.surface.overlay,
            }}>
              {cascadeDetailPanel}
            </div>
          )}
        </div>
      ) : mode === "venture" ? (
        <VentureFlow
          onEntitySelect={(uri) => {
            setMode("graph");
            state.handleNodeNavigate(uri);
          }}
        />
      ) : mode === "tailrisk" ? (
        <TailRiskExposure
          onEntitySelect={(uri) => {
            setMode("graph");
            state.handleNodeNavigate(uri);
          }}
        />
      ) : mode === "landscape" ? (
        <CompetitiveLandscape
          onOrgSelect={(uri) => {
            setMode("graph");
            state.handleNodeNavigate(uri);
          }}
        />
      ) : mode === "supplychain" ? (
        <SupplyChainChokepoints
          onEntitySelect={(uri) => {
            setMode("graph");
            state.handleNodeNavigate(uri);
          }}
        />
      ) : mode === "deathvalley" ? (
        <EnterpriseDeathValley
          onAppSelect={(uri) => {
            setMode("graph");
            state.handleNodeNavigate(uri);
          }}
        />
      ) : mode === "power" ? (
        <PowerDemandMap
          onClusterSelect={(uri) => {
            setMode("graph");
            state.handleNodeNavigate(uri);
          }}
        />
      ) : mode === "circular" ? (
        <CircularFlowSankey />
      ) : mode === "tension" ? (
        <FinancialTensionChart
          onOrgSelect={(uri) => {
            setMode("graph");
            state.handleNodeNavigate(uri);
          }}
        />
      ) : (
        <RiskPressureMap
          onEntitySelect={(entity) => {
            setMode("graph");
            state.handleNodeNavigate(entity.id);
          }}
        />
      )}
    </div>
  );
}
