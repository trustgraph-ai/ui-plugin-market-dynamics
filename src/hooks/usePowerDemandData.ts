import { useState, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";

const TG = "http://trustgraph.ai/ont/bubble#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

function iri(uri: string) { return { t: "i" as const, i: uri }; }
function termVal(t: { t: string; i?: string; v?: string }): string { return t.i ?? t.v ?? ""; }

export interface PowerSite {
  clusterUri: string;
  clusterLabel: string;
  orgUri: string;
  orgLabel: string;
  powerMW: number;
  lat: number;
  lng: number;
  constraints: string[];
}

export interface PowerDemandData {
  sites: PowerSite[];
  totalDemandMW: number;
  isLoading: boolean;
  error: string | null;
}

export function usePowerDemandData(): PowerDemandData {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<PowerDemandData>({
    sites: [],
    totalDemandMW: 0,
    isLoading: true,
    error: null,
  });

  const fetchedRef = useRef("");

  useEffect(() => {
    const key = `${flowId}:${collection}:${generation}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    const api = socket.flow(flowId);
    setState({ sites: [], totalDemandMW: 0, isLoading: true, error: null });

    (async () => {
      try {
        const [
          operatesTriples,
          powerTriples,
          locationTriples,
          latTriples,
          lngTriples,
          constrainedTriples,
          labelTriples,
        ] = await Promise.all([
          api.triplesQuery(undefined, iri(`${TG}operatesCluster`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}powerRequirementMW`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}location`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}latitude`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}longitude`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}constrainedBy`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_LABEL), undefined, 10000, collection, ""),
        ]);

        const labelMap = new Map<string, string>();
        for (const t of labelTriples) labelMap.set(termVal(t.s), termVal(t.o));

        const orgToCluster = new Map<string, string[]>();
        const clusterToOrg = new Map<string, string>();
        for (const t of operatesTriples) {
          const org = termVal(t.s);
          const cluster = termVal(t.o);
          if (!orgToCluster.has(org)) orgToCluster.set(org, []);
          orgToCluster.get(org)!.push(cluster);
          clusterToOrg.set(cluster, org);
        }

        const powerMap = new Map<string, number>();
        for (const t of powerTriples) {
          powerMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);
        }

        const locationMap = new Map<string, string>();
        for (const t of locationTriples) {
          locationMap.set(termVal(t.s), termVal(t.o));
        }

        const latMap = new Map<string, number>();
        for (const t of latTriples) {
          latMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);
        }

        const lngMap = new Map<string, number>();
        for (const t of lngTriples) {
          lngMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);
        }

        const constraintMap = new Map<string, string[]>();
        for (const t of constrainedTriples) {
          const entity = termVal(t.s);
          const constraint = termVal(t.o);
          if (!constraintMap.has(entity)) constraintMap.set(entity, []);
          constraintMap.get(entity)!.push(labelMap.get(constraint) || constraint);
        }

        const sites: PowerSite[] = [];
        for (const [clusterUri, powerMW] of powerMap) {
          const locUri = locationMap.get(clusterUri);
          if (!locUri) continue;

          const lat = latMap.get(locUri);
          const lng = lngMap.get(locUri);
          if (lat === undefined || lng === undefined) continue;

          const orgUri = clusterToOrg.get(clusterUri) || "";

          sites.push({
            clusterUri,
            clusterLabel: labelMap.get(clusterUri) || clusterUri.split("#").pop() || clusterUri,
            orgUri,
            orgLabel: labelMap.get(orgUri) || orgUri.split("#").pop() || "Unknown",
            powerMW,
            lat,
            lng,
            constraints: constraintMap.get(clusterUri) || [],
          });
        }

        sites.sort((a, b) => b.powerMW - a.powerMW);

        const totalDemandMW = sites.reduce((sum, s) => sum + s.powerMW, 0);

        setState({ sites, totalDemandMW, isLoading: false, error: null });
      } catch (err) {
        setState({ sites: [], totalDemandMW: 0, isLoading: false, error: String(err) });
      }
    })();
  }, [socket, flowId, collection, generation]);

  return state;
}
