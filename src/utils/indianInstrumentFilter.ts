/**
 * SutraScale Indian Market Instrument Filter & Timeframe Lane Guard
 *
 * Enforces two strict institutional invariants across all queries, caches, and UI selectors:
 * 1. Permitted Indian Market Universe ONLY:
 *    - NSE / BSE Broad Indices (NIFTY 50, BANKNIFTY, FINNIFTY, MIDCPNIFTY, SENSEX, BANKEX, INDIA VIX)
 *    - NIFTY 50 Options & Index Derivatives (CE / PE / FUT)
 *    - MCX Energy Futures (CRUDEOIL, CRUDEOILM, NATURALGAS, NATGASMINI)
 *    - MCX Base Metals Futures (COPPER, ZINC, ZINCMINI, ALUMINIUM, ALUMINI, LEAD, LEADMINI, NICKEL)
 *    - ZERO Gold, Silver, Bullion, XAU, XAG, Platinum, or Palladium under any circumstances.
 * 2. Strict Per-Script Timeframe Lane Separation:
 *    - HTF Lane:      1M, 1W, 1D (Higher-Timeframe EOD / Positional vault lane)
 *    - INTRADAY Lane: 15m, 5m, 1m (Intraday minute-bar vault lane)
 */

export type TimeframeLane = "HTF" | "INTRADAY";

export const HTF_TIMEFRAMES = new Set<string>(["1M", "1W", "1D"]);
export const INTRADAY_TIMEFRAMES = new Set<string>(["15m", "5m", "1m", "60m"]);

/**
 * Classifies any timeframe into its strict isolated storage/cache lane.
 */
export function getTimeframeLane(timeframe: string): TimeframeLane {
  const tf = (timeframe || "1D").trim();
  return INTRADAY_TIMEFRAMES.has(tf) ? "INTRADAY" : "HTF";
}

/**
 * Builds an isolated per-script, per-lane cache key so HTF (1M/1W/1D)
 * and INTRADAY (1m/5m/15m) bars never mix for any script.
 */
export function makeScriptLaneKey(symbol: string, timeframe: string): string {
  const normSym = (symbol || "NIFTY 50").trim().toUpperCase();
  return `${normSym}::${getTimeframeLane(timeframe)}`;
}

const BULLION_FORBIDDEN_RE =
  /(GOLD|GOLDM|GOLDGUINEA|GOLDPETAL|GOLDTEN|SILVER|SILVERM|SILVERMIC|BULLION|BULLDEX|MCXBULLDEX|\bXAU\b|\bXAG\b|XAUUSD|XAGUSD|PLATINUM|PALLADIUM)/i;

const PERMITTED_INDEX_PATTERNS: RegExp[] = [
  /^NIFTY(\s*50)?$/i,
  /^NIFTY50$/i,
  /^\^NSEI$/i,
  /^BANK\s*NIFTY$/i,
  /^NIFTY\s*BANK$/i,
  /^\^NSEBANK$/i,
  /^FIN\s*NIFTY$/i,
  /^NIFTY\s*FIN/i,
  /^MIDCP\s*NIFTY$/i,
  /^NIFTY\s*MIDCAP/i,
  /^NIFTY\s*(NEXT\s*50|100|200|500|IT|AUTO|FMCG|PHARMA|METAL|ENERGY|INFRA|PSU)/i,
  /^INDIA\s*VIX$/i,
  /^(BSE\s*)?SENSEX(\s*50)?$/i,
  /^\^BSESN$/i,
  /^BANKEX$/i,
];

const PERMITTED_NIFTY_DERIVATIVE_RE =
  /^NIFTY[0-9A-Z\s_-]*(CE|PE|FUT)$/i;

const PERMITTED_MCX_ENERGY_RE =
  /^(CRUDEOIL|CRUDEOILM|CRUDE\s*OIL|NATURALGAS|NATURAL\s*GAS|NATGASMINI)([0-9A-Z_-]*)$/i;

const PERMITTED_MCX_BASE_METALS_RE =
  /^(COPPER|ZINC|ZINCMINI|ALUMINIUM|ALUMINUM|ALUMINI|LEAD|LEADMINI|NICKEL)([0-9A-Z_-]*)$/i;

/**
 * Hard exclusion check for Gold, Silver, Bullion, and precious metals.
 */
export function isBullionOrExcluded(
  symbol: string,
  segment?: string | null,
  assetClass?: string | null
): boolean {
  const combined = `${symbol || ""} ${segment || ""} ${assetClass || ""}`.trim();
  if (!combined) return true;
  return BULLION_FORBIDDEN_RE.test(combined);
}

/**
 * Returns true ONLY if the instrument belongs to the permitted SutraScale Indian
 * market universe (NSE/BSE indices, NIFTY 50 options/derivatives, MCX energy,
 * MCX base metals) AND passes the hard bullion exclusion guard.
 */
export function isPermittedIndianInstrument(
  symbol: string,
  exchange?: string | null,
  assetClass?: string | null,
  segment?: string | null
): boolean {
  const cleanSym = (symbol || "").trim();
  if (!cleanSym) return false;

  // 1. Absolute hard bullion exclusion (always checked first)
  if (isBullionOrExcluded(cleanSym, segment, assetClass)) {
    return false;
  }

  // 2. NSE / BSE Indices
  if (PERMITTED_INDEX_PATTERNS.some((rx) => rx.test(cleanSym))) {
    return true;
  }

  // 3. NIFTY 50 Options & Index Derivatives
  if (PERMITTED_NIFTY_DERIVATIVE_RE.test(cleanSym)) {
    return true;
  }

  // 4. MCX Energy Futures (Crude Oil, Natural Gas)
  if (PERMITTED_MCX_ENERGY_RE.test(cleanSym)) {
    return true;
  }

  // 5. MCX Base Metals Futures (Copper, Zinc, Aluminium, Lead, Nickel)
  if (PERMITTED_MCX_BASE_METALS_RE.test(cleanSym)) {
    return true;
  }

  // 6. Exchange-tagged NSE/BSE Index fallback (only if bullion-free)
  const exch = (exchange || "").trim().toUpperCase();
  const cls = (assetClass || "").trim().toUpperCase();
  if ((exch === "NSE" || exch === "BSE") && cls === "INDEX") {
    return true;
  }

  return false;
}

/**
 * Filters any list of series descriptors down to strictly permitted Indian instruments.
 */
export function filterPermittedSeries<
  T extends { symbol: string; exchange?: string; assetClass?: string; segment?: string }
>(series: T[]): T[] {
  return series.filter((item) =>
    isPermittedIndianInstrument(item.symbol, item.exchange, item.assetClass, item.segment)
  );
}
