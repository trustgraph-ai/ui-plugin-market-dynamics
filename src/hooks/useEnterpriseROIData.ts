import { useState, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";

const TG = "http://trustgraph.ai/ont/bubble#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
const RDFS_COMMENT = "http://www.w3.org/2000/01/rdf-schema#comment";
const SKOS_DEFINITION = "http://www.w3.org/2004/02/skos/core#definition";

function iri(uri: string) { return { t: "i" as const, i: uri }; }
function termVal(t: { t: string; i?: string; v?: string }): string { return t.i ?? t.v ?? ""; }

export interface EnterpriseApp {
  uri: string;
  label: string;
  description: string;
  conversionRate: number;
  churnRate: number;
  constraints: string[];
}

export interface EnterpriseROIData {
  apps: EnterpriseApp[];
  avgConversion: number;
  avgChurn: number;
  isLoading: boolean;
  error: string | null;
}

export function useEnterpriseROIData(): EnterpriseROIData {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<EnterpriseROIData>({
    apps: [],
    avgConversion: 0,
    avgChurn: 0,
    isLoading: true,
    error: null,
  });

  const fetchedRef = useRef("");

  useEffect(() => {
    const key = `${flowId}:${collection}:${generation}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    const api = socket.flow(flowId);
    setState({ apps: [], avgConversion: 0, avgChurn: 0, isLoading: true, error: null });

    (async () => {
      try {
        const [
          typeTriples,
          labelTriples,
          commentTriples,
          definitionTriples,
          conversionTriples,
          churnTriples,
          constraintTriples,
        ] = await Promise.all([
          api.triplesQuery(undefined, iri(RDF_TYPE), iri(`${TG}EnterpriseApp`), 500, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_LABEL), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_COMMENT), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(SKOS_DEFINITION), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}pilotToProdConversionRate`), undefined, 500, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}monthlyActiveUserChurn`), undefined, 500, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}constrainedBy`), undefined, 2000, collection, ""),
        ]);

        const appUris = new Set(typeTriples.map(t => termVal(t.s)));

        const labelMap = new Map<string, string>();
        for (const t of labelTriples) labelMap.set(termVal(t.s), termVal(t.o));

        const descMap = new Map<string, string>();
        for (const t of definitionTriples) descMap.set(termVal(t.s), termVal(t.o));
        for (const t of commentTriples) {
          if (!descMap.has(termVal(t.s))) descMap.set(termVal(t.s), termVal(t.o));
        }

        const convMap = new Map<string, number>();
        for (const t of conversionTriples) convMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);

        const churnMap = new Map<string, number>();
        for (const t of churnTriples) churnMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);

        const constraintMap = new Map<string, string[]>();
        for (const t of constraintTriples) {
          const entity = termVal(t.s);
          const constraint = termVal(t.o);
          if (!constraintMap.has(entity)) constraintMap.set(entity, []);
          constraintMap.get(entity)!.push(labelMap.get(constraint) || constraint);
        }

        const apps: EnterpriseApp[] = [];
        for (const uri of appUris) {
          const conv = convMap.get(uri);
          if (conv === undefined) continue;

          apps.push({
            uri,
            label: labelMap.get(uri) || uri.split("#").pop() || uri,
            description: descMap.get(uri) || "",
            conversionRate: conv,
            churnRate: churnMap.get(uri) || 0,
            constraints: constraintMap.get(uri) || [],
          });
        }

        apps.sort((a, b) => a.conversionRate - b.conversionRate);

        const avgConversion = apps.length > 0
          ? apps.reduce((s, a) => s + a.conversionRate, 0) / apps.length
          : 0;
        const avgChurn = apps.length > 0
          ? apps.reduce((s, a) => s + a.churnRate, 0) / apps.length
          : 0;

        setState({ apps, avgConversion, avgChurn, isLoading: false, error: null });
      } catch (err) {
        setState({ apps: [], avgConversion: 0, avgChurn: 0, isLoading: false, error: String(err) });
      }
    })();
  }, [socket, flowId, collection, generation]);

  return state;
}
