import { useState, useEffect, useRef } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";

const TG = "http://trustgraph.ai/ont/bubble#";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
const RDFS_COMMENT = "http://www.w3.org/2000/01/rdf-schema#comment";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";

function iri(uri: string) { return { t: "i" as const, i: uri }; }
function termVal(t: { t: string; i?: string; v?: string }): string { return t.i ?? t.v ?? ""; }

export interface TailRisk {
  uri: string;
  label: string;
  description: string;
  riskType: string;
  obsolescenceRate: number | null;
  amountUSD: number | null;
  exposedOrgs: ExposedOrg[];
}

export interface ExposedOrg {
  uri: string;
  label: string;
  relationship: string;
  concentration: number;
}

export interface TailRiskData {
  risks: TailRisk[];
  isLoading: boolean;
  error: string | null;
}

const RISK_CLASSES = new Set([
  `${TG}AcceleratedObsolescence`,
  `${TG}ResilienceRisk`,
  `${TG}SinglePointOfFailure`,
  `${TG}GridReliabilityRisk`,
  `${TG}CostOfCapital`,
  `${TG}MacroEconomicFactor`,
  `${TG}PhysicalBottleneck`,
  `${TG}TechnicalLimit`,
  `${TG}RegulatoryBarrier`,
]);

export function useTailRiskData(): TailRiskData {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [state, setState] = useState<TailRiskData>({
    risks: [],
    isLoading: true,
    error: null,
  });

  const fetchedRef = useRef("");

  useEffect(() => {
    const key = `${flowId}:${collection}:${generation}`;
    if (fetchedRef.current === key) return;
    fetchedRef.current = key;

    const api = socket.flow(flowId);
    setState({ risks: [], isLoading: true, error: null });

    (async () => {
      try {
        const [
          typeTriples,
          labelTriples,
          commentTriples,
          vulnerableTriples,
          impactedTriples,
          obsolescenceTriples,
          concentrationTriples,
          amountTriples,
          investsTriples,
        ] = await Promise.all([
          api.triplesQuery(undefined, iri(RDF_TYPE), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_LABEL), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(RDFS_COMMENT), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}vulnerableToRisk`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}impactedByMacro`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}annualObsolescenceRatePercent`), undefined, 500, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}singleSupplierConcentrationPercent`), undefined, 500, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}amountUSD`), undefined, 2000, collection, ""),
          api.triplesQuery(undefined, iri(`${TG}investsIn`), undefined, 2000, collection, ""),
        ]);

        const labelMap = new Map<string, string>();
        for (const t of labelTriples) labelMap.set(termVal(t.s), termVal(t.o));

        const commentMap = new Map<string, string>();
        for (const t of commentTriples) commentMap.set(termVal(t.s), termVal(t.o));

        const entityTypes = new Map<string, Set<string>>();
        for (const t of typeTriples) {
          const s = termVal(t.s);
          if (!entityTypes.has(s)) entityTypes.set(s, new Set());
          entityTypes.get(s)!.add(termVal(t.o));
        }

        const obsolescenceMap = new Map<string, number>();
        for (const t of obsolescenceTriples) {
          obsolescenceMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);
        }

        const concentrationMap = new Map<string, number>();
        for (const t of concentrationTriples) {
          concentrationMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);
        }

        const amountMap = new Map<string, number>();
        for (const t of amountTriples) {
          amountMap.set(termVal(t.s), parseFloat(termVal(t.o)) || 0);
        }

        const riskUris = new Set<string>();
        for (const [entity, types] of entityTypes) {
          for (const t of types) {
            if (RISK_CLASSES.has(t)) { riskUris.add(entity); break; }
          }
        }

        const riskMap = new Map<string, TailRisk>();
        const ensureRisk = (uri: string): TailRisk => {
          if (!riskMap.has(uri)) {
            const types = entityTypes.get(uri) || new Set();
            let riskType = "risk";
            if (types.has(`${TG}AcceleratedObsolescence`)) riskType = "obsolescence";
            else if (types.has(`${TG}CostOfCapital`)) riskType = "cost-of-capital";
            else if (types.has(`${TG}MacroEconomicFactor`)) riskType = "macro";
            else if (types.has(`${TG}SinglePointOfFailure`)) riskType = "spof";
            else if (types.has(`${TG}GridReliabilityRisk`)) riskType = "grid";
            else if (types.has(`${TG}PhysicalBottleneck`)) riskType = "bottleneck";
            else if (types.has(`${TG}TechnicalLimit`)) riskType = "technical";
            else if (types.has(`${TG}RegulatoryBarrier`)) riskType = "regulatory";

            riskMap.set(uri, {
              uri,
              label: labelMap.get(uri) || uri.split("#").pop() || uri,
              description: commentMap.get(uri) || "",
              riskType,
              obsolescenceRate: obsolescenceMap.get(uri) ?? null,
              amountUSD: amountMap.get(uri) ?? null,
              exposedOrgs: [],
            });
          }
          return riskMap.get(uri)!;
        };

        for (const t of vulnerableTriples) {
          const org = termVal(t.s);
          const risk = termVal(t.o);
          if (!riskUris.has(risk)) continue;
          const r = ensureRisk(risk);
          if (!r.exposedOrgs.some(e => e.uri === org)) {
            r.exposedOrgs.push({
              uri: org,
              label: labelMap.get(org) || org.split("#").pop() || org,
              relationship: "vulnerable",
              concentration: concentrationMap.get(org) || 0,
            });
          }
        }

        for (const t of impactedTriples) {
          const org = termVal(t.s);
          const risk = termVal(t.o);
          if (!riskUris.has(risk)) continue;
          const r = ensureRisk(risk);
          if (!r.exposedOrgs.some(e => e.uri === org)) {
            r.exposedOrgs.push({
              uri: org,
              label: labelMap.get(org) || org.split("#").pop() || org,
              relationship: "impacted",
              concentration: 0,
            });
          }
        }

        for (const t of investsTriples) {
          const investor = termVal(t.s);
          const deal = termVal(t.o);
          if (riskUris.has(deal)) {
            const r = ensureRisk(deal);
            if (!r.exposedOrgs.some(e => e.uri === investor)) {
              r.exposedOrgs.push({
                uri: investor,
                label: labelMap.get(investor) || investor.split("#").pop() || investor,
                relationship: "invested",
                concentration: 0,
              });
            }
          }
        }

        const risks = [...riskMap.values()]
          .filter(r => r.exposedOrgs.length > 0)
          .sort((a, b) => b.exposedOrgs.length - a.exposedOrgs.length);

        setState({ risks, isLoading: false, error: null });
      } catch (err) {
        setState({ risks: [], isLoading: false, error: String(err) });
      }
    })();
  }, [socket, flowId, collection, generation]);

  return state;
}
