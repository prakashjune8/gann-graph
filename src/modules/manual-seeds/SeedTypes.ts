export type SeedTier = "HISTORIC" | "INTERMEDIATE" | "INTRADAY";
export type SeedPolarity = "HIGH" | "LOW";
export type SeedLane = "HTF" | "INTRADAY";

export type SeedSymbol = "▲" | "▼" | "◆" | "●" | "★" | "⬡" | "⚑";

export const SEED_SYMBOL_OPTIONS: readonly SeedSymbol[] = ["▲", "▼", "◆", "●", "★", "⬡", "⚑"];

export const SEED_COLOR_HIGH = "#16A34A" as const; // Fixed Bullish Green
export const SEED_COLOR_LOW = "#DC2626" as const;  // Fixed Bearish Red

export interface TieredSeed {
  id: string;
  tier: SeedTier;
  polarity: SeedPolarity;
  lane: SeedLane;
  name: string;
  symbol: SeedSymbol;
  color: typeof SEED_COLOR_HIGH | typeof SEED_COLOR_LOW;
  date: string;
  gridCol: number;
  price: number;
  sourceTimeframe: string;
  resolvedTimeframe: "1D" | "1m";
  originSymbol: string;
  active: boolean;
  visibilityByTimeframe: Record<string, boolean>;
  showOnAllTimeframes?: boolean;
  createdAt: number;
}

export interface ActiveTieredSeedPick {
  tier: SeedTier;
  polarity: SeedPolarity;
  name?: string;
  symbol?: SeedSymbol;
}

export interface SeedPlacementBanner {
  seedId: string;
  tier: SeedTier;
  polarity: SeedPolarity;
  date: string;
  gridCol?: number;
  price: number;
  inspectTimeframe: "1D" | "1m";
  timestamp: number;
}
