import type { DataProvider } from "./types";
import { mockProvider } from "./mock";
import { genericProvider } from "./generic";
import { dataflowGhProvider } from "./dataflowgh";

export type {
  DataProvider,
  BundleItem,
  ProviderResult,
  ProviderProductItem,
  ProviderBalanceResult,
  ProductAvailabilityResult,
} from "./types";

export function getProvider(name?: string): DataProvider {
  const configured = (process.env.DATA_PROVIDER ?? "mock").toLowerCase();
  const target = (name ?? configured).toLowerCase();
  switch (target) {
    case "dataflowgh":
      return dataflowGhProvider;
    case "datahubgh":
      // Legacy order records from DataHubGH route to the active configured provider (never silent mock in prod)
      return configured === "mock" ? mockProvider : configured === "generic" ? genericProvider : dataflowGhProvider;
    case "generic":
      return genericProvider;
    default:
      return mockProvider;
  }
}
