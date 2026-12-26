/**
 * W.D. Gann Drafting Desk — Data Display Coordinator
 * Module: src/modules/data-display/DataDisplayCoordinator.ts
 *
 * Central execution controller for preparing and coordinating how market data
 * (from the DuckDB vault, CSV uploads, or active trading sessions) is formatted
 * and displayed on the Gann chart.
 *
 * Responsibilities:
 * 1. Data Ingestion & Retrieval Routing (Vault, CSV, Fallback).
 * 2. Multi-Timeframe Aggregation (1D, 1W, 1M, Intraday).
 * 3. K&E 8x8 Grid Formatting & Swing Extraction.
 * 4. Atomic Chart State Dispatch & Viewport Auto-Centering.
 */

import { useGridState } from "../../store/useGridState";
import { sanitizeSwingBalanceDisplayMode } from "../autoscale-v2/SwingBalanceEngine";
import { sanitizeHarmonicResistanceConfig } from "../autoscale-v2/HarmonicBaseResistanceEngine";
import { sanitizeMeasurementScaleMode } from "../line-tools";
import {
  loadScriptWorkspace,
  hasWorkspacesHydratedFromDisk,
  isWorkspaceResetInSession,
  clearWorkspaceResetFlag,
  sanitizeChartMode,
  getChartModeForSymbol,
} from "../../utils/scriptWorkspacePersistence";
import {
  isPermittedIndianInstrument,
  filterPermittedSeries,
  getTimeframeLane,
  getTimeframeMinutes,
  isValidTimeframe,
  normalizeTimeframe,
  makeScriptLaneKey,
  TimeframeLane,
} from "../../utils/indianInstrumentFilter";
import { CandleData, SwingPoint } from "../../types/gann";
import {
  DisplayTimeframe,
  DisplayDatasetRequest,
  DisplaySeriesMetadata,
  DisplayDispatchResult,
  DisplayCoordinatorState,
  AvailableSeriesInfo,
  RawMarketBar,
} from "./DisplayTypes";
import {
  formatBarsForDisplay,
  extractDisplaySwings,
} from "./DisplaySeriesFormatter";
import { aggregateMarketBars } from "./TimeframeAggregator";
import {
  queryVaultCandles,
  listVaultSeries,
  checkVaultUpdate,
  VaultUpdateCheckResult,
} from "./VaultQueryBridge";

class DataDisplayCoordinatorEngine {
  private state: DisplayCoordinatorState = {
    activeSymbol: "NIFTY 50",
    activeTimeframe: "1D",
    availableSeries: [],
    rawBars: [],
    displayCandles: [],
    displaySwings: [],
    metadata: null,
    isLoading: false,
    statusNotice: null,
    isVaultActive: false,
  };

  private listeners: Set<(state: DisplayCoordinatorState) => void> = new Set();
  private autoSyncTimer: any = null;
  private badgeDismissTimer: any = null;
  private isSyncing: boolean = false;
  private requestSeq: number = 0;
  // Tracks the symbol whose workspace & candles are fully loaded so 0-record/in-flight states never wipe disk (P0-1)
  private loadedWorkspaceSymbol: string | null = null;
  private activeRawBars: RawMarketBar[] = [];

  private canPersistWorkspace(): boolean {
    const hasNativeWs =
      typeof window !== "undefined" &&
      typeof (window.pywebview?.api as Record<string, unknown> | undefined)?.load_script_workspaces === "function";
    return !hasNativeWs || hasWorkspacesHydratedFromDisk();
  }

  public saveActiveWorkspaceIfLoaded(): void {
    const sym = this.state.activeSymbol;
    if (sym && this.loadedWorkspaceSymbol === sym && this.canPersistWorkspace()) {
      useGridState.getState().saveCurrentScriptWorkspace(sym, this.state.activeTimeframe);
    }
  }

  /**
   * Clears cached raw bars and coordinator display state (wired to Clear Chart Data — P0-4).
   */
  public clearAll(): void {
    ++this.requestSeq;
    this.loadedWorkspaceSymbol = null;
    this.activeRawBars = [];
    this.laneCache.clear();
    useGridState.setState({ isScriptSwitchInFlight: false });
    this.state = {
      ...this.state,
      isVaultActive: false,
      rawBars: [],
      displayCandles: [],
      displaySwings: [],
      metadata: null,
      isLoading: false,
      statusNotice: null,
    };
    this.notify();
  }

  private pendingPollAfterLoad: boolean = false;

  /**
   * Strict Per-Script, Per-Lane LRU Cache:
   * - "${SYMBOL}::HTF"      -> stores ONLY higher-timeframe (1M / 1W / 1D) vault bars (max 6)
   * - "${SYMBOL}::INTRADAY" -> stores ONLY intraday vault bars (max 1 entry & <= 250,000 bars — P0-4)
   */
  private laneCache: Map<
    string,
    {
      lane: TimeframeLane;
      sourceTimeframe: string;
      rawBars: RawMarketBar[];
    }
  > = new Map();

  private getLaneCacheEntry(key: string) {
    const hit = this.laneCache.get(key);
    if (!hit) return undefined;
    // Promote on read for true LRU eviction (P1-7)
    this.laneCache.delete(key);
    this.laneCache.set(key, hit);
    return hit;
  }

  private setLaneCacheEntry(
    key: string,
    entry: { lane: TimeframeLane; sourceTimeframe: string; rawBars: RawMarketBar[] }
  ): void {
    // Cap INTRADAY bar budget to <= 250,000 bars and max 1 entry to prevent multi-year 1m RAM bloat (P0-4)
    if (entry.lane === "INTRADAY" && entry.rawBars.length > 250_000) {
      return;
    }
    if (this.laneCache.has(key)) {
      this.laneCache.delete(key);
    }
    this.laneCache.set(key, entry);
    const maxForLane = entry.lane === "INTRADAY" ? 1 : 6;
    const laneKeys: string[] = [];
    for (const [k, v] of this.laneCache.entries()) {
      if (v.lane === entry.lane) laneKeys.push(k);
    }
    while (laneKeys.length > maxForLane) {
      const oldest = laneKeys.shift();
      if (oldest) this.laneCache.delete(oldest);
    }
  }

  public subscribe(listener: (state: DisplayCoordinatorState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch (e) {
        console.error("[DataDisplayCoordinator] Listener notification error:", e);
      }
    }
  }

  public getState(): DisplayCoordinatorState {
    return { ...this.state };
  }

  public getActiveMetadata(): DisplaySeriesMetadata | null {
    return this.state.metadata;
  }

  /**
   * Dispatches prepared candles and swings to the core Zustand grid state,
   * triggers scale calibration, and jumps viewport to the latest trading bar.
   */
  private dispatchToChart(
    symbol: string,
    timeframe: DisplayTimeframe,
    candles: CandleData[],
    swings: SwingPoint[],
    source: "vault" | "sample",
    autoJumpToLatest = true
  ): DisplayDispatchResult {
    const gridStore = useGridState.getState();

    if (candles.length === 0) {
      return {
        success: false,
        symbol,
        timeframe,
        candleCount: 0,
        swingCount: 0,
        startDate: "N/A",
        endDate: "N/A",
        source,
        message: "No valid candlestick bars generated for display.",
      };
    }

    // 1. Calculate clean min/max extremes (strictly ignoring NaN, null, or non-positive values)
    let minPrice = Infinity;
    let maxPrice = -Infinity;
    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      if (Number.isFinite(c.low) && c.low > 0 && c.low < minPrice) minPrice = c.low;
      if (Number.isFinite(c.high) && c.high > 0 && c.high > maxPrice) maxPrice = c.high;
    }

    // 2. Dispatch to central Zustand store
    gridStore.setTimePerUnit(timeframe);
    gridStore.setCandles(candles);
    gridStore.setSwingPoints(swings);

    // 3. Auto-center viewport with future projection buffer
    if (autoJumpToLatest) {
      const screenW = typeof window !== "undefined" ? window.innerWidth : 1440;
      const screenH = typeof window !== "undefined" ? window.innerHeight : 900;
      gridStore.jumpToLatest(screenW, screenH);
    }

    const freshGrid = useGridState.getState();
    const startDate = candles[0].timestamp;
    const endDate = candles[candles.length - 1].timestamp;

    const metadata: DisplaySeriesMetadata = {
      symbol,
      timeframe,
      totalBars: candles.length,
      startDate,
      endDate,
      basePrice: freshGrid.basePrice,
      pricePerUnit: freshGrid.pricePerUnit,
      minPrice: Number.isFinite(minPrice) ? minPrice : 0,
      maxPrice: Number.isFinite(maxPrice) ? maxPrice : 0,
      source,
      lastUpdated: new Date().toISOString(),
    };

    this.state = {
      ...this.state,
      activeSymbol: symbol,
      activeTimeframe: timeframe,
      displayCandles: candles,
      displaySwings: swings,
      metadata,
      isLoading: false,
      statusNotice: `Displaying ${candles.length.toLocaleString()} bars (${startDate} to ${endDate})`,
      isVaultActive: source === "vault",
    };

    this.notify();

    return {
      success: true,
      symbol,
      timeframe,
      candleCount: candles.length,
      swingCount: swings.length,
      startDate,
      endDate,
      source,
      message: `Successfully loaded ${candles.length.toLocaleString()} display candles on ${timeframe} timeframe.`,
    };
  }

  /**
   * Queries market data directly from the master DuckDB vault and
   * formats it onto the Gann Chart.
   */
  public async displayVaultSeries(
    request: DisplayDatasetRequest = {}
  ): Promise<DisplayDispatchResult> {
    const symbol = request.symbol || "NIFTY 50";
    const timeframe = request.timeframe || "1D";

    // Hard Indian market whitelist & bullion exclusion guard before any vault query
    if (!isPermittedIndianInstrument(symbol)) {
      return {
        success: false,
        symbol,
        timeframe,
        candleCount: 0,
        swingCount: 0,
        startDate: "N/A",
        endDate: "N/A",
        source: "vault",
        message: `Instrument '${symbol}' is blocked under strict Indian market & bullion exclusion policy.`,
      };
    }

    const reqId = ++this.requestSeq;
    const lane = getTimeframeLane(timeframe);
    const laneKey = makeScriptLaneKey(symbol, timeframe);

    this.state.isLoading = true;
    this.state.statusNotice = `Querying vault for ${symbol} (${timeframe})...`;
    this.notify();

    try {
      const queryRes = await queryVaultCandles(
        symbol,
        request.startDate,
        request.endDate,
        request.limit,
        timeframe
      );

      // Abort stale async response if user already switched symbol or timeframe (P0-8)
      if (reqId !== this.requestSeq) {
        return {
          success: false,
          superseded: true,
          symbol,
          timeframe,
          candleCount: 0,
          swingCount: 0,
          startDate: "N/A",
          endDate: "N/A",
          source: "vault",
          message: "Superseded by newer timeframe/symbol request.",
        };
      }

      if (!queryRes.success || queryRes.candles.length === 0) {
        const gridStore = useGridState.getState();
        gridStore.setTimePerUnit(timeframe);
        gridStore.setCandles([]);
        gridStore.setSwingPoints([]);
        this.state = {
          ...this.state,
          activeSymbol: symbol,
          activeTimeframe: timeframe,
          rawBars: [],
          displayCandles: [],
          displaySwings: [],
          metadata: null,
          isLoading: false,
          statusNotice: queryRes.message || `No ${timeframe} data stored in vault for ${symbol}.`,
        };
        this.notify();
        return {
          success: false,
          symbol,
          timeframe,
          candleCount: 0,
          swingCount: 0,
          startDate: "N/A",
          endDate: "N/A",
          source: "vault",
          message: queryRes.message || `No ${timeframe} records found in vault for ${symbol}.`,
        };
      }

      const resolvedSourceTf = queryRes.sourceTimeframe || timeframe;

      // 1. Multi-timeframe aggregation (strictly blocks 1D -> intraday leakage)
      const aggregatedBars = aggregateMarketBars(queryRes.candles, timeframe);
      if (aggregatedBars.length === 0) {
        const gridStore = useGridState.getState();
        gridStore.setTimePerUnit(timeframe);
        gridStore.setCandles([]);
        gridStore.setSwingPoints([]);
        this.state = {
          ...this.state,
          activeSymbol: symbol,
          activeTimeframe: timeframe,
          rawBars: [],
          displayCandles: [],
          displaySwings: [],
          metadata: null,
          isLoading: false,
          statusNotice: `No ${timeframe} data available for ${symbol} (stored granularity is coarser).`,
        };
        this.notify();
        return {
          success: false,
          symbol,
          timeframe,
          candleCount: 0,
          swingCount: 0,
          startDate: "N/A",
          endDate: "N/A",
          source: "vault",
          message: `No ${timeframe} bars available for ${symbol}.`,
        };
      }

      // Only commit activeRawBars & laneCache after aggregation succeeds; never cache windowed queries (P0-4, P1-7)
      this.activeRawBars = queryRes.candles;
      if (!request.startDate && !request.endDate && !request.limit) {
        this.setLaneCacheEntry(laneKey, {
          lane,
          sourceTimeframe: resolvedSourceTf,
          rawBars: queryRes.candles,
        });
      }

      // 2. K&E 8x8 Grid Formatting with True Natural Calendar Time
      const displayCandles = formatBarsForDisplay(aggregatedBars, timeframe, request.columnSpacing || 2);

      // 3. Dispatch candles first so setCandles calibrates pricePerUnit, then extract swings with fresh PPU + MCX session mins (P2-4)
      const dispatched = this.dispatchToChart(
        symbol,
        timeframe,
        displayCandles,
        [],
        "vault",
        request.autoJumpToLatest ?? true
      );
      const freshGrid = useGridState.getState();
      const swings = extractDisplaySwings(
        displayCandles,
        freshGrid.basePrice,
        freshGrid.pricePerUnit,
        timeframe,
        symbol
      );
      freshGrid.setSwingPoints(swings);
      this.state = { ...this.state, displaySwings: swings };
      this.notify();
      if (this.pendingPollAfterLoad) {
        this.pendingPollAfterLoad = false;
        setTimeout(() => {
          this.pollVaultUpdates().catch(() => {});
        }, 0);
      }
      return { ...dispatched, swingCount: swings.length };
    } catch (err) {
      if (reqId !== this.requestSeq) {
        return {
          success: false,
          superseded: true,
          symbol,
          timeframe,
          candleCount: 0,
          swingCount: 0,
          startDate: "N/A",
          endDate: "N/A",
          source: "vault",
          message: "Superseded request error ignored.",
        };
      }
      // Clear stale outgoing candles/metadata on vault query exception so Symbol A's bars never show under Symbol B (P1-4)
      this.loadedWorkspaceSymbol = null;
      this.activeRawBars = [];
      const gridStore = useGridState.getState();
      gridStore.setCandles([]);
      gridStore.setSwingPoints([]);
      this.state = {
        ...this.state,
        rawBars: [],
        displayCandles: [],
        displaySwings: [],
        metadata: null,
        isLoading: false,
        statusNotice: `Failed to load vault data: ${String(err)}`,
      };
      this.notify();
      return {
        success: false,
        symbol,
        timeframe,
        candleCount: 0,
        swingCount: 0,
        startDate: "N/A",
        endDate: "N/A",
        source: "vault",
        message: `Error loading vault series: ${err instanceof Error ? err.message : String(err)}`,
        error: String(err),
      };
    }
  }

  /**
   * Scans the master DuckDB vault and updates available series descriptors.
   */
  public async refreshAvailableSeries(): Promise<AvailableSeriesInfo[]> {
    try {
      const res = await listVaultSeries();
      if (res.success && res.series) {
        const permitted = filterPermittedSeries(res.series);
        this.state.availableSeries = permitted;
        this.notify();
        return permitted;
      }
    } catch (e) {
      console.warn("[DataDisplayCoordinator] Error refreshing available series:", e);
    }
    return this.state.availableSeries;
  }

  /**
   * Startup initializer: fetches available vault series and loads the persisted
   * active series (defaulting to NIFTY 50 1D). If the vault has 0 records, leaves
   * the chart clean in empty state without loading dummy sample candles.
   */
  public async initializeStartupData(): Promise<DisplayDispatchResult> {
    await this.refreshAvailableSeries();

    let symbol = "NIFTY 50";
    let timeframe: DisplayTimeframe = "1D";

    if (typeof localStorage !== "undefined") {
      const savedSym = localStorage.getItem("gann_active_symbol");
      if (
        savedSym &&
        isPermittedIndianInstrument(savedSym) &&
        (this.state.availableSeries.some((s) => s.symbol === savedSym) || savedSym === "NIFTY 50")
      ) {
        symbol = savedSym;
      }
      const savedTf = localStorage.getItem("gann_active_timeframe");
      if (savedTf && isValidTimeframe(savedTf)) {
        timeframe = (normalizeTimeframe(savedTf) || "1D") as DisplayTimeframe;
      }
    }

    const savedWorkspace = loadScriptWorkspace(symbol);
    if (savedWorkspace?.timeframe && isValidTimeframe(savedWorkspace.timeframe)) {
      timeframe = (normalizeTimeframe(savedWorkspace.timeframe) || timeframe) as DisplayTimeframe;
    }

    this.loadedWorkspaceSymbol = null;
    this.state.activeSymbol = symbol;
    this.state.activeTimeframe = timeframe;
    useGridState.getState().setActiveSymbol(symbol);

    const res = await this.displayVaultSeries({ symbol, timeframe });
    // Guard against superseded same-symbol startup race (e.g., mount + pywebviewready) so active chart/workspace/Undo is never wiped (P0-8)
    if (res.superseded || this.state.activeSymbol !== symbol || this.state.activeTimeframe !== timeframe) {
      return res;
    }
    // Re-read workspace after async vault load — never resurrect a script cleared in-flight via Reset Script to Pure Bar (P0-6)
    const latestWorkspace = isWorkspaceResetInSession(symbol)
      ? null
      : loadScriptWorkspace(symbol) || savedWorkspace;
    clearWorkspaceResetFlag(symbol);
    const gridStore = useGridState.getState();
    if (!res.success) {
      // Clear any stale state to preserve a clean empty prompt (keep loadedWorkspaceSymbol = null so disk is never wiped — P0-1)
      this.loadedWorkspaceSymbol = null;
      gridStore.setCandles([]);
      gridStore.setSwingPoints([]);
      gridStore.resetWorkspaceToPureBarGraph();
      this.activeRawBars = [];
      this.state = {
        ...this.state,
        displayCandles: [],
        displaySwings: [],
        rawBars: [],
        isLoading: false,
        statusNotice: "Vault has 0 records. Load series from Master DuckDB Vault.",
      };
      this.notify();
    } else if (latestWorkspace) {
      // Resume saved work exactly where the user left off on this script, then re-center at restored scale
      gridStore.applyScriptWorkspaceSnapshot(latestWorkspace);
      this.loadedWorkspaceSymbol = symbol;
      const updated = useGridState.getState();
      updated.jumpToLatest(
        updated.screenWidth || window.innerWidth,
        updated.screenHeight || window.innerHeight
      );
    } else {
      // First-time / untouched script open: pure bar graph only, all tools & overlays OFF, freshly auto-fitted
      gridStore.resetWorkspaceToPureBarGraph();
      this.loadedWorkspaceSymbol = symbol;
      const updated = useGridState.getState();
      updated.jumpToLatest(
        updated.screenWidth || window.innerWidth,
        updated.screenHeight || window.innerHeight
      );
    }

    // Schedule: 1/3 Startup check is complete. Now schedule 2/3: Every 3 hours.
    this.startScheduledSync();
    return res;
  }

  /**
   * Switches the active series symbol: saves outgoing script workspace if work was done,
   * queries vault candles, and either resumes the target script's saved work or opens it
   * as a pure bar graph (all tools & menus OFF) if opened for the first time.
   */
  public async setSeries(symbol: string): Promise<DisplayDispatchResult> {
    if (!isPermittedIndianInstrument(symbol)) {
      return {
        success: false,
        symbol,
        timeframe: this.state.activeTimeframe,
        candleCount: 0,
        swingCount: 0,
        startDate: "N/A",
        endDate: "N/A",
        source: "vault",
        message: `Instrument '${symbol}' is excluded under strict Indian market & bullion exclusion policy.`,
      };
    }

    const gridStore = useGridState.getState();
    const outgoingSymbol = this.state.activeSymbol;
    // Save outgoing workspace ONLY if it was fully loaded & persistence is ready (prevents 0-record/in-flight disk wipe — P0-1, P1-3)
    if (outgoingSymbol && this.loadedWorkspaceSymbol === outgoingSymbol && this.canPersistWorkspace()) {
      gridStore.saveCurrentScriptWorkspace(outgoingSymbol, this.state.activeTimeframe);
    }

    // Mark target as in-flight before async fetch so rapid A -> B -> C never saves partial B to disk (P0-1, P0-2)
    this.loadedWorkspaceSymbol = null;

    if (typeof localStorage !== "undefined") {
      localStorage.setItem("gann_active_symbol", symbol);
    }

    const savedWorkspace = loadScriptWorkspace(symbol);
    const targetTf: DisplayTimeframe =
      savedWorkspace?.timeframe && isValidTimeframe(savedWorkspace.timeframe)
        ? ((normalizeTimeframe(savedWorkspace.timeframe) || "1D") as DisplayTimeframe)
        : "1D";

    this.state.activeSymbol = symbol;
    this.state.activeTimeframe = targetTf;
    // Synchronously clear Undo/Redo stacks and outgoing symbol's drawings before switching activeSymbol
    // so an in-flight Ctrl+Z or store mutation can never write Script A's drawings under Script B's key (P0-4, P0-5)
    useGridState.setState({
      isScriptSwitchInFlight: true,
      undoStack: [],
      redoStack: [],
      customAngles: [],
      lineDrawings: [],
      tieredSeeds: [],
      lowestSeed: null,
      highestSeed: null,
      customSeeds: [],
      activeTieredSeedPick: null,
      seedPlacementBanner: null,
      swingPoints: [],
      selectedLineId: null,
      hoveredLineId: null,
      activeLineTool: "NONE",
      chartMode: savedWorkspace ? sanitizeChartMode(savedWorkspace.chartMode) : getChartModeForSymbol(symbol),
      showSwingVisualizer: Boolean(savedWorkspace?.showSwingVisualizer),
      showMechanicalTrend1D: savedWorkspace?.showMechanicalTrend1D === true,
      showMechanicalTrend2D: savedWorkspace?.showMechanicalTrend2D === true,
      showMechanicalTrend3D: savedWorkspace?.showMechanicalTrend3D === true,
      showSwingBalanceLabels: savedWorkspace?.showSwingBalanceLabels === true,
      swingBalanceDisplayMode: sanitizeSwingBalanceDisplayMode(savedWorkspace?.swingBalanceDisplayMode),
      showHarmonicResistance: savedWorkspace?.showHarmonicResistance === true,
      harmonicResistanceConfig: sanitizeHarmonicResistanceConfig(savedWorkspace?.harmonicResistanceConfig),
      isHarmonicResistancePickArmed: false,
      showTopAxis: savedWorkspace?.showTopAxis !== false,
      showBottomAxis: savedWorkspace?.showBottomAxis !== false,
      showLeftAxis: savedWorkspace?.showLeftAxis !== false,
      showRightAxis: savedWorkspace?.showRightAxis !== false,
      isAxisTransparent: savedWorkspace?.isAxisTransparent === true,
      measurementScaleMode: sanitizeMeasurementScaleMode(savedWorkspace?.measurementScaleMode),
    });
    gridStore.setActiveSymbol(symbol);
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("gann_active_timeframe", targetTf);
    }

    // Pre-apply ONLY scale-lock fields before loading target candles so outgoing custom scale never leaks,
    // while deferring full seed/line resync until target candles arrive (prevents A-candle corruption — P0-2)
    if (savedWorkspace && (savedWorkspace.customScaleLocked || savedWorkspace.scaleLockMode === "CUSTOM") && Number.isFinite(savedWorkspace.pricePerUnit) && savedWorkspace.pricePerUnit > 0) {
      useGridState.setState({
        pricePerUnit: savedWorkspace.pricePerUnit,
        autoFitY: false,
        customScaleLocked: true,
        scaleLockMode: "CUSTOM",
      });
    } else {
      useGridState.setState({
        autoFitY: true,
        customScaleLocked: false,
        scaleLockMode: "AUTO_FIT",
      });
    }

    const res = await this.displayVaultSeries({ symbol, timeframe: targetTf });
    // Guard against rapid A -> B -> A symbol/timeframe switch: discard superseded response so it never wipes active view/Undo (P0-8)
    if (res.superseded || this.state.activeSymbol !== symbol || this.state.activeTimeframe !== targetTf) {
      return res;
    }
    const latestWorkspace = isWorkspaceResetInSession(symbol)
      ? null
      : loadScriptWorkspace(symbol) || savedWorkspace;
    clearWorkspaceResetFlag(symbol);
    if (res.success && latestWorkspace) {
      gridStore.applyScriptWorkspaceSnapshot(latestWorkspace);
      this.loadedWorkspaceSymbol = symbol;
      useGridState.setState({ isScriptSwitchInFlight: false });
      const updated = useGridState.getState();
      updated.jumpToLatest(
        updated.screenWidth || window.innerWidth,
        updated.screenHeight || window.innerHeight
      );
    } else if (res.success) {
      gridStore.resetWorkspaceToPureBarGraph();
      this.loadedWorkspaceSymbol = symbol;
      useGridState.setState({ isScriptSwitchInFlight: false });
      const updated = useGridState.getState();
      updated.jumpToLatest(
        updated.screenWidth || window.innerWidth,
        updated.screenHeight || window.innerHeight
      );
    } else {
      // Target vault query failed/0-records: reset visual workspace but keep loadedWorkspaceSymbol = null so disk is never wiped (P0-1)
      this.loadedWorkspaceSymbol = null;
      useGridState.setState({ isScriptSwitchInFlight: false });
      gridStore.resetWorkspaceToPureBarGraph();
    }
    return res;
  }

  /**
   * Changes active display timeframe (1D, 1W, 1M, intraday).
   * Re-queries DuckDB storage whenever switching into/out of intraday timeframes
   * so daily (1D) data NEVER leaks into 60m / 15m / 5m / 1m charts.
   */
  public setTimeframe(rawTimeframe: DisplayTimeframe): DisplayDispatchResult {
    const newTimeframe = (normalizeTimeframe(rawTimeframe) || rawTimeframe) as DisplayTimeframe;

    const targetLane = getTimeframeLane(newTimeframe);
    const laneKey = makeScriptLaneKey(this.state.activeSymbol, newTimeframe);
    const cachedLane = this.getLaneCacheEntry(laneKey);

    // Check whether the isolated per-script lane cache can cleanly serve newTimeframe
    const canServeFromLaneCache = (() => {
      if (!cachedLane || cachedLane.rawBars.length === 0) return false;
      if (cachedLane.lane !== targetLane) return false;
      if (targetLane === "HTF") {
        return cachedLane.sourceTimeframe === "1D" || cachedLane.sourceTimeframe === newTimeframe;
      }
      const srcMin = getTimeframeMinutes(cachedLane.sourceTimeframe) ?? 99999;
      const dstMin = getTimeframeMinutes(newTimeframe) ?? 0;
      return dstMin > 0 && srcMin <= dstMin && dstMin % srcMin === 0;
    })();

    if (!canServeFromLaneCache) {
      const sym = this.state.activeSymbol;
      this.state = { ...this.state, activeTimeframe: newTimeframe };
      // Defer localStorage & setTimePerUnit until vault fetch succeeds so errors roll back cleanly (P1-4)
      void this.displayVaultSeries({ symbol: sym, timeframe: newTimeframe }).then((res) => {
        if (res.superseded) return;
        if (res.success && this.state.activeSymbol === sym && this.state.activeTimeframe === newTimeframe) {
          if (typeof localStorage !== "undefined") {
            localStorage.setItem("gann_active_timeframe", newTimeframe);
          }
          // If a symbol switch was superseded mid-flight by this timeframe click, complete workspace hydration & clear switch flag (Delta P1)
          const stNow = useGridState.getState();
          if (stNow.isScriptSwitchInFlight) {
            const ws = isWorkspaceResetInSession(sym) ? null : loadScriptWorkspace(sym);
            clearWorkspaceResetFlag(sym);
            if (ws) {
              stNow.applyScriptWorkspaceSnapshot(ws);
            }
            this.loadedWorkspaceSymbol = sym;
            useGridState.setState({ isScriptSwitchInFlight: false });
          }
          if (this.loadedWorkspaceSymbol === sym && this.canPersistWorkspace()) {
            useGridState.getState().saveCurrentScriptWorkspace(sym, newTimeframe);
          }
        } else if (!res.success && this.state.activeSymbol === sym && this.state.activeTimeframe === newTimeframe) {
          // Keep toolbar activeTimeframe aligned with cleared empty-state prompt so UI and canvas never desync (P1-3)
          if (useGridState.getState().isScriptSwitchInFlight) {
            useGridState.setState({ isScriptSwitchInFlight: false });
          }
          this.state = { ...this.state, activeTimeframe: newTimeframe, isLoading: false };
          this.notify();
        }
      });
      return {
        success: true,
        symbol: this.state.activeSymbol,
        timeframe: newTimeframe,
        candleCount: 0,
        swingCount: 0,
        startDate: "N/A",
        endDate: "N/A",
        source: "vault",
        message: `Querying ${targetLane} vault lane for ${this.state.activeSymbol} (${newTimeframe})...`,
      };
    }

    if (typeof localStorage !== "undefined") {
      localStorage.setItem("gann_active_timeframe", newTimeframe);
    }
    this.state = { ...this.state, activeTimeframe: newTimeframe };

    // Hydrate strictly from the matching isolated lane cache (HTF or INTRADAY)
    this.activeRawBars = cachedLane!.rawBars;

    // Invalidate any in-flight async vault query since we are fulfilling synchronously
    ++this.requestSeq;

    const aggregatedBars = aggregateMarketBars(this.activeRawBars, newTimeframe);
    if (aggregatedBars.length === 0) {
      const gridStore = useGridState.getState();
      gridStore.setTimePerUnit(newTimeframe);
      gridStore.setCandles([]);
      gridStore.setSwingPoints([]);
      this.activeRawBars = [];
      this.state = {
        ...this.state,
        activeTimeframe: newTimeframe,
        rawBars: [],
        displayCandles: [],
        displaySwings: [],
        metadata: null,
        isLoading: false,
        statusNotice: `No ${newTimeframe} data available for ${this.state.activeSymbol}.`,
      };
      this.notify();
      return {
        success: false,
        symbol: this.state.activeSymbol,
        timeframe: newTimeframe,
        candleCount: 0,
        swingCount: 0,
        startDate: "N/A",
        endDate: "N/A",
        source: "vault",
        message: `No ${newTimeframe} data available for ${this.state.activeSymbol}.`,
      };
    }

    const displayCandles = formatBarsForDisplay(aggregatedBars, newTimeframe);
    const dispatched = this.dispatchToChart(
      this.state.activeSymbol,
      newTimeframe,
      displayCandles,
      [],
      this.state.metadata?.source || "vault",
      true
    );
    const freshGrid = useGridState.getState();
    const swings = extractDisplaySwings(
      displayCandles,
      freshGrid.basePrice,
      freshGrid.pricePerUnit,
      newTimeframe,
      this.state.activeSymbol
    );
    freshGrid.setSwingPoints(swings);
    this.state = { ...this.state, displaySwings: swings };
    this.notify();
    if (dispatched.success && freshGrid.isScriptSwitchInFlight) {
      const symNow = this.state.activeSymbol;
      const ws = isWorkspaceResetInSession(symNow) ? null : loadScriptWorkspace(symNow);
      clearWorkspaceResetFlag(symNow);
      if (ws) {
        freshGrid.applyScriptWorkspaceSnapshot(ws);
      }
      this.loadedWorkspaceSymbol = symNow;
      useGridState.setState({ isScriptSwitchInFlight: false });
    }
    if (dispatched.success && this.loadedWorkspaceSymbol === this.state.activeSymbol && this.canPersistWorkspace()) {
      useGridState.getState().saveCurrentScriptWorkspace(this.state.activeSymbol, newTimeframe);
    }
    return { ...dispatched, swingCount: swings.length };
  }

  /**
   * Drills down from a high-level swing / candle (1M or 1W) into the exact 1D daily candle
   * and centers the viewport horizontally on that bar. Awaits the HTF vault query cleanly
   * if 1D is not yet cached (e.g., when drilling down from an intraday chart).
   */
  public async drillDownTo1D(
    targetDate: string,
    _extremePrice?: number,
    _seedType: "PICK_LOWEST" | "PICK_HIGHEST" | "NONE" = "NONE"
  ): Promise<DisplayDispatchResult> {
    const drillSymbol = this.state.activeSymbol;
    const laneKey = makeScriptLaneKey(drillSymbol, "1D");
    const cachedHtf = this.getLaneCacheEntry(laneKey);
    const res =
      cachedHtf && cachedHtf.lane === "HTF" && cachedHtf.sourceTimeframe === "1D" && cachedHtf.rawBars.length > 0
        ? this.setTimeframe("1D")
        : await this.displayVaultSeries({
            symbol: drillSymbol,
            timeframe: "1D",
            autoJumpToLatest: false,
          });

    // Guard against symbol/timeframe switch during async drill-down (P1-11)
    if (!res.success || res.superseded || this.state.activeSymbol !== drillSymbol || this.state.activeTimeframe !== "1D") {
      return res;
    }

    const gridStore = useGridState.getState();
    const candles1D = gridStore.candles;

    if (candles1D.length === 0) return res;

    // 2. Find matching 1D candle
    let targetCandle = candles1D[0];
    let minDiff = Infinity;
    const cleanTarget = targetDate.trim().slice(0, 10);

    for (const c of candles1D) {
      const cDate = c.timestamp.slice(0, 10);
      if (cDate === cleanTarget) {
        targetCandle = c;
        break;
      }
      const diff = Math.abs(new Date(cDate).getTime() - new Date(cleanTarget).getTime());
      if (Number.isFinite(diff) && diff < minDiff) {
        minDiff = diff;
        targetCandle = c;
      }
    }

    // 3. Center viewport horizontally AND recalibrate vertically on the drilled-down 1D candle (P1-5)
    const screenW = gridStore.screenWidth || (typeof window !== "undefined" ? window.innerWidth : 1440);
    const screenH = gridStore.screenHeight || (typeof window !== "undefined" ? window.innerHeight : 900);
    const targetWorldX = targetCandle.gridCol * gridStore.baseUnit;
    const leftMargin = gridStore.showLeftAxis ? 84 : 0;
    const targetPanX = Math.min(leftMargin, Math.round(screenW / 2 - targetWorldX * gridStore.zoom));
    gridStore.setPanX(targetPanX);
    if (gridStore.autoFitY) {
      gridStore.fitViewportToActiveCandles(targetPanX);
    } else {
      const worldY = gridStore.priceToWorldY(targetCandle.close);
      const topH = gridStore.showTopAxis ? 30 : 0;
      const botH = gridStore.showBottomAxis ? 32 : 0;
      const plotCenterY = topH + (screenH - topH - botH) / 2;
      const targetPanY = Math.max(screenH - botH, Math.round(plotCenterY + worldY * gridStore.zoom));
      gridStore.setPan({ x: targetPanX, y: targetPanY });
    }

    return res;
  }

  /**
   * Resets chart to the built-in rich Japanese candlestick sample dataset.
   */
  public displaySampleSeries(): DisplayDispatchResult {
    // Advance requestSeq, clear cached rawBars & reset workspace so prior script drawings/Undo never bleed (P0-4, P1-11, P2-3)
    ++this.requestSeq;
    this.loadedWorkspaceSymbol = null;
    this.activeRawBars = [];
    useGridState.setState({ isScriptSwitchInFlight: false });
    const gridStore = useGridState.getState();
    gridStore.resetWorkspaceToPureBarGraph();
    gridStore.loadSampleDataset();
    gridStore.jumpToLatest(
      typeof window !== "undefined" ? window.innerWidth : 1440,
      typeof window !== "undefined" ? window.innerHeight : 900
    );

    // Re-read fresh Zustand snapshot after loadSampleDataset() so stale pre-mutation candles never overwrite sample (Delta P1)
    const freshSampleGrid = useGridState.getState();
    const candles = freshSampleGrid.candles;
    const swings = freshSampleGrid.swingPoints;

    return this.dispatchToChart(
      "NIFTY 50 (Sample)",
      "1D",
      candles,
      swings,
      "sample",
      true
    );
  }

  public readonly THREE_HOURS_MS = 3 * 60 * 60 * 1000; // 10,800,000 ms (3 hours)

  /**
   * Schedules a low-resource sync check once every 3 hours after app opening.
   * Completely eradicates continuous short-interval polling to preserve RAM and CPU.
   */
  public startScheduledSync(intervalMs: number = 3 * 60 * 60 * 1000): void {
    // In native PyWebView mode, Python's 3HourVaultSyncDaemon is the single 3-hour sync driver (P2-1)
    if (typeof window !== "undefined" && typeof window.pywebview?.api?.process_drop_inbox === "function") {
      return;
    }
    if (this.autoSyncTimer) return;
    this.autoSyncTimer = setInterval(() => {
      console.info("[DataDisplayCoordinator] Triggering scheduled 3-hour vault sync...");
      this.pollVaultUpdates().catch((err) => {
        console.warn("[DataDisplayCoordinator] Error in scheduled 3-hour vault sync:", err);
      });
    }, intervalMs);
  }

  /**
   * Alias for backward compatibility.
   */
  public startAutoSyncPolling(intervalMs?: number): void {
    this.startScheduledSync(intervalMs || this.THREE_HOURS_MS);
  }

  /**
   * Stops the 3-hour scheduled sync timer.
   */
  public stopScheduledSync(): void {
    if (this.autoSyncTimer) {
      clearInterval(this.autoSyncTimer);
      this.autoSyncTimer = null;
    }
    if (this.badgeDismissTimer) {
      clearTimeout(this.badgeDismissTimer);
      this.badgeDismissTimer = null;
    }
  }

  public stopAutoSyncPolling(): void {
    this.stopScheduledSync();
  }

  /**
   * Executes a lightweight check against the vault backend. If new data is detected
   * for the active series, smoothly updates the chart.
   */
  public async pollVaultUpdates(): Promise<void> {
    if (this.state.isLoading) {
      this.pendingPollAfterLoad = true;
      return;
    }
    if (this.isSyncing) return;
    if (!this.state.isVaultActive && this.state.metadata?.source !== "vault") return;

    const symbol = this.state.activeSymbol;
    const expectedTf = this.state.activeTimeframe;
    const expectedSeq = this.requestSeq;
    const currentCount = this.activeRawBars.length;
    // Compare against latest RAW bar timestamp so 1W/1M period-start dates never trigger spurious 3-hour reloads (P1-12)
    const lastRawBar = this.activeRawBars[this.activeRawBars.length - 1];
    const currentLatestTs =
      (lastRawBar && typeof lastRawBar.timestamp === "string" ? lastRawBar.timestamp : undefined) ||
      this.state.metadata?.endDate;

    try {
      this.isSyncing = true;
      const checkRes = await checkVaultUpdate(symbol, currentCount, currentLatestTs, expectedTf);
      if (
        expectedSeq !== this.requestSeq ||
        this.state.activeSymbol !== symbol ||
        this.state.activeTimeframe !== expectedTf
      ) {
        return;
      }
      if (checkRes.hasUpdate) {
        console.info(`[AutoSync] New vault data detected for ${symbol}: +${checkRes.newBarsCount} new bars (latest: ${checkRes.latestTimestamp}).`);
        await this.applyLiveVaultUpdate(checkRes);
      }
    } catch (err) {
      console.warn("[AutoSync] Error during background vault poll:", err);
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Smoothly applies newly detected vault rows to the active chart without resetting the user's
   * horizontal pan, zoom level, origin (0, 0), or manual lowest/highest seeds.
   */
  public async applyLiveVaultUpdate(updateInfo: VaultUpdateCheckResult): Promise<void> {
    const symbol = this.state.activeSymbol;
    const timeframe = this.state.activeTimeframe;
    const reqId = this.requestSeq;

    const queryRes = await queryVaultCandles(symbol, undefined, undefined, undefined, timeframe);
    if (reqId !== this.requestSeq) return;
    if (!queryRes.success || queryRes.candles.length === 0) return;

    const resolvedSourceTf = queryRes.sourceTimeframe || timeframe;

    // 1. Multi-timeframe aggregation FIRST before writing cache (prevents empty/poisoned cache — P1-7)
    const aggregatedBars = aggregateMarketBars(queryRes.candles, timeframe);
    if (aggregatedBars.length === 0) return;

    this.activeRawBars = queryRes.candles;
    this.setLaneCacheEntry(makeScriptLaneKey(symbol, timeframe), {
      lane: getTimeframeLane(timeframe),
      sourceTimeframe: resolvedSourceTf,
      rawBars: queryRes.candles,
    });

    // 2. K&E 8x8 Grid Formatting
    const displayCandles = formatBarsForDisplay(aggregatedBars, timeframe, 2);

    // 3. Update central Zustand store first so pricePerUnit calibrates, then extract swings (P2-4)
    const gridStore = useGridState.getState();
    gridStore.setTimePerUnit(timeframe);
    gridStore.setCandles(displayCandles);
    const freshGrid = useGridState.getState();
    const swings = extractDisplaySwings(
      displayCandles,
      freshGrid.basePrice,
      freshGrid.pricePerUnit,
      timeframe,
      symbol
    );
    freshGrid.setSwingPoints(swings);

    // 5. If Auto-Fit Y is enabled, adapt the vertical ceiling and centering smoothly
    if (gridStore.autoFitY) {
      gridStore.fitViewportToActiveCandles();
    }

    const updatedGrid = useGridState.getState();
    const startDate = displayCandles[0]?.timestamp || "N/A";
    const endDate = displayCandles[displayCandles.length - 1]?.timestamp || "N/A";

    this.state = {
      ...this.state,
      displayCandles,
      displaySwings: swings,
      metadata: {
        symbol,
        timeframe,
        totalBars: displayCandles.length,
        startDate,
        endDate,
        basePrice: updatedGrid.basePrice,
        pricePerUnit: updatedGrid.pricePerUnit,
        minPrice: updatedGrid.lowestPrice,
        maxPrice: updatedGrid.highestPrice,
        source: "vault",
        lastUpdated: new Date().toISOString(),
      },
      statusNotice: `Vault auto-updated: ${displayCandles.length.toLocaleString()} bars (latest: ${endDate})`,
    };
    this.notify();

    // 6. Show subtle status badge (guarded by timestamp so newer Undo/Redo or canvas toasts are never clobbered — P1-12)
    const newBarsText = updateInfo.newBarsCount > 0 ? `+${updateInfo.newBarsCount} new bars` : "New Data Loaded";
    const badgeTs = Date.now();
    gridStore.setVaultSyncBadge({
      visible: true,
      text: `⚡ Vault Synced: ${newBarsText} (${updateInfo.latestTimestamp || endDate})`,
      timestamp: badgeTs,
    });

    if (this.badgeDismissTimer) clearTimeout(this.badgeDismissTimer);
    this.badgeDismissTimer = setTimeout(() => {
      this.badgeDismissTimer = null;
      const currBadge = useGridState.getState().vaultSyncBadge;
      if (currBadge.timestamp === badgeTs) {
        useGridState.getState().setVaultSyncBadge({ visible: false, text: "", timestamp: 0 });
      }
    }, 4500);

    // 7. Refresh series list in background in case new symbols were dropped
    this.refreshAvailableSeries().catch(() => {});
  }
}

export const DataDisplayCoordinator = new DataDisplayCoordinatorEngine();

if (typeof window !== "undefined") {
  (window as any).DataDisplayCoordinator = DataDisplayCoordinator;
}

// Vite HMR cleanup to prevent orphaned 3-hour timers in dev mode (P2-7)
if ((import.meta as any).hot) {
  (import.meta as any).hot.dispose(() => {
    DataDisplayCoordinator.stopScheduledSync();
  });
}
