import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";
import { useRawGraphState, getTermValue, isUri, getLocalName } from "@trustgraph/trustkit";
import type { RawNode, RawEdge } from "@trustgraph/trustkit";

const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";

export interface ClassCategory {
  id: string;
  label: string;
  color: string;
  glow: string;
  count: number;
}

interface CategoryDef {
  label: string;
  color: string;
  glow: string;
  members: string[];
}

const CATEGORIES: CategoryDef[] = [
  {
    label: "Organizations",
    color: "#93C5FD",
    glow: "#93C5FD44",
    members: ["Organization", "Hyperscaler", "HardwareVendor", "AIStartup", "VentureFirm", "EnergyProvider"],
  },
  {
    label: "Infrastructure",
    color: "#FB923C",
    glow: "#FB923C44",
    members: ["InfrastructureAsset", "ComputeCluster", "PowerGrid", "SupplyChainNode"],
  },
  {
    label: "AI / Software",
    color: "#22D3EE",
    glow: "#22D3EE44",
    members: ["AIArtifact", "FoundationModel", "APIEndpoint", "EnterpriseApp"],
  },
  {
    label: "Financial",
    color: "#FCD34D",
    glow: "#FCD34D44",
    members: ["FinancialMetric", "CapExSpending", "SoftwareRevenue", "VentureInvestment", "CircularDeal"],
  },
  {
    label: "Constraints",
    color: "#FCA5A5",
    glow: "#FCA5A544",
    members: ["Constraint", "PhysicalBottleneck", "TechnicalLimit", "RegulatoryBarrier"],
  },
  {
    label: "Resilience Risks",
    color: "#F87171",
    glow: "#F8717144",
    members: ["ResilienceRisk", "SinglePointOfFailure", "GridReliabilityRisk", "AcceleratedObsolescence"],
  },
  {
    label: "Market Indicators",
    color: "#C4B5FD",
    glow: "#C4B5FD44",
    members: ["MarketIndicator", "AdoptionRate", "MacroEconomicFactor", "CostOfCapital", "PriceCommoditization", "SovereignSubsidy", "HistoricalPrecedent"],
  },
];

const CLASS_TO_CATEGORY = new Map<string, CategoryDef>();
for (const cat of CATEGORIES) {
  for (const cls of cat.members) {
    CLASS_TO_CATEGORY.set(cls, cat);
  }
}

const DEFAULT_CATEGORY: CategoryDef = {
  label: "Other",
  color: "#9CA3AF",
  glow: "#9CA3AF44",
  members: [],
};

function makeIriTerm(uri: string) {
  return { t: "i" as const, i: uri };
}

export function useMarketDynamicsState(startUri?: string) {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const graphState = useRawGraphState({ startUri });

  const [typeMap, setTypeMap] = useState<Map<string, string>>(new Map());
  const [hiddenCategories, setHiddenCategories] = useState<Set<string>>(new Set());
  const fetchedTypes = useRef(false);

  useEffect(() => {
    fetchedTypes.current = false;
    setTypeMap(new Map());
  }, [generation, flowId, collection]);

  useEffect(() => {
    if (fetchedTypes.current) return;
    fetchedTypes.current = true;

    (async () => {
      try {
        const api = socket.flow(flowId);
        const typeTriples = await api.triplesQuery(
          undefined, makeIriTerm(RDF_TYPE), undefined, 10000, collection, "",
        );

        const map = new Map<string, string>();
        for (const triple of typeTriples) {
          if (isUri(triple.s) && isUri(triple.o)) {
            const entityUri = getTermValue(triple.s);
            const classUri = getTermValue(triple.o);
            map.set(entityUri, classUri);
          }
        }
        setTypeMap(map);
      } catch {
        // Type info unavailable — nodes keep default colors
      }
    })();
  }, [socket, flowId, collection, generation]);

  const classNodeUris = useMemo(() => {
    const uris = new Set<string>();
    for (const classUri of typeMap.values()) {
      uris.add(classUri);
    }
    return uris;
  }, [typeMap]);

  const getCategoryForNode = useCallback((nodeUri: string): CategoryDef => {
    const classUri = typeMap.get(nodeUri);
    if (!classUri) return DEFAULT_CATEGORY;
    const className = getLocalName(classUri);
    return CLASS_TO_CATEGORY.get(className) || DEFAULT_CATEGORY;
  }, [typeMap]);

  const coloredNodes = useMemo((): RawNode[] => {
    return graphState.visibleNodes
      .filter(n => !classNodeUris.has(n.id))
      .map(node => {
        const cat = getCategoryForNode(node.id);
        return { ...node, color: cat.color, glow: cat.glow };
      });
  }, [graphState.visibleNodes, getCategoryForNode, classNodeUris]);

  const filteredEdges = useMemo((): RawEdge[] => {
    return graphState.visibleEdges.filter(e => {
      if (e.predicateUri === RDF_TYPE) return false;
      if (classNodeUris.has(e.from) || classNodeUris.has(e.to)) return false;
      return true;
    });
  }, [graphState.visibleEdges, classNodeUris]);

  const categories = useMemo((): ClassCategory[] => {
    const counts = new Map<string, number>();
    for (const node of coloredNodes) {
      const cat = getCategoryForNode(node.id);
      counts.set(cat.label, (counts.get(cat.label) || 0) + 1);
    }

    return CATEGORIES
      .filter(cat => counts.has(cat.label))
      .map(cat => ({
        id: cat.label,
        label: cat.label,
        color: cat.color,
        glow: cat.glow,
        count: counts.get(cat.label) || 0,
      }));
  }, [coloredNodes, getCategoryForNode]);

  const displayNodes = useMemo((): RawNode[] => {
    if (hiddenCategories.size === 0) return coloredNodes;
    return coloredNodes.filter(node => {
      const cat = getCategoryForNode(node.id);
      return !hiddenCategories.has(cat.label);
    });
  }, [coloredNodes, hiddenCategories, getCategoryForNode]);

  const displayEdges = useMemo((): RawEdge[] => {
    if (hiddenCategories.size === 0) return filteredEdges;
    const visibleIds = new Set(displayNodes.map(n => n.id));
    return filteredEdges.filter(e => visibleIds.has(e.from) && visibleIds.has(e.to));
  }, [filteredEdges, hiddenCategories, displayNodes]);

  const toggleCategory = useCallback((categoryLabel: string) => {
    setHiddenCategories(prev => {
      const next = new Set(prev);
      if (next.has(categoryLabel)) next.delete(categoryLabel);
      else next.add(categoryLabel);
      return next;
    });
  }, []);

  const selectedNodeColored = useMemo(() => {
    if (!graphState.selectedNode) return null;
    const cat = getCategoryForNode(graphState.selectedNode.id);
    return { ...graphState.selectedNode, color: cat.color, glow: cat.glow };
  }, [graphState.selectedNode, getCategoryForNode]);

  const stats = `${displayNodes.length} nodes · ${displayEdges.length} edges`;

  return {
    ...graphState,
    visibleNodes: displayNodes,
    visibleEdges: displayEdges,
    selectedNode: selectedNodeColored,
    categories,
    hiddenCategories,
    toggleCategory,
    stats,
    typeMap,
  };
}
