import { useState, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";

const TG = "http://trustgraph.ai/ont/bubble#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

function iri(uri: string) { return { t: "i" as const, i: uri }; }
function termVal(t: { t: string; i?: string; v?: string }): string { return t.i ?? t.v ?? ""; }

type MetricType = "capex" | "revenue" | "circular" | "venture" | "other";

const CLASS_TYPE_MAP: Record<string, MetricType> = {
  [`${TG}CapExSpending`]: "capex",
  [`${TG}SoftwareRevenue`]: "revenue",
  [`${TG}CircularDeal`]: "circular",
  [`${TG}VentureInvestment`]: "venture",
  [`${TG}FinancialMetric`]: "other",
};

export interface FinancialMetric {
  uri: string;
  label: string;
  type: MetricType;
  amountUSD: number;
  fiscalPeriod: string;
  revenueGapDelta?: number;
  offsetByRevenueUri?: string;
}

export interface OrgFinancials {
  orgUri: string;
  orgLabel: string;
  metrics: FinancialMetric[];
  totalCapex: number;
  totalRevenue: number;
  totalCircular: number;
  gap: number;
}

export interface FinancialTensionData {
  orgs: OrgFinancials[];
  isLoading: boolean;
  error: string | null;
}

export function useFinancialTensionData(): FinancialTensionData {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<FinancialTensionData>({
    orgs: [],
    isLoading: true,
    error: null,
  });

  const fetchedRef = useRef("");

  useEffect(() => {
    const key = `${flowId}:${collection}:${generation}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    const api = socket.flow(flowId);
    setState({ orgs: [], isLoading: true, error: null });

    (async () => {
      try {
        const [hasMetric, amounts, periods, gaps, offsets, types, labels] = await Promise.all([
          api.triplesQuery(undefined, iri(`${TG}hasFinancialMetric`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}amountUSD`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}fiscalPeriod`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}revenueGapDelta`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}offsetByRevenue`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(RDF_TYPE), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_LABEL), undefined, 10000, collection, ""),
        ]);

        const labelMap = new Map<string, string>();
        for (const t of labels) labelMap.set(termVal(t.s), termVal(t.o));

        const typeMap = new Map<string, MetricType>();
        for (const t of types) {
          const mt = CLASS_TYPE_MAP[termVal(t.o)];
          if (mt) typeMap.set(termVal(t.s), mt);
        }

        const amountMap = new Map<string, number>();
        for (const t of amounts) amountMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);

        const periodMap = new Map<string, string>();
        for (const t of periods) periodMap.set(termVal(t.s), termVal(t.o));

        const gapMap = new Map<string, number>();
        for (const t of gaps) gapMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);

        const offsetMap = new Map<string, string>();
        for (const t of offsets) offsetMap.set(termVal(t.s), termVal(t.o));

        const orgMetrics = new Map<string, string[]>();
        const metricToOrg = new Map<string, string>();
        for (const t of hasMetric) {
          const orgUri = termVal(t.s);
          const metricUri = termVal(t.o);
          if (!orgMetrics.has(orgUri)) orgMetrics.set(orgUri, []);
          orgMetrics.get(orgUri)!.push(metricUri);
          metricToOrg.set(metricUri, orgUri);
        }

        // Link revenue entities to orgs via offsetByRevenue
        for (const [capexUri, revenueUri] of offsetMap) {
          const org = metricToOrg.get(capexUri);
          if (org && !metricToOrg.has(revenueUri)) {
            metricToOrg.set(revenueUri, org);
            if (!orgMetrics.has(org)) orgMetrics.set(org, []);
            orgMetrics.get(org)!.push(revenueUri);
          }
        }

        const orgs: OrgFinancials[] = [];
        for (const [orgUri, metricUris] of orgMetrics) {
          const metrics: FinancialMetric[] = [];
          const seen = new Set<string>();

          for (const uri of metricUris) {
            if (seen.has(uri)) continue;
            seen.add(uri);
            const mType = typeMap.get(uri);
            if (!mType) continue;
            const amount = amountMap.get(uri);
            if (amount === undefined || amount === 0) continue;

            metrics.push({
              uri,
              label: labelMap.get(uri) || uri.split("#").pop() || uri,
              type: mType,
              amountUSD: amount,
              fiscalPeriod: periodMap.get(uri) || "",
              revenueGapDelta: gapMap.get(uri),
              offsetByRevenueUri: offsetMap.get(uri),
            });
          }

          if (metrics.length === 0) continue;

          const totalCapex = metrics
            .filter(m => m.type === "capex")
            .reduce((s, m) => s + m.amountUSD, 0);
          const totalRevenue = metrics
            .filter(m => m.type === "revenue")
            .reduce((s, m) => s + m.amountUSD, 0);
          const totalCircular = metrics
            .filter(m => m.type === "circular")
            .reduce((s, m) => s + m.amountUSD, 0);

          orgs.push({
            orgUri,
            orgLabel: labelMap.get(orgUri) || orgUri.split("#").pop() || orgUri,
            metrics,
            totalCapex,
            totalRevenue,
            totalCircular,
            gap: totalRevenue - totalCapex,
          });
        }

        orgs.sort((a, b) => a.gap - b.gap);

        setState({ orgs, isLoading: false, error: null });
      } catch (err) {
        setState({ orgs: [], isLoading: false, error: String(err) });
      }
    })();
  }, [socket, flowId, collection, generation]);

  return state;
}
