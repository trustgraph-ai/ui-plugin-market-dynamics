import { useState, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";

const TG = "http://trustgraph.ai/ont/bubble#";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

function iri(uri: string) { return { t: "i" as const, i: uri }; }
function termVal(t: { t: string; i?: string; v?: string }): string { return t.i ?? t.v ?? ""; }

export type FlowType = "funds" | "invests" | "buys";

export interface MoneyFlow {
  source: string;
  sourceLabel: string;
  target: string;
  targetLabel: string;
  type: FlowType;
}

export interface CircularFlowData {
  flows: MoneyFlow[];
  circularEntities: Set<string>;
  isLoading: boolean;
  error: string | null;
}

export function useCircularFlowData(): CircularFlowData {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<CircularFlowData>({
    flows: [],
    circularEntities: new Set(),
    isLoading: true,
    error: null,
  });

  const fetchedRef = useRef("");

  useEffect(() => {
    const key = `${flowId}:${collection}:${generation}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    const api = socket.flow(flowId);
    setState({ flows: [], circularEntities: new Set(), isLoading: true, error: null });

    (async () => {
      try {
        const [funds, invests, buys, labels] = await Promise.all([
          api.triplesQuery(undefined, iri(`${TG}fundsCustomer`), undefined, 1000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}investsIn`), undefined, 1000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}buysHardwareFrom`), undefined, 1000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_LABEL), undefined, 10000, collection, ""),
        ]);

        const labelMap = new Map<string, string>();
        for (const t of labels) labelMap.set(termVal(t.s), termVal(t.o));
        const getLabel = (uri: string) => labelMap.get(uri) || uri.split("#").pop() || uri;

        const flows: MoneyFlow[] = [];

        for (const t of funds) {
          flows.push({
            source: termVal(t.s), sourceLabel: getLabel(termVal(t.s)),
            target: termVal(t.o), targetLabel: getLabel(termVal(t.o)),
            type: "funds",
          });
        }
        for (const t of invests) {
          flows.push({
            source: termVal(t.s), sourceLabel: getLabel(termVal(t.s)),
            target: termVal(t.o), targetLabel: getLabel(termVal(t.o)),
            type: "invests",
          });
        }
        for (const t of buys) {
          flows.push({
            source: termVal(t.s), sourceLabel: getLabel(termVal(t.s)),
            target: termVal(t.o), targetLabel: getLabel(termVal(t.o)),
            type: "buys",
          });
        }

        // Detect circular: entity that both provides capital AND receives purchases
        const capitalProviders = new Set<string>();
        const hardwareVendors = new Set<string>();
        for (const f of flows) {
          if (f.type === "funds" || f.type === "invests") capitalProviders.add(f.source);
          if (f.type === "buys") hardwareVendors.add(f.target);
        }
        const circularEntities = new Set<string>();
        for (const uri of capitalProviders) {
          if (hardwareVendors.has(uri)) circularEntities.add(uri);
        }

        setState({ flows, circularEntities, isLoading: false, error: null });
      } catch (err) {
        setState({ flows: [], circularEntities: new Set(), isLoading: false, error: String(err) });
      }
    })();
  }, [socket, flowId, collection, generation]);

  return state;
}
