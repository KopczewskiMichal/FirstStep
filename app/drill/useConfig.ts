"use client";
import { useSyncExternalStore } from "react";
import { Config, DEFAULT_CONFIG, getConfig, subscribeConfig } from "./settings";

/** Reaktywny odczyt ustawień — komponent przerysuje się po updateConfig(). */
export function useConfig(): Config {
  return useSyncExternalStore(subscribeConfig, getConfig, () => DEFAULT_CONFIG);
}
