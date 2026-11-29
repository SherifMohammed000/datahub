import type { DataProvider } from "./types";
import { mockProvider } from "./mock";
import { hubtelProvider } from "./hubtel";
import { genericProvider } from "./generic";

export type { DataProvider, BundleItem, ProviderResult } from "./types";

export function getProvider(name?: string): DataProvider {
  const target = (name ?? process.env.DATA_PROVIDER ?? "mock").toLowerCase();
  switch (target) {
    case "hubtel":
      return hubtelProvider;
    case "generic":
      return genericProvider;
    default:
      return mockProvider;
  }
}
