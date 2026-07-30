import { useState, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";

const TG = "http://trustgraph.ai/ont/bubble#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

function iri(uri: string) { return { t: "i" as const, i: uri }; }
function termVal(t: { t: string; i?: string; v?: string }): string { return t.i ?? t.v ?? ""; }

export interface Chokepoint {
  uri: string;
  label: string;
  type: "bottleneck" | "spof" | "regulatory" | "resilience";
  dependents: Dependent[];
}

export interface Dependent {
  uri: string;
  label: string;
  concentration: number;
  relationship: "constrainedBy" | "vulnerableToRisk" | "buysHardwareFrom";
}

export interface SupplyChainData {
  chokepoints: Chokepoint[];
  isLoading: boolean;
  error: string | null;
}

const CONSTRAINT_TYPES: Record<string, Chokepoint["type"]> = {
  [`${TG}PhysicalBottleneck`]: "bottleneck",
  [`${TG}SinglePointOfFailure`]: "spof",
  [`${TG}RegulatoryBarrier`]: "regulatory",
  [`${TG}ResilienceRisk`]: "resilience",
  [`${TG}GridReliabilityRisk`]: "resilience",
  [`${TG}AcceleratedObsolescence`]: "resilience",
  [`${TG}TechnicalLimit`]: "bottleneck",
};

export function useSupplyChainData(): SupplyChainData {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<SupplyChainData>({
    chokepoints: [],
    isLoading: true,
    error: null,
  });

  const fetchedRef = useRef("");

  useEffect(() => {
    const key = `${flowId}:${collection}:${generation}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    const api = socket.flow(flowId);
    setState({ chokepoints: [], isLoading: true, error: null });

    (async () => {
      try {
        const [
          constrainedTriples,
          vulnerableTriples,
          buysFromTriples,
          concentrationTriples,
          typeTriples,
          labelTriples,
        ] = await Promise.all([
          api.triplesQuery(undefined, iri(`${TG}constrainedBy`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}vulnerableToRisk`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}buysHardwareFrom`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}singleSupplierConcentrationPercent`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(RDF_TYPE), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_LABEL), undefined, 10000, collection, ""),
        ]);

        const labelMap = new Map<string, string>();
        for (const t of labelTriples) labelMap.set(termVal(t.s), termVal(t.o));

        const typeMap = new Map<string, Set<string>>();
        for (const t of typeTriples) {
          const s = termVal(t.s);
          if (!typeMap.has(s)) typeMap.set(s, new Set());
          typeMap.get(s)!.add(termVal(t.o));
        }

        const concentrationMap = new Map<string, number>();
        for (const t of concentrationTriples) {
          concentrationMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);
        }

        const chokepointMap = new Map<string, Chokepoint>();

        const ensureChokepoint = (uri: string): Chokepoint => {
          if (!chokepointMap.has(uri)) {
            const types = typeMap.get(uri) || new Set();
            let cpType: Chokepoint["type"] = "bottleneck";
            for (const [typeUri, mapped] of Object.entries(CONSTRAINT_TYPES)) {
              if (types.has(typeUri)) { cpType = mapped; break; }
            }
            chokepointMap.set(uri, {
              uri,
              label: labelMap.get(uri) || uri.split("#").pop() || uri,
              type: cpType,
              dependents: [],
            });
          }
          return chokepointMap.get(uri)!;
        };

        for (const t of constrainedTriples) {
          const dependent = termVal(t.s);
          const chokepoint = termVal(t.o);
          const cp = ensureChokepoint(chokepoint);
          cp.dependents.push({
            uri: dependent,
            label: labelMap.get(dependent) || dependent.split("#").pop() || dependent,
            concentration: concentrationMap.get(dependent) || 0,
            relationship: "constrainedBy",
          });
        }

        for (const t of vulnerableTriples) {
          const dependent = termVal(t.s);
          const risk = termVal(t.o);
          const cp = ensureChokepoint(risk);
          if (!cp.dependents.some(d => d.uri === dependent)) {
            cp.dependents.push({
              uri: dependent,
              label: labelMap.get(dependent) || dependent.split("#").pop() || dependent,
              concentration: concentrationMap.get(dependent) || 0,
              relationship: "vulnerableToRisk",
            });
          }
        }

        for (const t of buysFromTriples) {
          const buyer = termVal(t.s);
          const vendor = termVal(t.o);
          const cp = ensureChokepoint(vendor);
          if (!cp.dependents.some(d => d.uri === buyer)) {
            cp.dependents.push({
              uri: buyer,
              label: labelMap.get(buyer) || buyer.split("#").pop() || buyer,
              concentration: concentrationMap.get(buyer) || 0,
              relationship: "buysHardwareFrom",
            });
          }
        }

        const chokepoints = [...chokepointMap.values()]
          .filter(cp => cp.dependents.length > 0)
          .sort((a, b) => b.dependents.length - a.dependents.length);

        setState({ chokepoints, isLoading: false, error: null });
      } catch (err) {
        setState({ chokepoints: [], isLoading: false, error: String(err) });
      }
    })();
  }, [socket, flowId, collection, generation]);

  return state;
}
