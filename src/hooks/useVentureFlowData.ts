import { useState, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";

const TG = "http://trustgraph.ai/ont/bubble#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";

function iri(uri: string) { return { t: "i" as const, i: uri }; }
function termVal(t: { t: string; i?: string; v?: string }): string { return t.i ?? t.v ?? ""; }

export interface VentureDeal {
  uri: string;
  label: string;
  amountUSD: number;
  fiscalPeriod: string;
  isCircular: boolean;
  ownerUri: string;
  ownerLabel: string;
  investors: { uri: string; label: string }[];
}

export interface FundingLink {
  fromUri: string;
  fromLabel: string;
  toUri: string;
  toLabel: string;
}

export interface HardwareLink {
  buyerUri: string;
  buyerLabel: string;
  vendorUri: string;
  vendorLabel: string;
}

export interface VentureFlowData {
  deals: VentureDeal[];
  fundingLinks: FundingLink[];
  hardwareLinks: HardwareLink[];
  totalVenture: number;
  totalCircular: number;
  isLoading: boolean;
  error: string | null;
}

export function useVentureFlowData(): VentureFlowData {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<VentureFlowData>({
    deals: [],
    fundingLinks: [],
    hardwareLinks: [],
    totalVenture: 0,
    totalCircular: 0,
    isLoading: true,
    error: null,
  });

  const fetchedRef = useRef("");

  useEffect(() => {
    const key = `${flowId}:${collection}:${generation}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    const api = socket.flow(flowId);
    setState({ deals: [], fundingLinks: [], hardwareLinks: [], totalVenture: 0, totalCircular: 0, isLoading: true, error: null });

    (async () => {
      try {
        const [
          typeTriples,
          labelTriples,
          hasMetricTriples,
          amountTriples,
          periodTriples,
          investsTriples,
          fundsTriples,
          buysTriples,
        ] = await Promise.all([
          api.triplesQuery(undefined, iri(RDF_TYPE), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_LABEL), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}hasFinancialMetric`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}amountUSD`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}fiscalPeriod`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}investsIn`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}fundsCustomer`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}buysHardwareFrom`), undefined, 2000, collection, ""),
        ]);

        const labelMap = new Map<string, string>();
        for (const t of labelTriples) labelMap.set(termVal(t.s), termVal(t.o));

        const entityTypes = new Map<string, Set<string>>();
        for (const t of typeTriples) {
          const s = termVal(t.s);
          if (!entityTypes.has(s)) entityTypes.set(s, new Set());
          entityTypes.get(s)!.add(termVal(t.o));
        }

        const amountMap = new Map<string, number>();
        for (const t of amountTriples) amountMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);

        const periodMap = new Map<string, string>();
        for (const t of periodTriples) periodMap.set(termVal(t.s), termVal(t.o));

        const metricOwner = new Map<string, string>();
        for (const t of hasMetricTriples) {
          metricOwner.set(termVal(t.o), termVal(t.s));
        }

        const investorMap = new Map<string, string[]>();
        for (const t of investsTriples) {
          const investor = termVal(t.s);
          const deal = termVal(t.o);
          if (!investorMap.has(deal)) investorMap.set(deal, []);
          investorMap.get(deal)!.push(investor);
        }

        const dealTypes = new Set([`${TG}VentureInvestment`, `${TG}CircularDeal`]);
        const deals: VentureDeal[] = [];

        for (const [entity, types] of entityTypes) {
          let isDeal = false;
          let isCircular = false;
          for (const t of types) {
            if (dealTypes.has(t)) { isDeal = true; }
            if (t === `${TG}CircularDeal`) { isCircular = true; }
          }
          if (!isDeal) continue;

          const amount = amountMap.get(entity);
          if (amount === undefined || amount === 0) continue;

          const ownerUri = metricOwner.get(entity) || "";
          const investors = (investorMap.get(entity) || []).map(uri => ({
            uri,
            label: labelMap.get(uri) || uri.split("#").pop() || uri,
          }));

          deals.push({
            uri: entity,
            label: labelMap.get(entity) || entity.split("#").pop() || entity,
            amountUSD: amount,
            fiscalPeriod: periodMap.get(entity) || "",
            isCircular,
            ownerUri,
            ownerLabel: labelMap.get(ownerUri) || ownerUri.split("#").pop() || ownerUri,
            investors,
          });
        }

        deals.sort((a, b) => b.amountUSD - a.amountUSD);

        const lbl = (uri: string) => labelMap.get(uri) || uri.split("#").pop() || uri;

        const fundingLinks: FundingLink[] = fundsTriples.map(t => ({
          fromUri: termVal(t.s),
          fromLabel: lbl(termVal(t.s)),
          toUri: termVal(t.o),
          toLabel: lbl(termVal(t.o)),
        }));

        const hardwareLinks: HardwareLink[] = buysTriples.map(t => ({
          buyerUri: termVal(t.s),
          buyerLabel: lbl(termVal(t.s)),
          vendorUri: termVal(t.o),
          vendorLabel: lbl(termVal(t.o)),
        }));

        const totalVenture = deals.filter(d => !d.isCircular).reduce((s, d) => s + d.amountUSD, 0);
        const totalCircular = deals.filter(d => d.isCircular).reduce((s, d) => s + d.amountUSD, 0);

        setState({ deals, fundingLinks, hardwareLinks, totalVenture, totalCircular, isLoading: false, error: null });
      } catch (err) {
        setState({ deals: [], fundingLinks: [], hardwareLinks: [], totalVenture: 0, totalCircular: 0, isLoading: false, error: String(err) });
      }
    })();
  }, [socket, flowId, collection, generation]);

  return state;
}
