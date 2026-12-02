import type { DataProvider } from "./types";
import { mockProvider } from "./mock";
import { genericProvider } from "./generic";
import { datahubGhProvider } from "./datahubgh";

export type { DataProvider, BundleItem, ProviderResult } from "./types";

export function getProvider(name?: string): DataProvider {
  const target = (name ?? process.env.DATA_PROVIDER ?? "mock").toLowerCase();
  switch (target) {
    case "datahubgh":
      return datahubGhProvider;
    case "generic":
      return genericProvider;
    default:
      return mockProvider;
  }
}
