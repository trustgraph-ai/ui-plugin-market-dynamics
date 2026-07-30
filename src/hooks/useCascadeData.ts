import { useState, useCallback, useRef, useEffect } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";
import { getTermValue, isUri, processTriples, getLocalName } from "@trustgraph/trustkit";
import type { RawNode, RawEdge } from "@trustgraph/trustkit";
import type { Triple } from "@trustgraph/react-state";

const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

const INFRA_NAMESPACES = [
  "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  "http://www.w3.org/2000/01/rdf-schema#",
  "http://www.w3.org/2002/07/owl#",
  "http://www.w3.org/2004/02/skos/core#",
];

function isCascadePredicate(uri: string): boolean {
  return !INFRA_NAMESPACES.some(ns => uri.startsWith(ns));
}

function makeIriTerm(uri: string) {
  return { t: "i" as const, i: uri };
}

const DEPTH_COLORS = [
  { color: "#EF4444", glow: "#EF444444" },
  { color: "#F97316", glow: "#F9731644" },
  { color: "#FBBF24", glow: "#FBBF2444" },
  { color: "#93C5FD", glow: "#93C5FD44" },
  { color: "#6B7280", glow: "#6B728044" },
];

export interface CascadeLevel {
  depth: number;
  nodeCount: number;
  edgeCount: number;
  color: string;
}

export interface CascadeState {
  nodes: RawNode[];
  edges: RawEdge[];
  depthMap: Map<string, number>;
  levels: CascadeLevel[];
  startUri: string | null;
  startLabel: string;
  maxDepth: number;
  isRunning: boolean;
  stats: string;
}

export function useCascadeData() {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<CascadeState>({
    nodes: [],
    edges: [],
    depthMap: new Map(),
    levels: [],
    startUri: null,
    startLabel: "",
    maxDepth: 3,
    isRunning: false,
    stats: "",
  });

  const abortRef = useRef(false);

  useEffect(() => {
    setState(s => ({
      ...s,
      nodes: [],
      edges: [],
      depthMap: new Map(),
      levels: [],
      startUri: null,
      startLabel: "",
      isRunning: false,
      stats: "",
    }));
  }, [generation, flowId, collection]);

  const runCascade = useCallback(async (startUri: string, maxDepth: number) => {
    abortRef.current = false;

    setState(s => ({ ...s, startUri, maxDepth, isRunning: true, nodes: [], edges: [], depthMap: new Map(), levels: [] }));

    try {
      const api = socket.flow(flowId);

      const depthMap = new Map<string, number>();
      depthMap.set(startUri, 0);

      const allTriples: Triple[] = [];
      const fetchedUris = new Set<string>();

      let currentLevel = [startUri];

      // Fetch start label
      const labelTriples = await api.triplesQuery(
        makeIriTerm(startUri), makeIriTerm(RDFS_LABEL), undefined, 1, collection, "",
      );
      const startLabel = labelTriples.length > 0 ? getTermValue(labelTriples[0].o) : getLocalName(startUri);

      setState(s => ({ ...s, startLabel }));

      for (let depth = 0; depth < maxDepth; depth++) {
        if (abortRef.current || currentLevel.length === 0) break;

        const fetches = currentLevel
          .filter(uri => !fetchedUris.has(uri))
          .map(async (uri) => {
            fetchedUris.add(uri);
            const [outgoing, incoming] = await Promise.all([
              api.triplesQuery(makeIriTerm(uri), undefined, undefined, 500, collection, ""),
              api.triplesQuery(undefined, undefined, makeIriTerm(uri), 500, collection, ""),
            ]);
            return [...outgoing, ...incoming];
          });

        const results = await Promise.all(fetches);
        const levelTriples = results.flat();
        allTriples.push(...levelTriples);

        // Discover new URIs for next level — only follow domain predicates
        const nextLevel: string[] = [];
        for (const triple of levelTriples) {
          const predUri = getTermValue(triple.p);
          if (!isCascadePredicate(predUri)) continue;

          for (const term of [triple.s, triple.o]) {
            if (isUri(term)) {
              const uri = getTermValue(term);
              if (!depthMap.has(uri)) {
                depthMap.set(uri, depth + 1);
                nextLevel.push(uri);
              }
            }
          }
        }

        currentLevel = nextLevel;

        // Fetch labels for newly discovered URIs
        if (nextLevel.length > 0) {
          const labelFetches = nextLevel.slice(0, 200).map(uri =>
            api.triplesQuery(makeIriTerm(uri), makeIriTerm(RDFS_LABEL), undefined, 1, collection, ""),
          );
          const labelResults = await Promise.all(labelFetches);
          allTriples.push(...labelResults.flat());
        }
      }

      if (abortRef.current) return;

      // Process all triples into nodes and edges
      const nodeMap = new Map<string, RawNode>();
      const edgeSet = new Set<string>();
      const edgeList: RawEdge[] = [];
      const predMap = new Map<string, { uri: string; label: string; color: string; count: number }>();

      const domainColors = DEPTH_COLORS.map(c => ({ color: c.color, glow: c.glow }));

      processTriples(allTriples, nodeMap, edgeSet, edgeList, predMap, domainColors);

      // Recolor by depth and filter out rdf:type edges/class nodes
      const classUris = new Set<string>();
      for (const triple of allTriples) {
        if (getTermValue(triple.p) === RDF_TYPE && isUri(triple.o)) {
          classUris.add(getTermValue(triple.o));
        }
      }

      const nodes: RawNode[] = [];
      for (const node of nodeMap.values()) {
        if (classUris.has(node.id)) continue;
        const depth = depthMap.get(node.id);
        if (depth === undefined) continue;
        const depthColor = DEPTH_COLORS[Math.min(depth, DEPTH_COLORS.length - 1)];
        nodes.push({ ...node, color: depthColor.color, glow: depthColor.glow });
      }

      const edges = edgeList.filter(e => {
        if (!isCascadePredicate(e.predicateUri)) return false;
        if (classUris.has(e.from) || classUris.has(e.to)) return false;
        const fromDepth = depthMap.get(e.from);
        const toDepth = depthMap.get(e.to);
        return fromDepth !== undefined && toDepth !== undefined;
      });

      // Build level stats
      const levelCounts = new Map<number, { nodes: number; edges: number }>();
      for (const [, depth] of depthMap) {
        if (!levelCounts.has(depth)) levelCounts.set(depth, { nodes: 0, edges: 0 });
        levelCounts.get(depth)!.nodes++;
      }
      for (const edge of edges) {
        const maxEdgeDepth = Math.max(depthMap.get(edge.from) || 0, depthMap.get(edge.to) || 0);
        if (!levelCounts.has(maxEdgeDepth)) levelCounts.set(maxEdgeDepth, { nodes: 0, edges: 0 });
        levelCounts.get(maxEdgeDepth)!.edges++;
      }

      const levels: CascadeLevel[] = [];
      for (let d = 0; d <= maxDepth; d++) {
        const counts = levelCounts.get(d);
        if (counts) {
          levels.push({
            depth: d,
            nodeCount: counts.nodes,
            edgeCount: counts.edges,
            color: DEPTH_COLORS[Math.min(d, DEPTH_COLORS.length - 1)].color,
          });
        }
      }

      const stats = `${nodes.length} affected · ${edges.length} connections · ${levels.length} levels`;

      setState(s => ({
        ...s,
        nodes,
        edges,
        depthMap,
        levels,
        isRunning: false,
        stats,
      }));

    } catch (err) {
      setState(s => ({ ...s, isRunning: false, stats: `Error: ${err}` }));
    }
  }, [socket, flowId, collection]);

  const setMaxDepth = useCallback((depth: number) => {
    setState(s => ({ ...s, maxDepth: depth }));
  }, []);

  const reset = useCallback(() => {
    abortRef.current = true;
    setState(s => ({
      ...s,
      nodes: [],
      edges: [],
      depthMap: new Map(),
      levels: [],
      startUri: null,
      startLabel: "",
      isRunning: false,
      stats: "",
    }));
  }, []);

  // Search: reuse the label index approach
  const labelsRef = useRef<Map<string, string> | null>(null);
  const labelsBuildingRef = useRef(false);

  useEffect(() => {
    labelsRef.current = null;
    labelsBuildingRef.current = false;
  }, [generation, flowId, collection]);

  const searchNodes = useCallback(async (query: string): Promise<RawNode[]> => {
    if (!labelsRef.current && !labelsBuildingRef.current) {
      labelsBuildingRef.current = true;
      try {
        const api = socket.flow(flowId);
        const labelTriples = await api.triplesQuery(
          undefined, makeIriTerm(RDFS_LABEL), undefined, 10000, collection, "",
        );
        const labels = new Map<string, string>();
        for (const triple of labelTriples) {
          if (isUri(triple.s)) labels.set(getTermValue(triple.s), getTermValue(triple.o));
        }
        labelsRef.current = labels;
      } catch {
        labelsBuildingRef.current = false;
      }
    }

    const labels = labelsRef.current;
    if (!labels || !query.trim()) return [];

    const q = query.toLowerCase();
    const results: RawNode[] = [];
    for (const [uri, label] of labels) {
      if (label.toLowerCase().includes(q)) {
        results.push({
          id: uri,
          label,
          description: "",
          color: "#9CA3AF",
          glow: "#9CA3AF44",
          properties: {},
          outDegree: 0,
          inDegree: 0,
        });
        if (results.length >= 20) break;
      }
    }
    return results;
  }, [socket, flowId, collection]);

  return { ...state, runCascade, setMaxDepth, reset, searchNodes };
}
