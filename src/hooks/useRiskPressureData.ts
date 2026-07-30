import { useState, useEffect, useRef, useMemo } from "react";
import { useSocket } from "@trustgraph/react-provider";
import { useSessionStore, useSettings, useWorkspaceStore } from "@trustgraph/react-state";
import { getTermValue, isUri, getLocalName } from "@trustgraph/trustkit";

const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
const RDFS_COMMENT = "http://www.w3.org/2000/01/rdf-schema#comment";

function makeIriTerm(uri: string) {
  return { t: "i" as const, i: uri };
}

export interface PressureEntity {
  id: string;
  label: string;
  category: string;
  categoryColor: string;
  value: number;
  description: string;
  properties: Record<string, string[]>;
  inDegree: number;
  outDegree: number;
}

export interface PressureCategory {
  id: string;
  label: string;
  color: string;
  entities: PressureEntity[];
  totalValue: number;
}

interface CategoryDef {
  label: string;
  color: string;
  members: string[];
}

const CATEGORIES: CategoryDef[] = [
  { label: "Organizations", color: "#93C5FD", members: ["Organization", "Hyperscaler", "HardwareVendor", "AIStartup", "VentureFirm", "EnergyProvider"] },
  { label: "Infrastructure", color: "#FB923C", members: ["InfrastructureAsset", "ComputeCluster", "PowerGrid", "SupplyChainNode"] },
  { label: "AI / Software", color: "#22D3EE", members: ["AIArtifact", "FoundationModel", "APIEndpoint", "EnterpriseApp"] },
  { label: "Financial", color: "#FCD34D", members: ["FinancialMetric", "CapExSpending", "SoftwareRevenue", "VentureInvestment", "CircularDeal"] },
  { label: "Constraints", color: "#FCA5A5", members: ["Constraint", "PhysicalBottleneck", "TechnicalLimit", "RegulatoryBarrier"] },
  { label: "Resilience Risks", color: "#F87171", members: ["ResilienceRisk", "SinglePointOfFailure", "GridReliabilityRisk", "AcceleratedObsolescence"] },
  { label: "Market Indicators", color: "#C4B5FD", members: ["MarketIndicator", "AdoptionRate", "MacroEconomicFactor", "CostOfCapital", "PriceCommoditization", "SovereignSubsidy", "HistoricalPrecedent"] },
];

const CLASS_TO_CATEGORY = new Map<string, CategoryDef>();
for (const cat of CATEGORIES) {
  for (const cls of cat.members) CLASS_TO_CATEGORY.set(cls, cat);
}

const DEFAULT_CATEGORY: CategoryDef = { label: "Other", color: "#9CA3AF", members: [] };

const AMOUNT_PREDICATES = new Set(["amountUSD", "revenueGapDelta"]);

export function useRiskPressureData() {
  const socket = useSocket();
  const flowId = useSessionStore((s) => s.flowId);
  const { settings } = useSettings();
  const collection = settings.collection;
  const generation = useWorkspaceStore((s) => s.generation);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [entities, setEntities] = useState<PressureEntity[]>([]);
  const fetchedRef = useRef(false);

  useEffect(() => {
    fetchedRef.current = false;
    setEntities([]);
    setIsLoading(true);
  }, [generation, flowId, collection]);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;

    (async () => {
      try {
        const api = socket.flow(flowId);

        const [typeTriples, labelTriples, allTriples] = await Promise.all([
          api.triplesQuery(undefined, makeIriTerm(RDF_TYPE), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, makeIriTerm(RDFS_LABEL), undefined, 10000, collection, ""),
          api.triplesQuery(undefined, undefined, undefined, 20000, collection, ""),
        ]);

        const typeMap = new Map<string, string>();
        const classUris = new Set<string>();
        for (const t of typeTriples) {
          if (isUri(t.s) && isUri(t.o)) {
            typeMap.set(getTermValue(t.s), getTermValue(t.o));
            classUris.add(getTermValue(t.o));
          }
        }

        const labelMap = new Map<string, string>();
        for (const t of labelTriples) {
          if (isUri(t.s)) labelMap.set(getTermValue(t.s), getTermValue(t.o));
        }

        const propsMap = new Map<string, Record<string, string[]>>();
        const inDegrees = new Map<string, number>();
        const outDegrees = new Map<string, number>();

        for (const t of allTriples) {
          const sub = getTermValue(t.s);
          const pred = getTermValue(t.p);
          const obj = getTermValue(t.o);

          if (pred === RDF_TYPE || pred === RDFS_LABEL || pred === RDFS_COMMENT) continue;

          if (!isUri(t.s)) continue;

          if (isUri(t.o)) {
            outDegrees.set(sub, (outDegrees.get(sub) || 0) + 1);
            inDegrees.set(obj, (inDegrees.get(obj) || 0) + 1);
          } else {
            const predName = getLocalName(pred);
            if (!propsMap.has(sub)) propsMap.set(sub, {});
            const props = propsMap.get(sub)!;
            if (!props[predName]) props[predName] = [];
            props[predName].push(obj);
          }
        }

        const result: PressureEntity[] = [];
        for (const [uri, classUri] of typeMap) {
          if (classUris.has(uri)) continue;

          const className = getLocalName(classUri);
          const cat = CLASS_TO_CATEGORY.get(className) || DEFAULT_CATEGORY;
          const props = propsMap.get(uri) || {};
          const inDeg = inDegrees.get(uri) || 0;
          const outDeg = outDegrees.get(uri) || 0;

          let value = inDeg + outDeg;
          const isFinancialCategory = cat.label === "Financial";
          if (isFinancialCategory) {
            for (const predName of AMOUNT_PREDICATES) {
              if (props[predName]) {
                const num = Math.abs(parseFloat(props[predName][0]));
                if (!isNaN(num) && num > value) value = num;
              }
            }
          }

          // Ensure minimum value for visibility
          if (value < 1) value = 1;

          result.push({
            id: uri,
            label: labelMap.get(uri) || getLocalName(uri),
            category: cat.label,
            categoryColor: cat.color,
            value,
            description: "",
            properties: props,
            inDegree: inDeg,
            outDegree: outDeg,
          });
        }

        setEntities(result);
        setIsLoading(false);
      } catch (err) {
        setError(err instanceof Error ? err : new Error(String(err)));
        setIsLoading(false);
      }
    })();
  }, [socket, flowId, collection, generation]);

  const categories = useMemo((): PressureCategory[] => {
    const groups = new Map<string, PressureEntity[]>();
    for (const entity of entities) {
      if (!groups.has(entity.category)) groups.set(entity.category, []);
      groups.get(entity.category)!.push(entity);
    }

    return CATEGORIES
      .filter(cat => groups.has(cat.label))
      .map(cat => {
        const ents = groups.get(cat.label)!;
        ents.sort((a, b) => b.value - a.value);
        return {
          id: cat.label,
          label: cat.label,
          color: cat.color,
          entities: ents,
          totalValue: ents.reduce((sum, e) => sum + e.value, 0),
        };
      })
      .sort((a, b) => b.totalValue - a.totalValue);
  }, [entities]);

  const stats = `${entities.length} entities · ${categories.length} categories`;

  return { entities, categories, isLoading, error, stats };
}
