import { useState, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";

const TG = "http://trustgraph.ai/ont/bubble#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

function iri(uri: string) { return { t: "i" as const, i: uri }; }
function termVal(t: { t: string; i?: string; v?: string }): string { return t.i ?? t.v ?? ""; }

export type OrgType = "hyperscaler" | "hardware" | "startup" | "neocloud" | "venture" | "energy" | "other";

const ORG_TYPE_MAP: Record<string, OrgType> = {
  [`${TG}Hyperscaler`]: "hyperscaler",
  [`${TG}HardwareVendor`]: "hardware",
  [`${TG}AIStartup`]: "startup",
  [`${TG}NeoCloud`]: "neocloud",
  [`${TG}VentureFirm`]: "venture",
  [`${TG}EnergyProvider`]: "energy",
};

export interface CompetitorProfile {
  uri: string;
  label: string;
  orgType: OrgType;
  totalCapex: number;
  totalRevenue: number;
  gap: number;
  clusterCount: number;
  totalPowerMW: number;
  constraintCount: number;
}

export interface CompetitiveLandscapeData {
  competitors: CompetitorProfile[];
  isLoading: boolean;
  error: string | null;
}

export function useCompetitiveLandscapeData(): CompetitiveLandscapeData {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<CompetitiveLandscapeData>({
    competitors: [],
    isLoading: true,
    error: null,
  });

  const fetchedRef = useRef("");

  useEffect(() => {
    const key = `${flowId}:${collection}:${generation}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    const api = socket.flow(flowId);
    setState({ competitors: [], isLoading: true, error: null });

    (async () => {
      try {
        const [
          typeTriples,
          labelTriples,
          hasMetricTriples,
          amountTriples,
          operatesTriples,
          powerTriples,
          constrainedTriples,
        ] = await Promise.all([
          api.triplesQuery(undefined, iri(RDF_TYPE), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_LABEL), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}hasFinancialMetric`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}amountUSD`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}operatesCluster`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}powerRequirementMW`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}constrainedBy`), undefined, 2000, collection, ""),
        ]);

        const labelMap = new Map<string, string>();
        for (const t of labelTriples) labelMap.set(termVal(t.s), termVal(t.o));

        const entityTypes = new Map<string, Set<string>>();
        for (const t of typeTriples) {
          const s = termVal(t.s);
          if (!entityTypes.has(s)) entityTypes.set(s, new Set());
          entityTypes.get(s)!.add(termVal(t.o));
        }

        const orgTypeMap = new Map<string, OrgType>();
        for (const [entity, types] of entityTypes) {
          for (const [typeUri, orgType] of Object.entries(ORG_TYPE_MAP)) {
            if (types.has(typeUri)) {
              orgTypeMap.set(entity, orgType);
              break;
            }
          }
        }

        const isOrg = (uri: string) => orgTypeMap.has(uri);
        const orgUris = new Set(orgTypeMap.keys());

        const metricTypeMap = new Map<string, "capex" | "revenue">();
        for (const [entity, types] of entityTypes) {
          if (types.has(`${TG}CapExSpending`)) metricTypeMap.set(entity, "capex");
          else if (types.has(`${TG}SoftwareRevenue`)) metricTypeMap.set(entity, "revenue");
        }

        const amountMap = new Map<string, number>();
        for (const t of amountTriples) amountMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);

        const orgMetrics = new Map<string, string[]>();
        for (const t of hasMetricTriples) {
          const org = termVal(t.s);
          const metric = termVal(t.o);
          if (!isOrg(org)) continue;
          if (!orgMetrics.has(org)) orgMetrics.set(org, []);
          orgMetrics.get(org)!.push(metric);
        }

        const orgClusters = new Map<string, string[]>();
        for (const t of operatesTriples) {
          const org = termVal(t.s);
          const cluster = termVal(t.o);
          if (!orgClusters.has(org)) orgClusters.set(org, []);
          orgClusters.get(org)!.push(cluster);
        }

        const powerMap = new Map<string, number>();
        for (const t of powerTriples) {
          powerMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);
        }

        const constraintCount = new Map<string, number>();
        for (const t of constrainedTriples) {
          const entity = termVal(t.s);
          constraintCount.set(entity, (constraintCount.get(entity) || 0) + 1);
        }

        const competitors: CompetitorProfile[] = [];

        for (const orgUri of orgUris) {
          const metrics = orgMetrics.get(orgUri) || [];
          let totalCapex = 0;
          let totalRevenue = 0;
          for (const mUri of metrics) {
            const amt = amountMap.get(mUri) || 0;
            const mType = metricTypeMap.get(mUri);
            if (mType === "capex") totalCapex += amt;
            else if (mType === "revenue") totalRevenue += amt;
          }

          const clusters = orgClusters.get(orgUri) || [];
          let totalPowerMW = 0;
          let orgConstraints = constraintCount.get(orgUri) || 0;
          for (const c of clusters) {
            totalPowerMW += powerMap.get(c) || 0;
            orgConstraints += constraintCount.get(c) || 0;
          }

          if (totalCapex === 0 && totalRevenue === 0 && clusters.length === 0) continue;

          competitors.push({
            uri: orgUri,
            label: labelMap.get(orgUri) || orgUri.split("#").pop() || orgUri,
            orgType: orgTypeMap.get(orgUri) || "other",
            totalCapex,
            totalRevenue,
            gap: totalRevenue - totalCapex,
            clusterCount: clusters.length,
            totalPowerMW,
            constraintCount: orgConstraints,
          });
        }

        competitors.sort((a, b) => (b.totalCapex + b.totalRevenue) - (a.totalCapex + a.totalRevenue));

        setState({ competitors, isLoading: false, error: null });
      } catch (err) {
        setState({ competitors: [], isLoading: false, error: String(err) });
      }
    })();
  }, [socket, flowId, collection, generation]);

  return state;
}
