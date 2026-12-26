import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useGridState } from "../store/useGridState";
import { useCursorStore } from "../store/useCursorStore";
import { GridTheme } from "../types/gann";
import { verifyKeEAspectRatio, auditCanvasBackingStore } from "../utils/ratioSentinel";
import { normalizeWheelEvent } from "../utils/wheelNormalizer";
import { GridBridge } from "../core-bridge/GridBridge";
import { DataDisplayCoordinator } from "../modules/data-display/DataDisplayCoordinator";
import { MenuBarController, useMenuLabels } from "../modules/menu-bar";
import { getTimeframeMinutes, getTimeframeLane } from "../utils/indianInstrumentFilter";
import { computeMechanicalTrend1D } from "../modules/autoscale-v2/MechanicalTrendEngine";
import { computeMechanicalTrend2D } from "../modules/autoscale-v2/TwoDayMechanicalTrendEngine";
import { computeMechanicalTrend3D } from "../modules/autoscale-v2/ThreeDayMechanicalTrendEngine";
import {
  computeSwingBalanceLegs,
  sliceVisibleSwingBalanceLegs,
  SwingBalanceSourceMode,
} from "../modules/autoscale-v2/SwingBalanceEngine";
import {
  computeHarmonicResistanceLevels,
  findNearestMagnetAnchor,
  MagnetAnchorCandidate,
} from "../modules/autoscale-v2/HarmonicBaseResistanceEngine";
import { getTopRightHudRect } from "../utils/hudGeometry";
import {
  computeCustomAngleEndpoint,
  resolveAngleAnchorPreview,
  resolveAngleDisplayCol,
  isAngleVisibleOnTimeframe,
  hitTestCustomAngles,
  formatAngleLabel,
  getAngleColor,
  parseRatioSpec,
  AngleAnchorPreview,
  CustomGannAngle,
} from "../modules/custom-angles";
import {
  computeImportantDateMarkers,
  computeMonthlyImportantDayBands,
  buildMarkerColMap,
  CATEGORY_PRIORITY,
  resolveDateForGridCol,
  formatShortDate,
  formatCompactDayMonth,
} from "../modules/time-cycles";
import {
  computeTimeByDegreesMarkers,
  TbdDegreeMarker,
} from "../modules/time-by-degrees";
import { renderTransparentOverlaySheet, computeOverlayScreenBounds } from "../modules/transparent-overlay";
import {
  renderMaster360CircleSheet,
  computeMaster360ScreenBounds,
  getMaster360CellValue,
} from "../modules/master-360-circle";
import {
  renderIndependentLineDrawings,
  renderPendingLinePreview,
  formatInrPrice,
  hitTestIndependentLines,
  getLineToolLabel,
  isTwoPointLineTool,
  safeNonNeg,
  formatAnchorCoordinate,
  drawClampedCalloutPill,
  PendingLinePreview,
  IndependentLineDrawing,
  LineHitPart,
} from "../modules/line-tools";
import {
  renderTieredSeedsOnCanvas,
  resolveMagneticSeedPick,
  resolveExact1mTurningBarAsync,
  resolveSeedDisplayColInRange,
  isSeedVisibleOnTimeframe,
  inspectSeedOnTargetTimeframe,
  SeedDiskBridge,
  getDefaultSeedSymbol,
  getFixedSeedColor,
  getTierDisplayName,
} from "../modules/manual-seeds";

// Classic drafting room color palette for Keuffel & Esser 8x8 engineering vellum
const DRAFTING_THEME: GridTheme = {
  paperBackground: "#F7F6F0",           // Vintage warm off-white parchment
  majorGridLine: "rgba(74, 120, 102, 0.60)", // Heavy faded drafting green (1 inch = 96px)
  minorGridLine: "rgba(74, 120, 102, 0.20)", // Light faded drafting green (1/8 inch = 12px)
  axisLine: "rgba(42, 75, 62, 0.85)",        // Bold Cartesian axis line
  swingStepStroke: "#8B1E1E",                 // Traditional crimson drafting ink for swings
  swingStepFill: "rgba(139, 30, 30, 0.12)",
  cursorHighlight: "rgba(33, 115, 70, 0.35)",
  bullishCandle: "#2E7D32",                   // Emerald Bull
  bullishCandleFill: "#E8F5E9",
  bearishCandle: "#C62828",                   // Crimson Bear
  bearishCandleFill: "#C62828",
  wickColor: "#1E2A24",
};

interface DirtyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const GannCanvas: React.FC = () => {
  // Multi-Canvas 4-Tier Layer Refs (Audits 4.1, 4.2 & 4.3 Architecture)
  const containerRef = useRef<HTMLDivElement | null>(null);           // Parent Container (ResizeObserver Root)
  const gridCanvasRef = useRef<HTMLCanvasElement | null>(null);       // Layer 1 (z-index: 10): Grid Pattern & Zero Axes
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);      // Layer 2 (z-index: 20): Candlesticks, Volume, Swings
  const rulerCanvasRef = useRef<HTMLCanvasElement | null>(null);      // Layer 3 (z-index: 25): Static 4-Sided Axis Tracks & Junctions
  const crosshairCanvasRef = useRef<HTMLCanvasElement | null>(null);  // Layer 4 (z-index: 30): Precision Crosshair (Dirty-Rect)

  // Hardware Device Pixel Ratio (DPR) & Logical Viewport State
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number; dpr: number }>({
    width: typeof window !== "undefined" ? window.innerWidth : 1440,
    height: typeof window !== "undefined" ? window.innerHeight : 900,
    dpr: typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
  });

  // Granular Isolated Zustand Selectors (DELTA-P0-02 Remediation)
  // Crucial: GannCanvas does NOT subscribe to cursorGrid, cursorScreen, or cursorWorld to eliminate 60Hz re-render cascades.
  const pan = useGridState((s) => s.pan);
  const zoom = useGridState((s) => s.zoom);
  const baseUnit = useGridState((s) => s.baseUnit);
  const majorUnit = useGridState((s) => s.majorUnit);
  const subdivisions = useGridState((s) => s.subdivisions);
  const chartMode = useGridState((s) => s.chartMode);
  const showSwingVisualizer = useGridState((s) => s.showSwingVisualizer);
  const showMechanicalTrend1D = useGridState((s) => s.showMechanicalTrend1D);
  const showMechanicalTrend2D = useGridState((s) => s.showMechanicalTrend2D);
  const showMechanicalTrend3D = useGridState((s) => s.showMechanicalTrend3D);
  const showSwingBalanceLabels = useGridState((s) => s.showSwingBalanceLabels);
  const swingBalanceDisplayMode = useGridState((s) => s.swingBalanceDisplayMode);
  const showHarmonicResistance = useGridState((s) => s.showHarmonicResistance);
  const harmonicResistanceConfig = useGridState((s) => s.harmonicResistanceConfig);
  const isHarmonicResistancePickArmed = useGridState((s) => s.isHarmonicResistancePickArmed);
  const setHarmonicResistanceConfig = useGridState((s) => s.setHarmonicResistanceConfig);
  const setHarmonicResistancePickArmed = useGridState((s) => s.setHarmonicResistancePickArmed);
  const hrHoverCandidateRef = useRef<MagnetAnchorCandidate | null>(null);
  const showTopAxis = useGridState((s) => s.showTopAxis);
  const showBottomAxis = useGridState((s) => s.showBottomAxis);
  const showLeftAxis = useGridState((s) => s.showLeftAxis);
  const showRightAxis = useGridState((s) => s.showRightAxis);
  const isAxisTransparent = useGridState((s) => s.isAxisTransparent);
  const showCrosshair = useGridState((s) => s.showCrosshair);
  const isHovered = useGridState((s) => s.isHovered);
  const candles = useGridState((s) => s.candles);
  const swingPoints = useGridState((s) => s.swingPoints);
  const validSwings = useMemo(
    () =>
      swingPoints.filter(
        (pt) =>
          Number.isFinite(pt.gridCol) &&
          Number.isFinite(pt.price) &&
          pt.gridCol >= 0 &&
          pt.price >= 0
      ),
    [swingPoints]
  );
  // Standalone W.D. Gann 1-Day, 2-Day & 3-Day Mechanical Trend Lines strictly derived from active lane's loaded candles
  const mechanicalTrend1D = useMemo(
    () => (showMechanicalTrend1D ? computeMechanicalTrend1D(candles) : null),
    [showMechanicalTrend1D, candles]
  );
  const mechanicalTrend2D = useMemo(
    () => (showMechanicalTrend2D ? computeMechanicalTrend2D(candles) : null),
    [showMechanicalTrend2D, candles]
  );
  const mechanicalTrend3D = useMemo(
    () => (showMechanicalTrend3D ? computeMechanicalTrend3D(candles) : null),
    [showMechanicalTrend3D, candles]
  );
  const basePrice = useGridState((s) => s.basePrice);
  const pricePerUnit = useGridState((s) => s.pricePerUnit);
  const priceCeiling = useGridState((s) => s.priceCeiling);
  const highestPrice = useGridState((s) => s.highestPrice);
  // Strict canvas rendering guard: clamp pricePerUnit to physically valid range [0.01, 10000]
  const safePricePerUnit = Number.isFinite(pricePerUnit) && pricePerUnit > 0 && pricePerUnit <= 10000 ? pricePerUnit : 25.0;
  const autoFitY = useGridState((s) => s.autoFitY);
  const panHorizontal = useGridState((s) => s.panHorizontal);
  const panBy = useGridState((s) => s.panBy);
  const zoomAt = useGridState((s) => s.zoomAt);
  const updateCursor = useGridState((s) => s.updateCursor);
  const setHovered = useGridState((s) => s.setHovered);
  const screenToWorld = useGridState((s) => s.screenToWorld);
  const worldToScreen = useGridState((s) => s.worldToScreen);
  const priceToWorldY = useGridState((s) => s.priceToWorldY);
  const worldToPrice = useGridState((s) => s.worldToPrice);
  const activeSeedTool = useGridState((s) => s.activeSeedTool);
  const lowestSeed = useGridState((s) => s.lowestSeed);
  const highestSeed = useGridState((s) => s.highestSeed);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const setActiveSeedTool = useGridState((s) => s.setActiveSeedTool);
  const customAngles = useGridState((s) => s.customAngles);
  const selectedAngleId = useGridState((s) => s.selectedAngleId);
  const hoveredAngleId = useGridState((s) => s.hoveredAngleId);
  const setSelectedAngleId = useGridState((s) => s.setSelectedAngleId);
  const setHoveredAngleId = useGridState((s) => s.setHoveredAngleId);
  const setEditingAngleId = useGridState((s) => s.setEditingAngleId);
  const setAnglePanelOpen = useGridState((s) => s.setAnglePanelOpen);
  const toggleCustomAngleVisibility = useGridState((s) => s.toggleCustomAngleVisibility);
  const deleteCustomAngle = useGridState((s) => s.deleteCustomAngle);
  const isAngleDrawMode = useGridState((s) => s.isAngleDrawMode);
  const setAngleDrawMode = useGridState((s) => s.setAngleDrawMode);
  const selectedAngleKey = useGridState((s) => s.selectedAngleKey);
  const selectedAngleTrend = useGridState((s) => s.selectedAngleTrend);
  const angleSnapMode = useGridState((s) => s.angleSnapMode);
  const addCustomAngle = useGridState((s) => s.addCustomAngle);
  const xAxisTimeMode = useGridState((s) => s.xAxisTimeMode);
  const importantDateToggles = useGridState((s) => s.importantDateToggles);
  const circleDegreeAnchorDate = useGridState((s) => s.circleDegreeAnchorDate);
  const monthlyImportantLookbackMonths = useGridState((s) => s.monthlyImportantLookbackMonths);
  const monthlyZoneToggles = useGridState((s) => s.monthlyZoneToggles);
  const customSeeds = useGridState((s) => s.customSeeds);
  const setActiveCustomSeedPick = useGridState((s) => s.setActiveCustomSeedPick);
  const tieredSeeds = useGridState((s) => s.tieredSeeds);
  const activeTieredSeedPick = useGridState((s) => s.activeTieredSeedPick);
  const seedPlacementBanner = useGridState((s) => s.seedPlacementBanner);
  const addTieredSeed = useGridState((s) => s.addTieredSeed);
  const setActiveTieredSeedPick = useGridState((s) => s.setActiveTieredSeedPick);
  const setSeedPlacementBanner = useGridState((s) => s.setSeedPlacementBanner);
  const hydrateTieredSeedsFromDisk = useGridState((s) => s.hydrateTieredSeedsFromDisk);

  // Hydrate persisted 3-tier seeds from permanent disk (D:\GannMarketVault\tiered_seeds.json) on desktop startup
  useEffect(() => {
    return SeedDiskBridge.onHydrated(() => {
      const sym = DataDisplayCoordinator.getState().activeSymbol || "NIFTY 50";
      hydrateTieredSeedsFromDisk(sym);
    });
  }, [hydrateTieredSeedsFromDisk]);
  const undoLastChange = useGridState((s) => s.undoLastChange);
  const redoLastChange = useGridState((s) => s.redoLastChange);
  const historyRevision = useGridState((s) => s.historyRevision);
  const closeAllToolbarPanels = useGridState((s) => s.closeAllToolbarPanels);
  const transparentOverlay = useGridState((s) => s.transparentOverlay);
  const master360Circle = useGridState((s) => s.master360Circle);
  const lineDrawings = useGridState((s) => s.lineDrawings);
  const activeLineTool = useGridState((s) => s.activeLineTool);
  const measurementScaleMode = useGridState((s) => s.measurementScaleMode);
  const { getLabel: getMenuLabel } = useMenuLabels();
  const selectedLineId = useGridState((s) => s.selectedLineId);
  const hoveredLineId = useGridState((s) => s.hoveredLineId);
  const setActiveLineTool = useGridState((s) => s.setActiveLineTool);
  const addLineDrawing = useGridState((s) => s.addLineDrawing);
  const updateLineDrawingLive = useGridState((s) => s.updateLineDrawingLive);
  const commitLineDrawingDrag = useGridState((s) => s.commitLineDrawingDrag);
  const deleteLineDrawing = useGridState((s) => s.deleteLineDrawing);
  const setSelectedLineId = useGridState((s) => s.setSelectedLineId);
  const setHoveredLineId = useGridState((s) => s.setHoveredLineId);
  const timeByDegrees = useGridState((s) => (s.timeByDegrees.enabled ? s.timeByDegrees : null));
  const tbdEphemerisRevision = useGridState((s) => s.tbdEphemerisRevision);
  const activeSymbol = useGridState((s) => s.activeSymbol) || "NIFTY 50";

  // Swing Balancing (Time + Price Points) consumes the highest active Trend line source (3D > 2D > 1D) strictly within active lane
  const swingBalanceLegs = useMemo(() => {
    if (!showSwingBalanceLabels || candles.length < 2) return [];
    let sourceMode: SwingBalanceSourceMode | null = null;
    let sourceVerts = null;
    if (showMechanicalTrend3D && mechanicalTrend3D) {
      sourceMode = "3D";
      sourceVerts = mechanicalTrend3D.vertices;
    } else if (showMechanicalTrend2D && mechanicalTrend2D) {
      sourceMode = "2D";
      sourceVerts = mechanicalTrend2D.vertices;
    } else if (showMechanicalTrend1D && mechanicalTrend1D) {
      sourceMode = "1D";
      sourceVerts = mechanicalTrend1D.vertices;
    }
    if (!sourceMode || !sourceVerts || sourceVerts.length < 2) return [];
    const lane = getTimeframeLane(timePerUnit || "1D");
    const firstC = candles[0];
    const lastC = candles[candles.length - 1];
    const barsVersion = `${activeSymbol}|${timePerUnit}|${candles.length}|${firstC?.timestamp || ""}|${lastC?.timestamp || ""}|${lastC?.close || 0}`;
    return computeSwingBalanceLegs(sourceVerts, {
      lane,
      sourceMode,
      barsVersion,
      pricePerUnit: safePricePerUnit,
      minBars: 2,
      minTickMove: 0.05,
    });
  }, [
    showSwingBalanceLabels,
    showMechanicalTrend1D,
    showMechanicalTrend2D,
    showMechanicalTrend3D,
    mechanicalTrend1D,
    mechanicalTrend2D,
    mechanicalTrend3D,
    candles,
    timePerUnit,
    activeSymbol,
    safePricePerUnit,
  ]);

  // Harmonic & Multiple Base Resistance & Support Levels (strictly lane-isolated for MAGNET_PICK)
  const harmonicResistanceResult = useMemo(() => {
    if (!showHarmonicResistance) return null;
    const tfKey = (timePerUnit || "1D").toUpperCase();
    const lane: "HTF" | "INTRADAY" =
      tfKey === "1M" || tfKey === "1W" || tfKey === "1D" ? "HTF" : "INTRADAY";
    return computeHarmonicResistanceLevels(harmonicResistanceConfig, { activeLane: lane });
  }, [showHarmonicResistance, harmonicResistanceConfig, timePerUnit]);

  // Memoized Color-Coded Important Date Markers (O(n) only when data/seeds/toggles/timeframe change)
  const importantDateMarkers = useMemo(
    () =>
      computeImportantDateMarkers({
        candles,
        lowestSeed,
        highestSeed,
        tieredSeeds,
        toggles: importantDateToggles,
        timePerUnit,
        activeSymbol,
        circleDegreeAnchorDate,
      }),
    [candles, lowestSeed, highestSeed, tieredSeeds, importantDateToggles, timePerUnit, activeSymbol, circleDegreeAnchorDate]
  );

  // O(1) lookup by gridCol (and date fallback for intraday bars on Solar Cardinal Dates — P2-3)
  const markerByCol = useMemo(
    () => buildMarkerColMap(importantDateMarkers),
    [importantDateMarkers]
  );
  const markerByDate = useMemo(() => {
    const map = new Map<string, (typeof importantDateMarkers)[number]>();
    for (const m of importantDateMarkers) {
      const key = m.date.slice(0, 10);
      const prev = map.get(key);
      if (!prev || CATEGORY_PRIORITY[m.category] > CATEGORY_PRIORITY[prev.category]) {
        map.set(key, m);
      }
    }
    return map;
  }, [importantDateMarkers]);

  // Memoized Monthly Time Period Zone Shaded Bands (3 dedicated push-button modes — strictly 1D chart only)
  const monthlyImportantBands = useMemo(
    () =>
      computeMonthlyImportantDayBands({
        candles,
        activeModes: monthlyZoneToggles,
        timePerUnit,
        lookbackMonths: monthlyImportantLookbackMonths,
        lookAheadDays: 365,
      }),
    [candles, monthlyZoneToggles, timePerUnit, monthlyImportantLookbackMonths]
  );

  // Standalone Time by Degrees (TBD) markers — strictly independent from Seasonal Cycles
  const tbdMarkers = useMemo(
    () =>
      timeByDegrees
        ? computeTimeByDegreesMarkers({
            candles,
            config: timeByDegrees,
            timePerUnit,
            activeSymbol,
            tieredSeeds,
          })
        : [],
    [candles, timeByDegrees, timePerUnit, activeSymbol, tieredSeeds, tbdEphemerisRevision]
  );

  const tbdMarkerByCol = useMemo(() => {
    const map = new Map<number, TbdDegreeMarker[]>();
    for (const m of tbdMarkers) {
      const list = map.get(m.gridCol);
      if (list) list.push(m);
      else map.set(m.gridCol, [m]);
    }
    return map;
  }, [tbdMarkers]);

  const tbdMarkerByDate = useMemo(() => {
    const map = new Map<string, TbdDegreeMarker[]>();
    for (const m of tbdMarkers) {
      const key = m.mappedBarDate.slice(0, 10);
      const list = map.get(key);
      if (list) list.push(m);
      else map.set(key, [m]);
    }
    return map;
  }, [tbdMarkers]);

  const [angleHoverTooltip, setAngleHoverTooltip] = useState<{ angle: CustomGannAngle; x: number; y: number } | null>(null);
  const [angleContextMenu, setAngleContextMenu] = useState<{ angle: CustomGannAngle; x: number; y: number } | null>(null);
  const containerRectRef = useRef<DOMRect | null>(null);
  const anglePreviewRef = useRef<AngleAnchorPreview | null>(null);
  const lastMousePosRef = useRef<{ x: number; y: number } | null>(null);
  const tieredSeedPreviewRef = useRef<{
    screenX: number;
    screenY: number;
    date: string;
    price: number;
    isCandleSnap: boolean;
    polarity: "HIGH" | "LOW";
    tier: "HISTORIC" | "INTERMEDIATE" | "INTRADAY";
  } | null>(null);
  const seedDrilldownAbortRef = useRef<AbortController | null>(null);

  // Abort any in-flight 1m magnetic drilldown query on symbol/timeframe switch or unmount (P0-3)
  useEffect(() => {
    return () => {
      seedDrilldownAbortRef.current?.abort();
      seedDrilldownAbortRef.current = null;
    };
  }, [activeSymbol, timePerUnit]);
  const mouseDownPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });

  // Animation Frame Schedulers
  const animFrameGridRef = useRef<number | null>(null);
  const animFrameChartRef = useRef<number | null>(null);
  const animFrameRulerRef = useRef<number | null>(null);
  const animFrameCrosshairRef = useRef<number | null>(null);

  const [isPanning, setIsPanning] = useState(false);
  // Master Offscreen Canvas Pattern Tile for K&E 8x8 Grid (Audit 4.1 + Phase C/Alpha Pattern Cache)
  const tileCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tileVersionRef = useRef<number>(0);
  const gridPatternRef = useRef<{ tile: HTMLCanvasElement; pattern: CanvasPattern | null; zoom: number; dpr: number; version: number } | null>(null);
  const cachedZoomRef = useRef<number>(-1);
  const cachedDprRef = useRef<number>(-1);
  const cachedGridUnitsRef = useRef<string>("");

  // Dirty-Rectangle Tracker for Crosshair Layer (Audit 4.2 & 4.3 Optimization)
  const prevDirtyRectsRef = useRef<DirtyRect[] | null>(null);
  const prevAngleDrawModeRef = useRef<boolean>(false);
  const prevLineDrawModeRef = useRef<boolean>(false);
  const prevTieredSeedPickRef = useRef<boolean>(false);
  const pendingLineStartRef = useRef<{ col: number; price: number; date?: string } | null>(null);
  const linePreviewRef = useRef<PendingLinePreview | null>(null);
  const draggingLineRef = useRef<{
    lineId: string;
    part: LineHitPart;
    beforeLine: IndependentLineDrawing;
    resolvedStartCol: number;
    resolvedEndCol: number;
    grabCol: number;
    grabPrice: number;
  } | null>(null);
  const [hasPendingLineStart, setHasPendingLineStart] = useState(false);
  const [isDraggingLine, setIsDraggingLine] = useState(false);
  const [lineHoverCursor, setLineHoverCursor] = useState<string | null>(null);

  // Clear pending Trendline start point & revert any active in-flight line drag whenever activeLineTool, activeSymbol, or timePerUnit changes (P1-4)
  useEffect(() => {
    const revertInFlightDrag = () => {
      const drag = draggingLineRef.current;
      if (!drag) return;
      draggingLineRef.current = null;
      const st = useGridState.getState();
      if (st.lineDrawings.some((l) => l.id === drag.lineId)) {
        st.updateLineDrawingLive(drag.lineId, {
          startCol: drag.beforeLine.startCol,
          startPrice: drag.beforeLine.startPrice,
          startDate: drag.beforeLine.startDate,
          endCol: drag.beforeLine.endCol,
          endPrice: drag.beforeLine.endPrice,
          endDate: drag.beforeLine.endDate,
        });
      }
    };
    revertInFlightDrag();
    pendingLineStartRef.current = null;
    linePreviewRef.current = null;
    setHasPendingLineStart(false);
    setIsDraggingLine(false);
    return () => {
      revertInFlightDrag();
      pendingLineStartRef.current = null;
      linePreviewRef.current = null;
    };
  }, [activeLineTool, activeSymbol, timePerUnit]);
  const prevInOverlayCursorRef = useRef<boolean>(false);
  const prevPanZoomRef = useRef<{ panX: number; panY: number; zoom: number }>({
    panX: pan.x,
    panY: pan.y,
    zoom,
  });

  /**
   * Generates or reuses an Offscreen Master Tile for the K&E 8x8 Grid.
   * DPR-Aware Hardware Tiling: Re-renders ONLY when zoom scale or DPR changes, NOT on pan.
   */
  const getGridTile = useCallback(
    (currentZoom: number, currentDpr: number) => {
      let tile = tileCanvasRef.current;
      if (!tile) {
        tile = document.createElement("canvas");
        tileCanvasRef.current = tile;
      }

      const unitsKey = `${majorUnit}:${baseUnit}:${subdivisions}`;
      if (
        cachedZoomRef.current === currentZoom &&
        cachedDprRef.current === currentDpr &&
        cachedGridUnitsRef.current === unitsKey &&
        tile.width > 0
      ) {
        return tile;
      }

      cachedZoomRef.current = currentZoom;
      cachedDprRef.current = currentDpr;
      cachedGridUnitsRef.current = unitsKey;
      tileVersionRef.current += 1;
      const scaledMajor = majorUnit * currentZoom;
      const scaledMinor = baseUnit * currentZoom;

      const exactTileW = majorUnit * currentZoom * currentDpr;
      const physicalTileW = Math.max(8, Math.round(exactTileW));
      const physicalTileH = physicalTileW;
      tile.width = physicalTileW;
      tile.height = physicalTileH;

      const tCtx = tile.getContext("2d", { alpha: false });
      if (!tCtx) return tile;

      tCtx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);

      // 1. Vintage Paper Background
      tCtx.fillStyle = DRAFTING_THEME.paperBackground;
      tCtx.fillRect(0, 0, scaledMajor, scaledMajor);

      // 2. Minor Grid Lines (interior 7 lines at 1/8th inch intervals)
      tCtx.lineWidth = 1;
      tCtx.strokeStyle = DRAFTING_THEME.minorGridLine;
      tCtx.beginPath();
      for (let i = 1; i < subdivisions; i++) {
        const pos = Math.round(i * scaledMinor) + 0.5;
        tCtx.moveTo(pos, 0);
        tCtx.lineTo(pos, scaledMajor);
        tCtx.moveTo(0, pos);
        tCtx.lineTo(scaledMajor, pos);
      }
      tCtx.stroke();

      // 3. Major Grid Lines (1-inch outer grid lines)
      tCtx.lineWidth = 1.25;
      tCtx.strokeStyle = DRAFTING_THEME.majorGridLine;
      tCtx.beginPath();
      tCtx.moveTo(0.5, 0);
      tCtx.lineTo(0.5, scaledMajor);
      tCtx.moveTo(0, 0.5);
      tCtx.lineTo(scaledMajor, 0.5);
      tCtx.stroke();

      return tile;
    },
    [majorUnit, baseUnit, subdivisions]
  );

  /**
   * LAYER 1 (z-index: 10): Background & K&E 8x8 Grid
   * Hardware-Accelerated Pattern Blitting (Audit 4.1 Resolution)
   * Redraws ONLY on pan/zoom.
   */
  const renderGrid = useCallback(() => {
    const canvas = gridCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const roundPanX = Math.round(pan.x);
    const roundPanY = Math.round(pan.y);

    // 1. Hardware Pattern Blit via Offscreen Master Tile with Fractional Drift Compensation (GAMMA-P0-01)
    // Strictly culled to Quadrant I (+x >= 0, +y >= 0) anchored at origin (0, 0)
    ctx.fillStyle = DRAFTING_THEME.paperBackground;
    ctx.fillRect(0, 0, width, height);

    const q1Left = Math.max(0, roundPanX);
    const q1Bottom = Math.min(height, roundPanY);
    const q1Width = Math.max(0, width - q1Left);
    const q1Height = Math.max(0, q1Bottom);

    if (q1Width > 0 && q1Height > 0) {
      const exactTileW = majorUnit * zoom * dpr;
      const tile = getGridTile(zoom, dpr);
      const physicalTileW = tile.width || Math.max(8, Math.round(exactTileW));
      const scaleComp = exactTileW / physicalTileW;

      ctx.save();
      ctx.beginPath();
      ctx.rect(q1Left, 0, q1Width, q1Height);
      ctx.clip();

      ctx.scale(scaleComp, scaleComp);

      let pattern: CanvasPattern | null = null;
      if (
        gridPatternRef.current &&
        gridPatternRef.current.tile === tile &&
        gridPatternRef.current.zoom === zoom &&
        gridPatternRef.current.dpr === dpr &&
        gridPatternRef.current.version === tileVersionRef.current
      ) {
        pattern = gridPatternRef.current.pattern;
      } else {
        pattern = ctx.createPattern(tile, "repeat");
        gridPatternRef.current = { tile, pattern, zoom, dpr, version: tileVersionRef.current };
      }
      if (pattern) {
        if (pattern.setTransform) {
          const matrix = new DOMMatrix()
            .translate(roundPanX / scaleComp, roundPanY / scaleComp)
            .scale(1 / dpr, 1 / dpr);
          pattern.setTransform(matrix);
          ctx.fillStyle = pattern;
          ctx.fillRect(0, 0, width / scaleComp, height / scaleComp);
        } else {
          ctx.save();
          ctx.translate(roundPanX / scaleComp, roundPanY / scaleComp);
          ctx.scale(1 / dpr, 1 / dpr);
          ctx.fillStyle = pattern;
          ctx.fillRect(
            -roundPanX / scaleComp,
            -roundPanY / scaleComp,
            (width * dpr) / scaleComp,
            (height * dpr) / scaleComp
          );
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // 2. Cartesian Zero-Axes (X = 0 Time, Y = 0 Price) - Integer Clamped (2.0px stroke)
    // Strictly bounded to Quadrant I: X-axis runs rightward from axisX; Y-axis runs downward to axisY
    ctx.lineWidth = 2.0;
    ctx.strokeStyle = DRAFTING_THEME.axisLine;
    ctx.beginPath();
    const axisY = roundPanY;
    const axisX = roundPanX;
    const startAxisX = Math.max(0, axisX);
    if (axisY >= 0 && axisY <= height && startAxisX < width) {
      ctx.moveTo(startAxisX, axisY);
      ctx.lineTo(width, axisY);
    }
    if (axisX >= 0 && axisX <= width && axisY > 0) {
      ctx.moveTo(axisX, 0);
      ctx.lineTo(axisX, Math.min(height, axisY));
    }
    ctx.stroke();

    // Origin Circle Indicator
    if (axisX >= -20 && axisX <= width + 20 && axisY >= -20 && axisY <= height + 20) {
      ctx.fillStyle = DRAFTING_THEME.axisLine;
      ctx.beginPath();
      ctx.arc(axisX, axisY, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(42, 75, 62, 0.75)";
      ctx.font = "bold 10px 'Courier New', monospace";
      ctx.fillText("0,0 (\u20B90)", axisX + 7, axisY - 6);
    }
  }, [
    pan,
    zoom,
    getGridTile,
    baseUnit,
  ]);

  /**
   * LAYER 2 (z-index: 20): Candlesticks, OHLC Bars, and Swing Steps
   * Only redraws on pan/zoom or dataset updates.
   */
  const renderChart = useCallback(() => {
    const canvas = chartCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const scaledBase = baseUnit * zoom;
    const topRulerHeight = showTopAxis ? 30 : 0;
    const leftRulerWidth = showLeftAxis ? 84 : 0;
    const rightRulerWidth = showRightAxis ? 88 : 0;
    const bottomRulerHeight = showBottomAxis ? 32 : 0;

    const mainTop = Math.round(topRulerHeight);
    const mainLeft = Math.round(leftRulerWidth);
    const mainRight = Math.round(width - rightRulerWidth);
    const mainBottom = Math.round(height - bottomRulerHeight);
    const q1PlotLeft = Math.max(mainLeft, Math.round(pan.x));
    const q1PlotRight = mainRight;
    const q1PlotTop = mainTop;
    const q1PlotBottom = Math.min(mainBottom, Math.round(pan.y));
    const q1PlotW = Math.max(0, q1PlotRight - q1PlotLeft);
    const q1PlotH = Math.max(0, q1PlotBottom - q1PlotTop);
    const pxPerRupee = scaledBase / safePricePerUnit;
    const basePriceZero = basePrice || 0;

    // Viewport Frustum Culling & Data Virtualization (Zero-Allocation Bounds)
    const visibleWorldLeft = (0 - pan.x) / zoom;
    const visibleWorldRight = (width - pan.x) / zoom;
    const minVisibleCol = visibleWorldLeft / baseUnit;
    const maxVisibleCol = visibleWorldRight / baseUnit;

    const BUFFER_CANDLES = 5;
    let visStartIdx = 0;
    let visEndIdx = 0;

    if (candles.length > 0) {
      let low = 0;
      let high = candles.length - 1;
      let firstIdx = candles.length;

      while (low <= high) {
        const mid = (low + high) >> 1;
        if (candles[mid].gridCol >= minVisibleCol) {
          firstIdx = mid;
          high = mid - 1;
        } else {
          low = mid + 1;
        }
      }

      low = 0;
      high = candles.length - 1;
      let lastIdx = -1;

      while (low <= high) {
        const mid = (low + high) >> 1;
        if (candles[mid].gridCol <= maxVisibleCol) {
          lastIdx = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      if (firstIdx <= lastIdx) {
        visStartIdx = Math.max(0, firstIdx - BUFFER_CANDLES);
        visEndIdx = Math.min(candles.length, lastIdx + 1 + BUFFER_CANDLES);
      } else if (lastIdx < 0) {
        visStartIdx = 0;
        visEndIdx = Math.min(candles.length, BUFFER_CANDLES);
      } else if (firstIdx >= candles.length) {
        visStartIdx = Math.max(0, candles.length - BUFFER_CANDLES);
        visEndIdx = candles.length;
      }
    }

    // Strict Quadrant I & Active Ruler Clip for All 4 Chart Display Modes (Swing Steps, Hybrid, Candlesticks, OHLC Bars)
    if (q1PlotW > 0 && q1PlotH > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(q1PlotLeft, q1PlotTop, q1PlotW, q1PlotH);
      ctx.clip();

      // 1b. Monthly Time Period Zone Shaded Fills & Throttled Dashed Edges (Rendered BEHIND swings & candlesticks — P0-5, P1-11)
      if (monthlyImportantBands.length > 0) {
        const activeZoneCount = Object.values(monthlyZoneToggles).filter(Boolean).length;
        const multiModeAlphaScale = activeZoneCount >= 2 ? 0.72 : 1.0;
        const zoomLodAlphaScale = scaledBase < 2.0 ? 0.65 : 1.0;
        const alphaMult = multiModeAlphaScale * zoomLodAlphaScale;
        const halfColPx = scaledBase < 2.0 ? scaledBase * 0.45 : Math.max(1.5, scaledBase * 0.45);

        type FillBucketKey = "EM_UP" | "EM_PAST" | "AM_UP" | "AM_PAST" | "IN_UP" | "IN_PAST";
        const fillBuckets: Record<FillBucketKey, { x: number; w: number }[]> = {
          EM_UP: [],
          EM_PAST: [],
          AM_UP: [],
          AM_PAST: [],
          IN_UP: [],
          IN_PAST: [],
        };
        const upcomingAmberEdges: number[] = [];
        const upcomingEmeraldEdges: number[] = [];
        const upcomingIndigoEdges: number[] = [];
        const pastEdges: number[] = [];
        const edgeBuckets = new Set<number>();

        for (const band of monthlyImportantBands) {
          const rawX1 = pan.x + band.startCol * scaledBase - halfColPx;
          const rawX2 = pan.x + band.endCol * scaledBase + halfColPx;
          if (rawX2 < q1PlotLeft || rawX1 > q1PlotRight) continue;

          const drawX1 = Math.max(q1PlotLeft, rawX1);
          const drawX2 = Math.min(q1PlotRight, rawX2);
          const drawW = Math.max(1, drawX2 - drawX1);

          const bKey: FillBucketKey =
            band.mode === "CORE_10"
              ? band.isUpcoming
                ? "EM_UP"
                : "EM_PAST"
              : band.mode === "FULL_12_MONTH"
              ? band.isUpcoming
                ? "IN_UP"
                : "IN_PAST"
              : band.isUpcoming
              ? "AM_UP"
              : "AM_PAST";
          fillBuckets[bKey].push({ x: drawX1, w: drawW });

          const targetEdges = !band.isUpcoming
            ? pastEdges
            : band.mode === "CORE_10"
            ? upcomingEmeraldEdges
            : band.mode === "FULL_12_MONTH"
            ? upcomingIndigoEdges
            : upcomingAmberEdges;
          const e1 = Math.round(rawX1) + 0.5;
          const e2 = Math.round(rawX2) + 0.5;
          if (e1 >= q1PlotLeft && e1 <= q1PlotRight) {
            const eb1 = Math.floor(e1 / 6);
            if (!edgeBuckets.has(eb1)) {
              edgeBuckets.add(eb1);
              targetEdges.push(e1);
            }
          }
          if (e2 >= q1PlotLeft && e2 <= q1PlotRight) {
            const eb2 = Math.floor(e2 / 6);
            if (!edgeBuckets.has(eb2)) {
              edgeBuckets.add(eb2);
              targetEdges.push(e2);
            }
          }
        }

        // Batched shaded fills (at most 6 fill calls/frame)
        const fillStyles: [FillBucketKey, string][] = [
          ["EM_PAST", `rgba(4, 120, 87, ${(0.065 * alphaMult).toFixed(4)})`],
          ["AM_PAST", `rgba(217, 119, 6, ${(0.065 * alphaMult).toFixed(4)})`],
          ["IN_PAST", `rgba(79, 70, 229, ${(0.055 * alphaMult).toFixed(4)})`],
          ["EM_UP", `rgba(4, 120, 87, ${(0.145 * alphaMult).toFixed(4)})`],
          ["AM_UP", `rgba(217, 119, 6, ${(0.135 * alphaMult).toFixed(4)})`],
          ["IN_UP", `rgba(79, 70, 229, ${(0.125 * alphaMult).toFixed(4)})`],
        ];
        for (const [key, style] of fillStyles) {
          const rects = fillBuckets[key];
          if (rects.length === 0) continue;
          ctx.fillStyle = style;
          ctx.beginPath();
          for (let i = 0; i < rects.length; i++) {
            ctx.rect(rects[i].x, q1PlotTop, rects[i].w, q1PlotH);
          }
          ctx.fill();
        }

        // Batched vertical dashed edge lines (at most 4 stroke calls/frame, throttled >= 6px)
        const edgeGroups: [number[], string, number, number[]][] = [
          [pastEdges, `rgba(120, 113, 108, ${(0.28 * zoomLodAlphaScale).toFixed(3)})`, 0.9, [2, 3]],
          [upcomingAmberEdges, `rgba(180, 83, 9, ${(0.60 * zoomLodAlphaScale).toFixed(3)})`, 1.1, [4, 3]],
          [upcomingEmeraldEdges, `rgba(4, 120, 87, ${(0.66 * zoomLodAlphaScale).toFixed(3)})`, 1.2, [5, 3]],
          [upcomingIndigoEdges, `rgba(79, 70, 229, ${(0.60 * zoomLodAlphaScale).toFixed(3)})`, 1.1, [4, 3]],
        ];
        for (const [edges, stroke, lw, dash] of edgeGroups) {
          if (edges.length === 0) continue;
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lw;
          ctx.setLineDash(dash);
          ctx.beginPath();
          for (let i = 0; i < edges.length; i++) {
            ctx.moveTo(edges[i], q1PlotTop);
            ctx.lineTo(edges[i], q1PlotBottom);
          }
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      // 2. Gann Right-Angle Swing Steps (Rendered behind candlesticks in HYBRID mode so wicks/bodies are never obscured)
      // Strictly validated (memoized), Quadrant I culled, LOD-batched, and HUD-collision-safe (P1-4, P1-5, P1-8)
      if (
        (chartMode === "SWING_STEP" || chartMode === "HYBRID_CANDLE_SWING") &&
        validSwings.length > 0
      ) {
        {
          // Binary search visible swing range, keeping 1 flanking vertex on each side for edge-crossing step segments
          let sLo = 0;
          let sHi = validSwings.length - 1;
          let sFirst = validSwings.length;
          while (sLo <= sHi) {
            const mid = (sLo + sHi) >> 1;
            if (validSwings[mid].gridCol >= minVisibleCol) {
              sFirst = mid;
              sHi = mid - 1;
            } else {
              sLo = mid + 1;
            }
          }
          sLo = 0;
          sHi = validSwings.length - 1;
          let sLast = -1;
          while (sLo <= sHi) {
            const mid = (sLo + sHi) >> 1;
            if (validSwings[mid].gridCol <= maxVisibleCol) {
              sLast = mid;
              sLo = mid + 1;
            } else {
              sHi = mid - 1;
            }
          }
          const swingStart = Math.max(0, Math.min(sFirst, validSwings.length - 1) - 1);
          const swingEnd = Math.min(validSwings.length - 1, Math.max(sLast, 0) + 1);

          if (swingStart <= swingEnd) {
            ctx.save();
            const isHybrid = chartMode === "HYBRID_CANDLE_SWING";
            ctx.lineWidth = isHybrid ? 1.6 : 2.5;
            ctx.strokeStyle = isHybrid ? "rgba(139, 30, 30, 0.45)" : DRAFTING_THEME.swingStepStroke;
            ctx.setLineDash(isHybrid ? [6, 3] : []);
            ctx.lineJoin = "miter";
            ctx.lineCap = "square";
            ctx.beginPath();

            const firstPoint = validSwings[swingStart];
            ctx.moveTo(
              pan.x + firstPoint.gridCol * scaledBase,
              pan.y - (firstPoint.price - basePriceZero) * pxPerRupee
            );

            for (let i = swingStart + 1; i <= swingEnd; i++) {
              const prevPoint = validSwings[i - 1];
              const nextPoint = validSwings[i];
              const nextScreenX = pan.x + nextPoint.gridCol * scaledBase;
              const prevScreenY = pan.y - (prevPoint.price - basePriceZero) * pxPerRupee;
              const nextScreenY = pan.y - (nextPoint.price - basePriceZero) * pxPerRupee;

              ctx.lineTo(nextScreenX, prevScreenY);
              ctx.lineTo(nextScreenX, nextScreenY);
            }
            ctx.stroke();
            ctx.setLineDash([]);

            // Unified peak/trough colors matching SwingVisualizerModule (Crimson peaks, Emerald troughs — P1-4)
            const peakFill = isHybrid ? "rgba(211, 47, 47, 0.72)" : "#D32F2F";
            const troughFill = isHybrid ? "rgba(46, 125, 50, 0.72)" : "#2E7D32";
            const nodeSize = isHybrid ? 5 : 6;

            if (scaledBase < 3.0) {
              // 2-path batched LOD for zoomed-out large intraday series (P1-5)
              const lodSize = 4;
              ctx.fillStyle = peakFill;
              ctx.beginPath();
              for (let i = swingStart; i <= swingEnd; i++) {
                const pt = validSwings[i];
                if (pt.type !== "SWING_HIGH") continue;
                const sx = pan.x + pt.gridCol * scaledBase;
                const sy = pan.y - (pt.price - basePriceZero) * pxPerRupee;
                if (sx < q1PlotLeft - 6 || sx > q1PlotRight + 6 || sy < q1PlotTop - 6 || sy > q1PlotBottom + 6) continue;
                ctx.rect(sx - lodSize / 2, sy - lodSize / 2, lodSize, lodSize);
              }
              ctx.fill();

              ctx.fillStyle = troughFill;
              ctx.beginPath();
              for (let i = swingStart; i <= swingEnd; i++) {
                const pt = validSwings[i];
                if (pt.type !== "SWING_LOW") continue;
                const sx = pan.x + pt.gridCol * scaledBase;
                const sy = pan.y - (pt.price - basePriceZero) * pxPerRupee;
                if (sx < q1PlotLeft - 6 || sx > q1PlotRight + 6 || sy < q1PlotTop - 6 || sy > q1PlotBottom + 6) continue;
                ctx.rect(sx - lodSize / 2, sy - lodSize / 2, lodSize, lodSize);
              }
              ctx.fill();
            } else {
              // Swing Vertex Nodes & Zoom-Gated De-Overlapped Labels with Top-Right HUD Avoidance (P1-8)
              const placedSwingLabels: { x: number; y: number; w: number; h: number }[] = [];
              const showSwingLabels = chartMode === "SWING_STEP";
              const activeOverlayCardCount =
                (transparentOverlay.enabled ? 1 : 0) + (master360Circle.enabled ? 1 : 0);
              const cornerHudLeft = q1PlotRight - 332;
              const cornerHudBottom =
                q1PlotTop +
                (activeOverlayCardCount >= 2 ? 136 : activeOverlayCardCount === 1 ? 96 : 56) +
                (width < 1180 ? 40 : 0);

              if (showSwingLabels) {
                ctx.font = "600 10px 'Courier New', monospace";
              }

              for (let i = swingStart; i <= swingEnd; i++) {
                const pt = validSwings[i];
                const sx = pan.x + pt.gridCol * scaledBase;
                const sy = pan.y - (pt.price - basePriceZero) * pxPerRupee;
                if (sx < q1PlotLeft - 12 || sx > q1PlotRight + 12 || sy < q1PlotTop - 12 || sy > q1PlotBottom + 12) {
                  continue;
                }

                ctx.fillStyle = pt.type === "SWING_HIGH" ? peakFill : troughFill;
                ctx.fillRect(sx - nodeSize / 2, sy - nodeSize / 2, nodeSize, nodeSize);
                ctx.strokeStyle = "#FFFFFF";
                ctx.lineWidth = 1;
                ctx.strokeRect(sx - nodeSize / 2, sy - nodeSize / 2, nodeSize, nodeSize);

                if (showSwingLabels) {
                  const dynamicRow = Math.round((pt.price - basePriceZero) / safePricePerUnit);
                  const tag = `[${pt.gridCol},${dynamicRow}] \u20B9${pt.price.toLocaleString("en-IN")}`;
                  const tagW = ctx.measureText(tag).width + 6;
                  const tagH = 13;
                  const lx = sx + 8;
                  const ly = sy + (pt.type === "SWING_HIGH" ? -10 : 16);
                  const boxTop = ly - 10;
                  const hitsCornerHud = lx + tagW > cornerHudLeft && boxTop < cornerHudBottom;
                  const collides =
                    hitsCornerHud ||
                    placedSwingLabels.some(
                      (r) => lx < r.x + r.w && lx + tagW > r.x && boxTop < r.y + r.h && boxTop + tagH > r.y
                    );
                  if (!collides && lx + tagW <= q1PlotRight - 4 && boxTop >= q1PlotTop + 2 && boxTop + tagH <= q1PlotBottom - 2) {
                    ctx.fillStyle = "#1E2A24";
                    ctx.fillText(tag, lx, ly);
                    placedSwingLabels.push({ x: lx, y: boxTop, w: tagW, h: tagH });
                  }
                }
              }
            }
            ctx.restore();
          }
        }
      }

      // 3. Japanese Candlesticks (2-Path Batched LOD when scaledBase < 3.0px with finite/>0 OHLC guards — P1-1)
      if (
        (chartMode === "CANDLESTICK" || chartMode === "HYBRID_CANDLE_SWING") &&
        visEndIdx > visStartIdx
      ) {
        ctx.save();
        if (scaledBase < 3.0) {
          ctx.lineWidth = 1;
          ctx.strokeStyle = DRAFTING_THEME.bullishCandle;
          ctx.beginPath();
          for (let i = visStartIdx; i < visEndIdx; i++) {
            const c = candles[i];
            if (
              !Number.isFinite(c.gridCol) ||
              c.gridCol < 0 ||
              !Number.isFinite(c.open) ||
              !Number.isFinite(c.high) ||
              !Number.isFinite(c.low) ||
              !Number.isFinite(c.close) ||
              c.open <= 0 ||
              c.high <= 0 ||
              c.low <= 0 ||
              c.close <= 0 ||
              c.close < c.open
            ) {
              continue;
            }
            const sx = Math.round(pan.x + c.gridCol * scaledBase) + 0.5;
            if (sx < q1PlotLeft - 4 || sx > q1PlotRight + 4) continue;
            const hi = Math.max(c.high, c.open, c.close);
            const lo = Math.min(c.low, c.open, c.close);
            let highY = pan.y - (hi - basePriceZero) * pxPerRupee;
            let lowY = pan.y - (lo - basePriceZero) * pxPerRupee;
            if (Math.abs(lowY - highY) < 1.0) {
              const midY = (highY + lowY) * 0.5;
              highY = midY - 0.75;
              lowY = midY + 0.75;
            }
            ctx.moveTo(sx, highY);
            ctx.lineTo(sx, lowY);
          }
          ctx.stroke();

          ctx.strokeStyle = DRAFTING_THEME.bearishCandle;
          ctx.beginPath();
          for (let i = visStartIdx; i < visEndIdx; i++) {
            const c = candles[i];
            if (
              !Number.isFinite(c.gridCol) ||
              c.gridCol < 0 ||
              !Number.isFinite(c.open) ||
              !Number.isFinite(c.high) ||
              !Number.isFinite(c.low) ||
              !Number.isFinite(c.close) ||
              c.open <= 0 ||
              c.high <= 0 ||
              c.low <= 0 ||
              c.close <= 0 ||
              c.close >= c.open
            ) {
              continue;
            }
            const sx = Math.round(pan.x + c.gridCol * scaledBase) + 0.5;
            if (sx < q1PlotLeft - 4 || sx > q1PlotRight + 4) continue;
            const hi = Math.max(c.high, c.open, c.close);
            const lo = Math.min(c.low, c.open, c.close);
            let highY = pan.y - (hi - basePriceZero) * pxPerRupee;
            let lowY = pan.y - (lo - basePriceZero) * pxPerRupee;
            if (Math.abs(lowY - highY) < 1.0) {
              const midY = (highY + lowY) * 0.5;
              highY = midY - 0.75;
              lowY = midY + 0.75;
            }
            ctx.moveTo(sx, highY);
            ctx.lineTo(sx, lowY);
          }
          ctx.stroke();
          ctx.restore();
        } else {
          // Odd-integer body width guarantees symmetric sub-pixel alignment around centered wick (Math.round(x) + 0.5)
          // Batched normal-zoom candlestick pass (Phase C): 1 wick path + bull/bear body paths + doji ticks
          const candleBodyWidth = Math.max(3, Math.floor(scaledBase * 0.72) | 1);
          const halfBody = (candleBodyWidth - 1) / 2;

          const bullBodies: Array<[number, number, number]> = [];
          const bearBodies: Array<[number, number, number]> = [];
          const bullDojis: Array<[number, number]> = [];
          const bearDojis: Array<[number, number]> = [];

          // Pass 1: Batched Wicks
          ctx.strokeStyle = DRAFTING_THEME.wickColor;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          for (let i = visStartIdx; i < visEndIdx; i++) {
            const c = candles[i];
            if (
              !Number.isFinite(c.gridCol) ||
              c.gridCol < 0 ||
              !Number.isFinite(c.open) ||
              !Number.isFinite(c.high) ||
              !Number.isFinite(c.low) ||
              !Number.isFinite(c.close) ||
              c.open <= 0 ||
              c.high <= 0 ||
              c.low <= 0 ||
              c.close <= 0
            ) {
              continue;
            }
            const screenColX = pan.x + c.gridCol * scaledBase;
            if (screenColX < q1PlotLeft - 60 || screenColX > q1PlotRight + 60) continue;

            const hi = Math.max(c.high, c.open, c.close);
            const lo = Math.min(c.low, c.open, c.close);
            const openScreenY = pan.y - (c.open - basePriceZero) * pxPerRupee;
            const highScreenY = pan.y - (hi - basePriceZero) * pxPerRupee;
            const lowScreenY = pan.y - (lo - basePriceZero) * pxPerRupee;
            const closeScreenY = pan.y - (c.close - basePriceZero) * pxPerRupee;

            const isBull = c.close >= c.open;
            const wickX = Math.round(screenColX) + 0.5;
            const bodyLeft = Math.round(screenColX) - halfBody;

            ctx.moveTo(wickX, Math.round(highScreenY));
            ctx.lineTo(wickX, Math.round(lowScreenY));

            const rawBodyH = Math.abs(closeScreenY - openScreenY);
            if (rawBodyH < 1.2) {
              const dojiY = Math.round(openScreenY) + 0.5;
              if (isBull) bullDojis.push([bodyLeft, dojiY]);
              else bearDojis.push([bodyLeft, dojiY]);
            } else {
              const topBodyY = Math.min(openScreenY, closeScreenY);
              if (isBull) bullBodies.push([bodyLeft, topBodyY, rawBodyH]);
              else bearBodies.push([bodyLeft, topBodyY, rawBodyH]);
            }
          }
          ctx.stroke();

          // Pass 2: Batched Bullish Bodies
          if (bullBodies.length > 0) {
            ctx.fillStyle = DRAFTING_THEME.bullishCandleFill;
            ctx.strokeStyle = DRAFTING_THEME.bullishCandle;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (let j = 0; j < bullBodies.length; j++) {
              const [bx, by, bh] = bullBodies[j];
              ctx.rect(bx, by, candleBodyWidth, bh);
            }
            ctx.fill();
            ctx.stroke();
          }

          // Pass 3: Batched Bearish Bodies
          if (bearBodies.length > 0) {
            ctx.fillStyle = DRAFTING_THEME.bearishCandleFill;
            ctx.strokeStyle = DRAFTING_THEME.bearishCandle;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            for (let j = 0; j < bearBodies.length; j++) {
              const [bx, by, bh] = bearBodies[j];
              ctx.rect(bx, by, candleBodyWidth, bh);
            }
            ctx.fill();
            ctx.stroke();
          }

          // Pass 4: Batched Doji Crossbars
          if (bullDojis.length > 0) {
            ctx.strokeStyle = DRAFTING_THEME.bullishCandle;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            for (let j = 0; j < bullDojis.length; j++) {
              const [bx, dy] = bullDojis[j];
              ctx.moveTo(bx, dy);
              ctx.lineTo(bx + candleBodyWidth, dy);
            }
            ctx.stroke();
          }
          if (bearDojis.length > 0) {
            ctx.strokeStyle = DRAFTING_THEME.bearishCandle;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            for (let j = 0; j < bearDojis.length; j++) {
              const [bx, dy] = bearDojis[j];
              ctx.moveTo(bx, dy);
              ctx.lineTo(bx + candleBodyWidth, dy);
            }
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 3b. Western OHLC Bar Graphs (with batched zoom-out LOD and finite/>0 OHLC guards — P1-1)
      if (chartMode === "OHLC_BAR" && visEndIdx > visStartIdx) {
        ctx.save();
        if (scaledBase < 3.0) {
          ctx.lineWidth = 1;
          ctx.strokeStyle = DRAFTING_THEME.bullishCandle;
          ctx.beginPath();
          for (let i = visStartIdx; i < visEndIdx; i++) {
            const c = candles[i];
            if (
              !Number.isFinite(c.gridCol) ||
              c.gridCol < 0 ||
              !Number.isFinite(c.open) ||
              !Number.isFinite(c.high) ||
              !Number.isFinite(c.low) ||
              !Number.isFinite(c.close) ||
              c.open <= 0 ||
              c.high <= 0 ||
              c.low <= 0 ||
              c.close <= 0 ||
              c.close < c.open
            ) {
              continue;
            }
            const sx = Math.round(pan.x + c.gridCol * scaledBase) + 0.5;
            if (sx < q1PlotLeft - 4 || sx > q1PlotRight + 4) continue;
            const hi = Math.max(c.high, c.open, c.close);
            const lo = Math.min(c.low, c.open, c.close);
            let highY = pan.y - (hi - basePriceZero) * pxPerRupee;
            let lowY = pan.y - (lo - basePriceZero) * pxPerRupee;
            if (Math.abs(lowY - highY) < 1.0) {
              const midY = (highY + lowY) * 0.5;
              highY = midY - 0.75;
              lowY = midY + 0.75;
            }
            ctx.moveTo(sx, highY);
            ctx.lineTo(sx, lowY);
          }
          ctx.stroke();

          ctx.strokeStyle = DRAFTING_THEME.bearishCandle;
          ctx.beginPath();
          for (let i = visStartIdx; i < visEndIdx; i++) {
            const c = candles[i];
            if (
              !Number.isFinite(c.gridCol) ||
              c.gridCol < 0 ||
              !Number.isFinite(c.open) ||
              !Number.isFinite(c.high) ||
              !Number.isFinite(c.low) ||
              !Number.isFinite(c.close) ||
              c.open <= 0 ||
              c.high <= 0 ||
              c.low <= 0 ||
              c.close <= 0 ||
              c.close >= c.open
            ) {
              continue;
            }
            const sx = Math.round(pan.x + c.gridCol * scaledBase) + 0.5;
            if (sx < q1PlotLeft - 4 || sx > q1PlotRight + 4) continue;
            const hi = Math.max(c.high, c.open, c.close);
            const lo = Math.min(c.low, c.open, c.close);
            let highY = pan.y - (hi - basePriceZero) * pxPerRupee;
            let lowY = pan.y - (lo - basePriceZero) * pxPerRupee;
            if (Math.abs(lowY - highY) < 1.0) {
              const midY = (highY + lowY) * 0.5;
              highY = midY - 0.75;
              lowY = midY + 0.75;
            }
            ctx.moveTo(sx, highY);
            ctx.lineTo(sx, lowY);
          }
          ctx.stroke();
        } else {
          // Batched normal-zoom Western OHLC Bar pass (Phase C): 2 paths (bull + bear)
          const tickWidth = Math.max(3, Math.round(scaledBase * 0.42));
          const bearBars: Array<[number, number, number, number, number]> = [];
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = DRAFTING_THEME.bullishCandle;
          ctx.beginPath();
          for (let i = visStartIdx; i < visEndIdx; i++) {
            const c = candles[i];
            if (
              !Number.isFinite(c.gridCol) ||
              c.gridCol < 0 ||
              !Number.isFinite(c.open) ||
              !Number.isFinite(c.high) ||
              !Number.isFinite(c.low) ||
              !Number.isFinite(c.close) ||
              c.open <= 0 ||
              c.high <= 0 ||
              c.low <= 0 ||
              c.close <= 0
            ) {
              continue;
            }
            const screenColX = Math.round(pan.x + c.gridCol * scaledBase) + 0.5;
            if (screenColX < q1PlotLeft - 50 || screenColX > q1PlotRight + 50) continue;

            const hi = Math.max(c.high, c.open, c.close);
            const lo = Math.min(c.low, c.open, c.close);
            const openScreenY = Math.round(pan.y - (c.open - basePriceZero) * pxPerRupee) + 0.5;
            const highScreenY = Math.round(pan.y - (hi - basePriceZero) * pxPerRupee) + 0.5;
            const lowScreenY = Math.round(pan.y - (lo - basePriceZero) * pxPerRupee) + 0.5;
            const closeScreenY = Math.round(pan.y - (c.close - basePriceZero) * pxPerRupee) + 0.5;

            if (c.close >= c.open) {
              ctx.moveTo(screenColX, highScreenY);
              ctx.lineTo(screenColX, lowScreenY);
              ctx.moveTo(screenColX - tickWidth, openScreenY);
              ctx.lineTo(screenColX, openScreenY);
              ctx.moveTo(screenColX, closeScreenY);
              ctx.lineTo(screenColX + tickWidth, closeScreenY);
            } else {
              bearBars.push([screenColX, highScreenY, lowScreenY, openScreenY, closeScreenY]);
            }
          }
          ctx.stroke();

          if (bearBars.length > 0) {
            ctx.strokeStyle = DRAFTING_THEME.bearishCandle;
            ctx.beginPath();
            for (let j = 0; j < bearBars.length; j++) {
              const [sx, hy, ly, oy, cy] = bearBars[j];
              ctx.moveTo(sx, hy);
              ctx.lineTo(sx, ly);
              ctx.moveTo(sx - tickWidth, oy);
              ctx.lineTo(sx, oy);
              ctx.moveTo(sx, cy);
              ctx.lineTo(sx + tickWidth, cy);
            }
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 3c. W.D. Gann 1-Day Mechanical Trend Line (Continuous High/Low-Hugging Polyline strictly inside Q1 & active ruler clip)
      if (showMechanicalTrend1D && mechanicalTrend1D && mechanicalTrend1D.vertices.length >= 2) {
        const verts = mechanicalTrend1D.vertices;
        ctx.save();
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = scaledBase < 3.0 ? 1.5 : 2.0;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        let lastScreenX = 0;
        let lastScreenY = 0;
        for (let i = 0; i < verts.length; i++) {
          const v = verts[i];
          const sx = pan.x + v.gridCol * scaledBase;
          const sy = worldToScreen(v.gridCol * baseUnit, priceToWorldY(v.price)).y;
          if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
          // Keep 1 neighbor outside viewport bounds so polyline segments entering/exiting the viewport connect seamlessly
          const prevIn = i > 0 && pan.x + verts[i - 1].gridCol * scaledBase >= q1PlotLeft - 80;
          const nextIn = i + 1 < verts.length && pan.x + verts[i + 1].gridCol * scaledBase <= q1PlotRight + 80;
          if (sx < q1PlotLeft - 80 && !nextIn) continue;
          if (sx > q1PlotRight + 80 && !prevIn) break;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
          lastScreenX = sx;
          lastScreenY = sy;
        }
        if (started) {
          ctx.stroke();

          // Optional live tip badge respecting BaseUnitCornerReadout HUD collision zone & formatInrPrice
          if (
            mechanicalTrend1D.lastPrice !== null &&
            mechanicalTrend1D.currentLeg !== null &&
            lastScreenX >= q1PlotLeft + 4 &&
            lastScreenX <= q1PlotRight - 4 &&
            lastScreenY >= q1PlotTop + 12 &&
            lastScreenY <= q1PlotBottom - 12
          ) {
            const hudRect = getTopRightHudRect(
              width,
              showTopAxis,
              showRightAxis,
              Boolean(transparentOverlay.enabled || master360Circle.enabled)
            );
            const pillText = `1D ${mechanicalTrend1D.currentLeg === "UP" ? "▲" : "▼"} ${formatInrPrice(mechanicalTrend1D.lastPrice)}`;
            ctx.font = "bold 9px 'Courier New', Courier, monospace";
            const pillW = Math.ceil(ctx.measureText(pillText).width) + 10;
            const pillH = 16;
            const pillX = Math.min(q1PlotRight - pillW - 4, lastScreenX + 6);
            const pillY = Math.max(q1PlotTop + 4, Math.min(q1PlotBottom - pillH - 4, lastScreenY - pillH / 2));
            const hitsHud =
              pillX < hudRect.x + hudRect.w + 6 &&
              pillX + pillW > hudRect.x - 6 &&
              pillY < hudRect.y + hudRect.h + 6 &&
              pillY + pillH > hudRect.y - 6;
            if (!hitsHud && pillX >= q1PlotLeft + 2) {
              ctx.fillStyle = "rgba(253, 252, 247, 0.92)";
              ctx.strokeStyle = "#111827";
              ctx.lineWidth = 1;
              ctx.fillRect(pillX, pillY, pillW, pillH);
              ctx.strokeRect(pillX, pillY, pillW, pillH);
              ctx.fillStyle = "#111827";
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.fillText(pillText, pillX + 5, pillY + pillH / 2);
            }
          }
        }
        ctx.restore();
      }

      // 3c2. W.D. Gann 2-Day Mechanical Trend Line (Distinct Deep Sapphire Polyline + 1/2 Count Markers inside Q1 & active ruler clip)
      if (showMechanicalTrend2D && mechanicalTrend2D && mechanicalTrend2D.vertices.length >= 2) {
        const verts = mechanicalTrend2D.vertices;
        ctx.save();
        ctx.strokeStyle = "#1D4ED8";
        ctx.lineWidth = scaledBase < 3.0 ? 1.6 : 2.2;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        let lastScreenX = 0;
        let lastScreenY = 0;
        for (let i = 0; i < verts.length; i++) {
          const v = verts[i];
          const sx = pan.x + v.gridCol * scaledBase;
          const sy = worldToScreen(v.gridCol * baseUnit, priceToWorldY(v.price)).y;
          if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
          const prevIn = i > 0 && pan.x + verts[i - 1].gridCol * scaledBase >= q1PlotLeft - 80;
          const nextIn = i + 1 < verts.length && pan.x + verts[i + 1].gridCol * scaledBase <= q1PlotRight + 80;
          if (sx < q1PlotLeft - 80 && !nextIn) continue;
          if (sx > q1PlotRight + 80 && !prevIn) break;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
          lastScreenX = sx;
          lastScreenY = sy;
        }
        if (started) {
          ctx.stroke();

          // Subtle numbered '1', '2' indicators near reversal-counting bars when bars have breathing room
          if (scaledBase >= 6 && mechanicalTrend2D.countMarkers.length > 0) {
            ctx.font = "10px sans-serif";
            ctx.fillStyle = "#4B5563";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            for (let m = 0; m < mechanicalTrend2D.countMarkers.length; m++) {
              const mk = mechanicalTrend2D.countMarkers[m];
              const mx = pan.x + mk.gridCol * scaledBase;
              if (mx < q1PlotLeft + 6 || mx > q1PlotRight - 6) continue;
              const baseY = worldToScreen(mk.gridCol * baseUnit, priceToWorldY(mk.price)).y;
              const my = mk.direction === "DOWN_COUNT" ? baseY + 11 : baseY - 11;
              if (my < q1PlotTop + 8 || my > q1PlotBottom - 8) continue;
              ctx.fillText(String(mk.count), mx, my);
            }
          }

          // Optional right-edge tip badge respecting BaseUnitCornerReadout HUD collision zone & formatInrPrice
          if (
            mechanicalTrend2D.lastPrice !== null &&
            mechanicalTrend2D.currentLeg !== null &&
            lastScreenX >= q1PlotLeft + 4 &&
            lastScreenX <= q1PlotRight - 4 &&
            lastScreenY >= q1PlotTop + 12 &&
            lastScreenY <= q1PlotBottom - 12
          ) {
            const hudRect = getTopRightHudRect(
              width,
              showTopAxis,
              showRightAxis,
              Boolean(transparentOverlay.enabled || master360Circle.enabled)
            );
            const pillText = `2D ${mechanicalTrend2D.currentLeg === "UP" ? "▲" : "▼"} ${formatInrPrice(mechanicalTrend2D.lastPrice)}`;
            ctx.font = "bold 9px 'Courier New', Courier, monospace";
            const pillW = Math.ceil(ctx.measureText(pillText).width) + 10;
            const pillH = 16;
            const pillX = Math.min(q1PlotRight - pillW - 4, lastScreenX + 6);
            const offsetY = showMechanicalTrend1D ? 18 : 0;
            const pillY = Math.max(q1PlotTop + 4, Math.min(q1PlotBottom - pillH - 4, lastScreenY - pillH / 2 + offsetY));
            const hitsHud =
              pillX < hudRect.x + hudRect.w + 6 &&
              pillX + pillW > hudRect.x - 6 &&
              pillY < hudRect.y + hudRect.h + 6 &&
              pillY + pillH > hudRect.y - 6;
            if (!hitsHud && pillX >= q1PlotLeft + 2) {
              ctx.fillStyle = "rgba(239, 246, 255, 0.94)";
              ctx.strokeStyle = "#1D4ED8";
              ctx.lineWidth = 1.1;
              ctx.fillRect(pillX, pillY, pillW, pillH);
              ctx.strokeRect(pillX, pillY, pillW, pillH);
              ctx.fillStyle = "#1D4ED8";
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.fillText(pillText, pillX + 5, pillY + pillH / 2);
            }
          }
        }
        ctx.restore();
      }

      // 3d. W.D. Gann 3-Day Mechanical Trend Line (Thick Continuous Solid Polyline + 1/2/3 Count Markers inside Q1 & active ruler clip)
      if (showMechanicalTrend3D && mechanicalTrend3D && mechanicalTrend3D.vertices.length >= 2) {
        const verts = mechanicalTrend3D.vertices;
        ctx.save();
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = scaledBase < 3.0 ? 1.8 : 2.5;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.setLineDash([]);
        ctx.beginPath();
        let started = false;
        let lastScreenX = 0;
        let lastScreenY = 0;
        for (let i = 0; i < verts.length; i++) {
          const v = verts[i];
          const sx = pan.x + v.gridCol * scaledBase;
          const sy = worldToScreen(v.gridCol * baseUnit, priceToWorldY(v.price)).y;
          if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
          const prevIn = i > 0 && pan.x + verts[i - 1].gridCol * scaledBase >= q1PlotLeft - 80;
          const nextIn = i + 1 < verts.length && pan.x + verts[i + 1].gridCol * scaledBase <= q1PlotRight + 80;
          if (sx < q1PlotLeft - 80 && !nextIn) continue;
          if (sx > q1PlotRight + 80 && !prevIn) break;
          if (!started) {
            ctx.moveTo(sx, sy);
            started = true;
          } else {
            ctx.lineTo(sx, sy);
          }
          lastScreenX = sx;
          lastScreenY = sy;
        }
        if (started) {
          ctx.stroke();

          // Subtle numbered '1', '2', '3' indicators near reversal-counting bars when bars have breathing room
          if (scaledBase >= 6 && mechanicalTrend3D.countMarkers.length > 0) {
            ctx.font = "10px sans-serif";
            ctx.fillStyle = "#4B5563";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            for (let m = 0; m < mechanicalTrend3D.countMarkers.length; m++) {
              const mk = mechanicalTrend3D.countMarkers[m];
              const mx = pan.x + mk.gridCol * scaledBase;
              if (mx < q1PlotLeft + 6 || mx > q1PlotRight - 6) continue;
              const baseY = worldToScreen(mk.gridCol * baseUnit, priceToWorldY(mk.price)).y;
              const my = mk.direction === "DOWN_COUNT" ? baseY + 11 : baseY - 11;
              if (my < q1PlotTop + 8 || my > q1PlotBottom - 8) continue;
              ctx.fillText(String(mk.count), mx, my);
            }
          }

          // Optional right-edge tip badge respecting BaseUnitCornerReadout HUD collision zone & formatInrPrice
          if (
            mechanicalTrend3D.lastPrice !== null &&
            mechanicalTrend3D.currentLeg !== null &&
            lastScreenX >= q1PlotLeft + 4 &&
            lastScreenX <= q1PlotRight - 4 &&
            lastScreenY >= q1PlotTop + 12 &&
            lastScreenY <= q1PlotBottom - 12
          ) {
            const hudRect = getTopRightHudRect(
              width,
              showTopAxis,
              showRightAxis,
              Boolean(transparentOverlay.enabled || master360Circle.enabled)
            );
            const pillText = `3D ${mechanicalTrend3D.currentLeg === "UP" ? "▲" : "▼"} ${formatInrPrice(mechanicalTrend3D.lastPrice)}`;
            ctx.font = "bold 9px 'Courier New', Courier, monospace";
            const pillW = Math.ceil(ctx.measureText(pillText).width) + 10;
            const pillH = 16;
            const pillX = Math.min(q1PlotRight - pillW - 4, lastScreenX + 6);
            const offsetY = (showMechanicalTrend1D ? 18 : 0) + (showMechanicalTrend2D ? 18 : 0);
            const pillY = Math.max(q1PlotTop + 4, Math.min(q1PlotBottom - pillH - 4, lastScreenY - pillH / 2 + offsetY));
            const hitsHud =
              pillX < hudRect.x + hudRect.w + 6 &&
              pillX + pillW > hudRect.x - 6 &&
              pillY < hudRect.y + hudRect.h + 6 &&
              pillY + pillH > hudRect.y - 6;
            if (!hitsHud && pillX >= q1PlotLeft + 2) {
              ctx.fillStyle = "rgba(248, 250, 252, 0.94)";
              ctx.strokeStyle = "#111827";
              ctx.lineWidth = 1.2;
              ctx.fillRect(pillX, pillY, pillW, pillH);
              ctx.strokeRect(pillX, pillY, pillW, pillH);
              ctx.fillStyle = "#111827";
              ctx.textAlign = "left";
              ctx.textBaseline = "middle";
              ctx.fillText(pillText, pillX + 5, pillY + pillH / 2);
            }
          }
        }
        ctx.restore();
      }

      // 3e. W.D. Gann Swing Balancing Badges — O(log N) Viewport Slice + O(1) Spatial Hash Grid + Peak/Trough Leader Stems
      if (showSwingBalanceLabels && swingBalanceLegs.length > 0 && scaledBase > 0) {
        ctx.save();
        ctx.font = "bold 9px 'Courier New', Courier, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const hudRect = getTopRightHudRect(
          width,
          showTopAxis,
          showRightAxis,
          Boolean(transparentOverlay.enabled || master360Circle.enabled)
        );

        // 1. O(log N + K) viewport frustum slice BEFORE filtering/sorting (60fps on 50k+ intraday bars)
        const visMinCol = Math.max(0, Math.floor((q1PlotLeft - pan.x) / scaledBase) - 2);
        const visMaxCol = Math.ceil((q1PlotRight - pan.x) / scaledBase) + 2;
        const visibleLegs = sliceVisibleSwingBalanceLegs(swingBalanceLegs, visMinCol, visMaxCol);

        // Adaptive zoom-out clarity: when bars are compressed (< 4px), prioritize high-signal alerts only
        const isZoomedOut = scaledBase < 4.0;
        const candidates = visibleLegs
          .filter((lg) => {
            const isAlert =
              lg.isTimeOverbalance ||
              lg.isPriceOverbalance ||
              lg.isPriceTimeSquared ||
              lg.isTimeBalance1to1 ||
              lg.isPriceBalance1to1;
            if (swingBalanceDisplayMode === "ALERTS_ONLY" || isZoomedOut) {
              return isAlert;
            }
            return lg.isSignificant || isAlert || (lg.isLive && lg.barCount >= 1);
          })
          .sort((a, b) => b.priorityScore - a.priorityScore || b.endCol - a.endCol);

        // 2. O(1) 2D Spatial Occupancy Hash Grid for constant-time collision culling
        const CELL_W = 64;
        const CELL_H = 24;
        const PAD_X = 10;
        const PAD_Y = 6;
        const spatialGrid = new Map<number, Array<{ x: number; y: number; w: number; h: number }>>();
        const cellKey = (cx: number, cy: number) => (cx << 16) ^ cy;

        const collidesAny = (x: number, y: number, w: number, h: number): boolean => {
          if (
            x < hudRect.x + hudRect.w + 8 &&
            x + w > hudRect.x - 8 &&
            y < hudRect.y + hudRect.h + 8 &&
            y + h > hudRect.y - 8
          ) {
            return true;
          }
          const cMinX = Math.floor((x - PAD_X) / CELL_W);
          const cMaxX = Math.floor((x + w + PAD_X) / CELL_W);
          const cMinY = Math.floor((y - PAD_Y) / CELL_H);
          const cMaxY = Math.floor((y + h + PAD_Y) / CELL_H);
          for (let cx = cMinX; cx <= cMaxX; cx++) {
            for (let cy = cMinY; cy <= cMaxY; cy++) {
              const bucket = spatialGrid.get(cellKey(cx, cy));
              if (!bucket) continue;
              for (let j = 0; j < bucket.length; j++) {
                const r = bucket[j];
                if (
                  x < r.x + r.w + PAD_X &&
                  x + w + PAD_X > r.x &&
                  y < r.y + r.h + PAD_Y &&
                  y + h + PAD_Y > r.y
                ) {
                  return true;
                }
              }
            }
          }
          return false;
        };

        const insertRect = (rect: { x: number; y: number; w: number; h: number }) => {
          const cMinX = Math.floor((rect.x - PAD_X) / CELL_W);
          const cMaxX = Math.floor((rect.x + rect.w + PAD_X) / CELL_W);
          const cMinY = Math.floor((rect.y - PAD_Y) / CELL_H);
          const cMaxY = Math.floor((rect.y + rect.h + PAD_Y) / CELL_H);
          for (let cx = cMinX; cx <= cMaxX; cx++) {
            for (let cy = cMinY; cy <= cMaxY; cy++) {
              const k = cellKey(cx, cy);
              const bucket = spatialGrid.get(k);
              if (bucket) bucket.push(rect);
              else spatialGrid.set(k, [rect]);
            }
          }
        };

        for (let i = 0; i < candidates.length; i++) {
          const lg = candidates[i];
          const anchorX = pan.x + lg.endCol * scaledBase;
          const anchorY = worldToScreen(lg.endCol * baseUnit, priceToWorldY(lg.endPrice)).y;
          if (!Number.isFinite(anchorX) || !Number.isFinite(anchorY)) continue;
          if (anchorX < q1PlotLeft + 8 || anchorX > q1PlotRight - 8) continue;
          if (anchorY < q1PlotTop + 4 || anchorY > q1PlotBottom - 4) continue;

          const baseText = swingBalanceDisplayMode === "FULL" ? lg.fullLabel : lg.compactLabel;
          const dirArrow = lg.leg === "UP" ? "▲" : "▼";
          const isDualOb = lg.isTimeOverbalance && lg.isPriceOverbalance;
          const isOverbalance = lg.isTimeOverbalance || lg.isPriceOverbalance;
          const isSquare = lg.isPriceTimeSquared;
          const isBalance1to1 = lg.isTimeBalance1to1 || lg.isPriceBalance1to1;

          const badgeTag = isDualOb
            ? `⚡⚡ ${dirArrow} ${baseText}`
            : isOverbalance
            ? `⚡ ${dirArrow} ${baseText}`
            : isSquare
            ? `□ ${dirArrow} ${baseText}`
            : isBalance1to1
            ? `1:1 ${dirArrow} ${baseText}`
            : lg.isLive
            ? `${dirArrow} ${baseText} · Live`
            : `${dirArrow} ${baseText}`;

          const pillW = Math.ceil(ctx.measureText(badgeTag).width) + 10;
          const pillH = 16;
          const pillX = Math.max(q1PlotLeft + 4, Math.min(q1PlotRight - pillW - 4, Math.round(anchorX - pillW / 2)));

          const dirSign = lg.leg === "UP" ? -1 : 1;
          const offsets = [16, 36];
          let chosenY: number | null = null;
          for (const off of offsets) {
            const candY = Math.round(dirSign < 0 ? anchorY - off - pillH : anchorY + off);
            if (candY < q1PlotTop + 4 || candY + pillH > q1PlotBottom - 4) continue;
            if (!collidesAny(pillX, candY, pillW, pillH)) {
              chosenY = candY;
              break;
            }
          }
          if (chosenY === null) continue;
          insertRect({ x: pillX, y: chosenY, w: pillW, h: pillH });

          const isUp = lg.leg === "UP";
          const strokeColor = isOverbalance
            ? "#DC2626"
            : isSquare
            ? "#4338CA"
            : isBalance1to1
            ? "#D97706"
            : lg.isLive
            ? "#64748B"
            : isUp
            ? "#15803D"
            : "#B91C1C";
          const fillColor = isOverbalance
            ? "rgba(254, 242, 242, 0.96)"
            : isSquare
            ? "rgba(238, 242, 255, 0.95)"
            : isBalance1to1
            ? "rgba(255, 251, 235, 0.95)"
            : lg.isLive
            ? "rgba(248, 250, 252, 0.85)"
            : isUp
            ? "rgba(240, 253, 244, 0.94)"
            : "rgba(254, 242, 242, 0.92)";
          const textColor = isOverbalance
            ? "#991B1B"
            : isSquare
            ? "#312E81"
            : isBalance1to1
            ? "#92400E"
            : lg.isLive
            ? "#475569"
            : isUp
            ? "#14532D"
            : "#7F1D1D";

          // Anchor dot + thin vertical leader stem connecting turning point -> badge
          const stemEndY = dirSign < 0 ? chosenY + pillH : chosenY;
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = 1;
          ctx.setLineDash([2, 2]);
          ctx.beginPath();
          ctx.moveTo(Math.round(anchorX) + 0.5, anchorY);
          ctx.lineTo(Math.round(anchorX) + 0.5, stemEndY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = strokeColor;
          ctx.beginPath();
          ctx.arc(anchorX, anchorY, 2.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = fillColor;
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = isDualOb ? 1.6 : isOverbalance ? 1.4 : 1.0;
          ctx.setLineDash(lg.isLive ? [3, 2] : []);
          ctx.fillRect(pillX, chosenY, pillW, pillH);
          ctx.strokeRect(pillX, chosenY, pillW, pillH);
          ctx.setLineDash([]);

          ctx.fillStyle = textColor;
          ctx.fillText(badgeTag, pillX + pillW / 2, chosenY + pillH / 2);
        }
        ctx.restore();
      }

      // 3f. Harmonic & Multiple Base Resistance & Support Lines (Strictly clipped to Quadrant I & avoiding top-right HUD)
      if (
        showHarmonicResistance &&
        harmonicResistanceResult &&
        harmonicResistanceResult.valid &&
        q1PlotRight > q1PlotLeft &&
        q1PlotBottom > q1PlotTop
      ) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(q1PlotLeft, q1PlotTop, q1PlotRight - q1PlotLeft, q1PlotBottom - q1PlotTop);
        ctx.clip();

        const hudRect = getTopRightHudRect(
          width,
          showTopAxis,
          showRightAxis,
          Boolean(transparentOverlay.enabled || master360Circle.enabled)
        );
        ctx.font = "bold 9px 'Courier New', Courier, monospace";
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";

        // Draw Anchor Baseline (Bold Royal Blue dashed — omitted in SQUARE mode)
        const anchorY = worldToScreen(0, priceToWorldY(harmonicResistanceResult.anchorPrice)).y;
        if (
          harmonicResistanceConfig.mode !== "SQUARE" &&
          anchorY >= q1PlotTop &&
          anchorY <= q1PlotBottom
        ) {
          const ay = Math.round(anchorY) + 0.5;
          ctx.strokeStyle = "#1D4ED8";
          ctx.lineWidth = 2.4;
          ctx.setLineDash([9, 5]);
          ctx.beginPath();
          ctx.moveTo(q1PlotLeft, ay);
          ctx.lineTo(q1PlotRight, ay);
          ctx.stroke();
          ctx.setLineDash([]);

          // Optional Magnet Anchor column dot
          if (
            harmonicResistanceConfig.anchorSource === "MAGNET_PICK" &&
            harmonicResistanceConfig.anchorGridCol !== null
          ) {
            const ax = worldToScreen(harmonicResistanceConfig.anchorGridCol * baseUnit, 0).x;
            if (ax >= q1PlotLeft && ax <= q1PlotRight) {
              ctx.fillStyle = "#1D4ED8";
              ctx.beginPath();
              ctx.arc(ax, ay, 4.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = "#FFFFFF";
              ctx.lineWidth = 1.4;
              ctx.stroke();
            }
          }

          // Anchor Right-Edge Pill (HUD-safe)
          const aKindPrefix =
            harmonicResistanceConfig.anchorKind === "HIGH"
              ? "H "
              : harmonicResistanceConfig.anchorKind === "LOW"
              ? "L "
              : "";
          const aLabel = `ANCHOR ${aKindPrefix}${harmonicResistanceResult.anchorFormatted}`;
          const aW = Math.ceil(ctx.measureText(aLabel).width) + 10;
          const aH = 16;
          let aRight = q1PlotRight - 4;
          if (ay - aH / 2 < hudRect.y + hudRect.h + 4 && ay + aH / 2 > hudRect.y - 4) {
            aRight = Math.min(aRight, hudRect.x - 6);
          }
          if (aRight - aW >= q1PlotLeft + 4) {
            ctx.fillStyle = "rgba(239, 246, 255, 0.96)";
            ctx.strokeStyle = "#1D4ED8";
            ctx.lineWidth = 1.2;
            ctx.fillRect(aRight - aW, ay - aH / 2, aW, aH);
            ctx.strokeRect(aRight - aW, ay - aH / 2, aW, aH);
            ctx.fillStyle = "#1E3A8A";
            ctx.fillText(aLabel, aRight - 5, ay);
          }
        }

        // Draw Resistance (ABOVE) and Support (BELOW) levels as solid thick dashed lines
        for (let i = 0; i < harmonicResistanceResult.levels.length; i++) {
          const lvl = harmonicResistanceResult.levels[i];
          const lyRaw = worldToScreen(0, priceToWorldY(lvl.price)).y;
          if (lyRaw < q1PlotTop || lyRaw > q1PlotBottom) continue;
          const ly = Math.round(lyRaw) + 0.5;
          const isRes = lvl.side === "ABOVE";
          const isMid = lvl.isMidpoint === true;
          const lineColor = isRes
            ? isMid
              ? "rgba(185, 28, 28, 0.62)"
              : "#B91C1C"
            : isMid
            ? "rgba(21, 128, 61, 0.62)"
            : "#15803D";
          const pillFill = isRes
            ? isMid
              ? "rgba(254, 242, 242, 0.86)"
              : "rgba(254, 242, 242, 0.96)"
            : isMid
            ? "rgba(240, 253, 244, 0.86)"
            : "rgba(240, 253, 244, 0.96)";
          const pillBorder = isRes
            ? isMid
              ? "rgba(185, 28, 28, 0.65)"
              : "#B91C1C"
            : isMid
            ? "rgba(21, 128, 61, 0.65)"
            : "#15803D";
          const pillText = isRes ? (isMid ? "#991B1B" : "#7F1D1D") : isMid ? "#166534" : "#14532D";

          ctx.strokeStyle = lineColor;
          ctx.lineWidth = isMid ? 1.3 : 2.3;
          ctx.setLineDash(isMid ? [3, 4] : [8, 5]);
          ctx.beginPath();
          ctx.moveTo(q1PlotLeft, ly);
          ctx.lineTo(q1PlotRight, ly);
          ctx.stroke();
          ctx.setLineDash([]);

          const lbl = `${lvl.tag} ${lvl.formattedPrice}`;
          const pW = Math.ceil(ctx.measureText(lbl).width) + 10;
          const pH = isMid ? 14 : 16;
          let pRight = q1PlotRight - 4;
          if (ly - pH / 2 < hudRect.y + hudRect.h + 4 && ly + pH / 2 > hudRect.y - 4) {
            pRight = Math.min(pRight, hudRect.x - 6);
          }
          if (pRight - pW >= q1PlotLeft + 4) {
            ctx.fillStyle = pillFill;
            ctx.strokeStyle = pillBorder;
            ctx.lineWidth = isMid ? 0.85 : 1.15;
            if (isMid) ctx.setLineDash([2, 2]);
            ctx.fillRect(pRight - pW, ly - pH / 2, pW, pH);
            ctx.strokeRect(pRight - pW, ly - pH / 2, pW, pH);
            if (isMid) ctx.setLineDash([]);
            ctx.fillStyle = pillText;
            ctx.fillText(lbl, pRight - 5, ly);
          }
        }
        ctx.restore();
      }

      // 4.5. Dynamic +10% Upper Ceiling & Headroom Guideline (Strictly clipped inside Quadrant I & active rulers — P1-2)
      if (candles.length > 0 && priceCeiling > 0 && q1PlotRight > q1PlotLeft) {
        const ceilingWorldY = priceToWorldY(priceCeiling);
        const ceilingScreenPos = worldToScreen(0, ceilingWorldY);
        const ceilingScreenY = Math.round(ceilingScreenPos.y) + 0.5;

        if (ceilingScreenY >= q1PlotTop && ceilingScreenY <= q1PlotBottom) {
          ctx.save();
          ctx.strokeStyle = "rgba(180, 50, 40, 0.70)";
          ctx.lineWidth = 1.2;
          ctx.setLineDash([8, 4]);

          ctx.beginPath();
          ctx.moveTo(q1PlotLeft, ceilingScreenY);
          ctx.lineTo(q1PlotRight, ceilingScreenY);
          ctx.stroke();

          // Architectural Ceiling Badge Pill (clamped inside Q1 & shifted left of top-right BaseUnitCornerReadout)
          ctx.setLineDash([]);
          const ceilingText = `▲ +10% DYNAMIC CEILING: \u20B9${priceCeiling.toLocaleString("en-IN")} (HIGH: \u20B9${(highestPrice || 0).toLocaleString("en-IN")})`;
          ctx.font = "bold 9px 'Courier New', monospace";
          const textWidth = ctx.measureText(ceilingText).width;
          const badgeWidth = textWidth + 14;
          const badgeY = Math.max(q1PlotTop + 2, Math.min(q1PlotBottom - 15, ceilingScreenY - 15));
          const badgeX =
            badgeY < q1PlotTop + 120
              ? Math.max(q1PlotLeft + 12, q1PlotRight - badgeWidth - 332)
              : Math.max(q1PlotLeft + 12, q1PlotRight - badgeWidth - 12);

          ctx.fillStyle = "rgba(255, 245, 245, 0.92)";
          ctx.fillRect(badgeX, badgeY, badgeWidth, 13);
          ctx.strokeStyle = "rgba(180, 50, 40, 0.55)";
          ctx.lineWidth = 1;
          ctx.strokeRect(badgeX, badgeY, badgeWidth, 13);

          ctx.fillStyle = "#B71C1C";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(ceilingText, badgeX + 6, badgeY + 6.5);
          ctx.restore();
        }
      }

      ctx.restore();
    }

    // 5. Lightweight Empty State Prompt (Active when vault has 0 rows for selected symbol/timeframe)
    if (candles.length === 0) {
      const coordState = DataDisplayCoordinator.getState();
      const emptyTitle = coordState.statusNotice
        ? coordState.statusNotice
        : `K&E 8x8 Drafting Desk — No ${timePerUnit} Data Loaded`;
      const emptySub = getTimeframeLane(timePerUnit) === "INTRADAY"
        ? `Only historical 1D data is stored. Switch to 1D / 1W / 1M or ingest ${timePerUnit} intraday candles into the DuckDB Vault.`
        : "Select a series from the toolbar or load from the Master DuckDB Vault";

      ctx.save();
      ctx.fillStyle = "rgba(46, 100, 78, 0.72)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 13px 'Courier New', monospace";
      ctx.fillText(emptyTitle, width / 2, height / 2 - 10);
      ctx.font = "11px 'Courier New', monospace";
      ctx.fillStyle = "rgba(74, 120, 102, 0.78)";
      ctx.fillText(emptySub, width / 2, height / 2 + 14);
      ctx.restore();
    }

    // 5a00. Monthly Time Period Zone Top Ribbon Badges (Sorted & Interval-Collision Safe, HUD-Clear — P0-4, P1-7)
    if (monthlyImportantBands.length > 0) {
      ctx.save();
      const topRulerClip = showTopAxis ? 30 : 0;
      const q1ClipLeft = Math.max(mainLeft, Math.round(pan.x));
      const q1ClipBottom = Math.min(mainBottom, Math.round(pan.y));
      const q1ClipW = Math.max(0, mainRight - q1ClipLeft);
      const q1ClipH = Math.max(0, q1ClipBottom - topRulerClip);

      if (q1ClipW > 0 && q1ClipH > 0) {
        ctx.beginPath();
        ctx.rect(q1ClipLeft, topRulerClip, q1ClipW, q1ClipH);
        ctx.clip();

        const halfColPx = scaledBase < 2.0 ? scaledBase * 0.45 : Math.max(1.5, scaledBase * 0.45);
        const hudRightBound =
          transparentOverlay.enabled || width < 1180
            ? Math.max(q1ClipLeft + 80, mainRight - 328)
            : mainRight - 2;
        const visibleBadges: { midX: number; label: string; isUpcoming: boolean; tone: "EMERALD" | "AMBER" | "INDIGO" }[] = [];

        for (const band of monthlyImportantBands) {
          const rawX1 = pan.x + band.startCol * scaledBase - halfColPx;
          const rawX2 = pan.x + band.endCol * scaledBase + halfColPx;
          if (rawX2 < q1ClipLeft || rawX1 > hudRightBound) continue;

          const drawX1 = Math.max(q1ClipLeft, rawX1);
          const drawX2 = Math.min(hudRightBound, rawX2);
          const tone: "EMERALD" | "AMBER" | "INDIGO" =
            band.mode === "CORE_10"
              ? "EMERALD"
              : band.mode === "FULL_12_MONTH"
              ? "INDIGO"
              : "AMBER";
          visibleBadges.push({
            midX: (drawX1 + drawX2) / 2,
            label: band.isUpcoming ? band.label : band.shortLabel,
            isUpcoming: band.isUpcoming,
            tone,
          });
        }

        // Priority-order: upcoming first, then left-to-right across ALL active modes (P0-4)
        visibleBadges.sort((a, b) => Number(b.isUpcoming) - Number(a.isUpcoming) || a.midX - b.midX);

        ctx.setLineDash([]);
        ctx.font = "bold 8px 'Courier New', Courier, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const ry = topRulerClip + 60;
        const placedRibbons: { left: number; right: number }[] = [];
        for (const b of visibleBadges) {
          const rw = ctx.measureText(b.label).width + 8;
          const rx = b.midX - rw / 2;
          if (rx < q1ClipLeft + 2 || rx + rw > hudRightBound) continue;
          if (placedRibbons.some((it) => rx - 4 <= it.right && rx + rw + 4 >= it.left)) continue;
          placedRibbons.push({ left: rx, right: rx + rw });

          if (b.tone === "EMERALD") {
            ctx.fillStyle = b.isUpcoming ? "rgba(236, 253, 245, 0.95)" : "rgba(236, 253, 245, 0.78)";
            ctx.strokeStyle = b.isUpcoming ? "#047857" : "rgba(4, 120, 87, 0.45)";
          } else if (b.tone === "INDIGO") {
            ctx.fillStyle = b.isUpcoming ? "rgba(238, 242, 255, 0.95)" : "rgba(238, 242, 255, 0.78)";
            ctx.strokeStyle = b.isUpcoming ? "#4F46E5" : "rgba(79, 70, 229, 0.45)";
          } else {
            ctx.fillStyle = b.isUpcoming ? "rgba(255, 251, 235, 0.94)" : "rgba(255, 251, 235, 0.78)";
            ctx.strokeStyle = b.isUpcoming ? "#D97706" : "rgba(217, 119, 6, 0.45)";
          }
          ctx.lineWidth = b.isUpcoming ? 1.0 : 0.8;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(rx, ry, rw, 12, 3);
          else ctx.rect(rx, ry, rw, 12);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle =
            b.tone === "EMERALD"
              ? b.isUpcoming
                ? "#065F46"
                : "rgba(6, 95, 70, 0.75)"
              : b.tone === "INDIGO"
              ? b.isUpcoming
                ? "#3730A3"
                : "rgba(55, 48, 163, 0.75)"
              : b.isUpcoming
              ? "#92400E"
              : "rgba(146, 64, 14, 0.75)";
          ctx.fillText(b.label, b.midX, ry + 6);
        }
      }
      ctx.restore();
    }

    // 5a. Subtle Color-Coded Important Date Vertical Guides & Top Badges (Strictly Quadrant I, Batched LOD & Collision-Safe)
    if (importantDateMarkers.length > 0) {
      ctx.save();
      const topRulerClip = showTopAxis ? 30 : 0;
      const q1ClipLeft = Math.max(mainLeft, Math.round(pan.x));
      const q1ClipBottom = Math.min(mainBottom, Math.round(pan.y));
      const q1ClipW = Math.max(0, mainRight - q1ClipLeft);
      const q1ClipH = Math.max(0, q1ClipBottom - topRulerClip);

      if (q1ClipW > 0 && q1ClipH > 0) {
        ctx.beginPath();
        ctx.rect(q1ClipLeft, topRulerClip, q1ClipW, q1ClipH);
        ctx.clip();

        // Collect visible markers & compute zoom-out LOD spacing (P1-7)
        const visibleMarkers: { mx: number; marker: (typeof importantDateMarkers)[number] }[] = [];
        for (const marker of importantDateMarkers) {
          const mx = Math.round(pan.x + marker.gridCol * scaledBase) + 0.5;
          if (mx < q1ClipLeft || mx > mainRight) continue;
          visibleMarkers.push({ mx, marker });
        }

        const avgGapPx =
          visibleMarkers.length > 1
            ? (visibleMarkers[visibleMarkers.length - 1].mx - visibleMarkers[0].mx) /
              (visibleMarkers.length - 1)
            : 999;
        const lodAlphaScale = avgGapPx < 12 ? 0.45 : avgGapPx < 24 ? 0.65 : 1.0;
        const decimateDense = avgGapPx < 12;

        // Sort once by CATEGORY_PRIORITY desc, then true confluence count desc, then mx asc (P1-4, P2-3)
        const prioritized = [...visibleMarkers].sort(
          (a, b) =>
            CATEGORY_PRIORITY[b.marker.category] - CATEGORY_PRIORITY[a.marker.category] ||
            (b.marker.confluenceCount ?? b.marker.entries.length) -
              (a.marker.confluenceCount ?? a.marker.entries.length) ||
            a.mx - b.mx
        );

        // Batch vertical lines by (color, tier) into ≤ 8 strokes/frame; O(1) spatial-bucket LOD decimation (P2-5)
        const buckets = new Map<
          string,
          { color: string; alpha: number; width: number; dash: number[]; xs: number[] }
        >();
        const placedGuideBuckets = new Set<number>();
        for (const { mx, marker } of prioritized) {
          const isAnnualSpring = marker.category === "SEASONAL" && marker.pillTag === "0° Eq";
          const gBucket = Math.floor(mx / 10);
          if (!isAnnualSpring && placedGuideBuckets.has(gBucket)) continue;
          if (decimateDense || !isAnnualSpring) placedGuideBuckets.add(gBucket);

          let tierKey = "MINOR";
          let alpha = 0.34 * lodAlphaScale;
          let lineWidth = 1.0;
          let dash = [2, 4];

          if (marker.category === "SEASONAL") {
            tierKey = "SEASONAL";
            alpha = 0.54 * lodAlphaScale;
            lineWidth = 1.5;
            dash = [8, 4];
          } else if (
            marker.category === "ANNIVERSARY" ||
            marker.category === "LONG_DURATION"
          ) {
            tierKey = "MAJOR";
            alpha = 0.48 * lodAlphaScale;
            lineWidth = 1.25;
            dash = [5, 4];
          }

          const bucketId = `${marker.color}|${tierKey}`;
          let bucket = buckets.get(bucketId);
          if (!bucket) {
            bucket = { color: marker.color, alpha, width: lineWidth, dash, xs: [] };
            buckets.set(bucketId, bucket);
          }
          bucket.xs.push(mx);
        }

        for (const b of buckets.values()) {
          ctx.strokeStyle = b.color;
          ctx.globalAlpha = b.alpha;
          ctx.lineWidth = b.width;
          ctx.setLineDash(b.dash);
          ctx.beginPath();
          for (let i = 0; i < b.xs.length; i++) {
            const mx = b.xs[i];
            ctx.moveTo(mx, topRulerClip);
            ctx.lineTo(mx, q1ClipBottom);
          }
          ctx.stroke();
        }

        // Priority-ordered exact-interval collision-safe top badges positioned below DraftingToolbar & HUD (P1-7, P2-6)
        const placedIntervals: { left: number; right: number }[] = [];
        ctx.setLineDash([]);
        ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        const badgeY = topRulerClip + 44;
        const badgeRightBound =
          transparentOverlay.enabled || width < 1180
            ? Math.max(q1ClipLeft + 80, mainRight - 328)
            : mainRight - 2;
        for (const { mx, marker } of prioritized) {
          const trueConf = marker.confluenceCount ?? marker.entries.length;
          const isConfluence = trueConf >= 2;
          const displayTag = marker.pillTag || marker.tag;
          const labelStr = isConfluence
            ? `⚡${trueConf}× ${displayTag}`
            : displayTag;
          const tw = ctx.measureText(labelStr).width + 8;
          const bx = mx - tw / 2;
          if (bx < q1ClipLeft + 2 || bx + tw > badgeRightBound) continue;
          if (placedIntervals.some((it) => bx - 4 <= it.right && bx + tw + 4 >= it.left)) continue;
          placedIntervals.push({ left: bx, right: bx + tw });

          ctx.globalAlpha = 0.96;
          ctx.fillStyle = isConfluence ? "#FFFBEB" : "#FAF9F5";
          ctx.strokeStyle = isConfluence ? "#D97706" : marker.color;
          ctx.lineWidth = isConfluence ? 1.4 : 1.1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx, badgeY, tw, 13, 3);
          else ctx.rect(bx, badgeY, tw, 13);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = marker.color;
          ctx.fillText(labelStr, bx + tw / 2, badgeY + 6.5);
        }
      }
      ctx.restore();
    }

    // 5a1-TBD. Standalone Time by Degrees (TBD) Vertical Markers (same-column deduped + density-aware LOD)
    // Badges render AFTER Transparent Overlay / Master 360 Circle (5a2c-TBD) so vellum fills never wash them out (P2-9).
    let pendingTbdBadgeItems: { mx: number; marker: TbdDegreeMarker; count: number }[] = [];
    if (tbdMarkers.length > 0) {
      ctx.save();
      const topRulerClip = showTopAxis ? 30 : 0;
      const q1ClipLeft = Math.max(mainLeft, Math.round(pan.x));
      const q1ClipBottom = Math.min(mainBottom, Math.round(pan.y));
      if (mainRight > q1ClipLeft && q1ClipBottom > topRulerClip) {
        ctx.beginPath();
        ctx.rect(q1ClipLeft, topRulerClip, mainRight - q1ClipLeft, q1ClipBottom - topRulerClip);
        ctx.clip();

        const visibleTbd: { mx: number; marker: TbdDegreeMarker }[] = [];
        for (const m of tbdMarkers) {
          const mx = Math.round(pan.x + m.gridCol * scaledBase) + 0.5;
          if (mx < q1ClipLeft || mx > mainRight) continue;
          visibleTbd.push({ mx, marker: m });
        }

        // Priority order: Cardinal 90°/180°/360° > 45° > others, then future projections
        const prioritizedTbd = [...visibleTbd].sort((a, b) => {
          const aCard = Math.abs(a.marker.baseAngle % 90) < 1e-3 ? 2 : Math.abs(a.marker.baseAngle % 45) < 1e-3 ? 1 : 0;
          const bCard = Math.abs(b.marker.baseAngle % 90) < 1e-3 ? 2 : Math.abs(b.marker.baseAngle % 45) < 1e-3 ? 1 : 0;
          return bCard - aCard || Number(b.marker.isFuture) - Number(a.marker.isFuture) || a.mx - b.mx;
        });

        // Deduplicate same gridCol at ALL zoom levels to prevent alpha-stacking and track N× count (P1-10)
        const colGroups = new Map<number, { mx: number; marker: TbdDegreeMarker; count: number }>();
        for (const item of prioritizedTbd) {
          const existing = colGroups.get(item.marker.gridCol);
          if (!existing) {
            colGroups.set(item.marker.gridCol, { mx: item.mx, marker: item.marker, count: 1 });
          } else {
            existing.count += 1;
          }
        }
        const dedupedTbd = Array.from(colGroups.values());

        // Density-aware LOD: trigger whenever zoomed out OR average column gap < 12px (P1-10)
        const sortedByX = [...dedupedTbd].sort((a, b) => a.mx - b.mx);
        const avgGapPx =
          sortedByX.length > 1
            ? (sortedByX[sortedByX.length - 1].mx - sortedByX[0].mx) / (sortedByX.length - 1)
            : 999;
        const applyLod = scaledBase < 4 || avgGapPx < 12;

        const usedLodBuckets = new Set<number>();
        const lodFiltered: { mx: number; marker: TbdDegreeMarker; count: number }[] = [];
        for (const g of dedupedTbd) {
          if (applyLod) {
            const bucket = Math.floor(g.mx / 10);
            if (usedLodBuckets.has(bucket)) continue;
            usedLodBuckets.add(bucket);
          }
          lodFiltered.push(g);
        }
        pendingTbdBadgeItems = lodFiltered;

        const tbdLineBuckets = new Map<string, { color: string; alpha: number; width: number; dash: number[]; xs: number[] }>();
        for (const { mx, marker } of lodFiltered) {
          const isCardinal = Math.abs(marker.baseAngle % 90) < 1e-3;
          const key = `${marker.color}|${isCardinal ? "C" : "M"}|${marker.isFuture ? "F" : "H"}`;
          let b = tbdLineBuckets.get(key);
          if (!b) {
            b = {
              color: marker.color,
              alpha: marker.isFuture ? (isCardinal ? 0.72 : 0.56) : isCardinal ? 0.52 : 0.36,
              width: isCardinal ? 1.35 : 1.0,
              dash: isCardinal ? [7, 4] : [3, 4],
              xs: [],
            };
            tbdLineBuckets.set(key, b);
          }
          b.xs.push(mx);
        }

        for (const b of tbdLineBuckets.values()) {
          ctx.strokeStyle = b.color;
          ctx.globalAlpha = b.alpha;
          ctx.lineWidth = b.width;
          ctx.setLineDash(b.dash);
          ctx.beginPath();
          for (let i = 0; i < b.xs.length; i++) {
            const mx = b.xs[i];
            ctx.moveTo(mx, topRulerClip);
            ctx.lineTo(mx, q1ClipBottom);
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 5a2. Semi-Transparent Gann Overlay Sheet (General Sq52/90/144/Circle360 & Permanent 8..19/Custom)
    // Rendered ON TOP of candlesticks/wicks (like physical cellophane vellum) with controlled 15%-60% transparency,
    // and strictly below fixed corner HUD readouts (zIndex 108/110).
    if (transparentOverlay.enabled) {
      const ovTopClip = showTopAxis ? 30 : 0;
      const ovLeftClip = Math.max(mainLeft, Math.round(pan.x));
      const ovBottomClip = Math.min(mainBottom, Math.round(pan.y));
      renderTransparentOverlaySheet({
        ctx,
        config: transparentOverlay,
        lowestSeed,
        highestSeed,
        tieredSeeds,
        candles,
        timePerUnit,
        baseUnit,
        pricePerUnit: safePricePerUnit,
        q1ClipLeft: ovLeftClip,
        q1ClipTop: ovTopClip,
        q1ClipWidth: Math.max(0, mainRight - ovLeftClip),
        q1ClipHeight: Math.max(0, ovBottomClip - ovTopClip),
        worldToScreen,
        priceToWorldY,
      });
    }

    // 5a2b. Independent Master Chart 360° Circle (W.D. Gann Page 401 Square of 12)
    if (master360Circle.enabled) {
      const ovTopClip = showTopAxis ? 30 : 0;
      const ovLeftClip = Math.max(mainLeft, Math.round(pan.x));
      const ovBottomClip = Math.min(mainBottom, Math.round(pan.y));
      renderMaster360CircleSheet({
        ctx,
        config: master360Circle,
        lowestSeed,
        highestSeed,
        tieredSeeds,
        candles,
        timePerUnit,
        baseUnit,
        pricePerUnit: safePricePerUnit,
        q1ClipLeft: ovLeftClip,
        q1ClipTop: ovTopClip,
        q1ClipWidth: Math.max(0, mainRight - ovLeftClip),
        q1ClipHeight: Math.max(0, ovBottomClip - ovTopClip),
        worldToScreen,
        priceToWorldY,
      });
    }

    // 5a2c-TBD. Crisp HiDPI Top TBD Badges rendered above overlay vellum fills, strictly HUD-clear (P1-8, P2-7, P2-9)
    if (pendingTbdBadgeItems.length > 0) {
      ctx.save();
      const topRulerClip = showTopAxis ? 30 : 0;
      const q1ClipLeft = Math.max(mainLeft, Math.round(pan.x));
      const q1ClipBottom = Math.min(mainBottom, Math.round(pan.y));
      if (mainRight > q1ClipLeft && q1ClipBottom > topRulerClip) {
        ctx.beginPath();
        ctx.rect(q1ClipLeft, topRulerClip, mainRight - q1ClipLeft, q1ClipBottom - topRulerClip);
        ctx.clip();

        const placedTbdIntervals: { left: number; right: number }[] = [];
        ctx.setLineDash([]);
        ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const by = Math.round(topRulerClip + 76) + 0.5;
        const cornerHudReserve = showRightAxis ? 328 : 336;
        const hudSafeRight =
          transparentOverlay.enabled || master360Circle.enabled || width < 1380
            ? mainRight - cornerHudReserve
            : mainRight - 2;
        const tbdBadgeRightBound = Math.max(q1ClipLeft, hudSafeRight);

        for (const { mx, marker, count } of pendingTbdBadgeItems) {
          const countPrefix = count > 1 ? `${count}× ` : "";
          const labelStr = `${countPrefix}${marker.isFuture ? `${marker.badgeTag}→` : marker.badgeTag}`;
          const tw = Math.ceil(ctx.measureText(labelStr).width) + 8;
          const bx = Math.round(mx - tw / 2) + 0.5;
          if (bx < q1ClipLeft + 2 || bx + tw > tbdBadgeRightBound) continue;
          if (placedTbdIntervals.some((it) => bx - 4 <= it.right && bx + tw + 4 >= it.left)) continue;
          placedTbdIntervals.push({ left: bx, right: bx + tw });

          ctx.globalAlpha = 0.96;
          ctx.fillStyle = marker.circleMode === "ELLIPTICAL_SOLAR" ? "#F0F9FF" : "#FFFBEB";
          ctx.strokeStyle = marker.color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bx, by, tw, 13, 3);
          else ctx.rect(bx, by, tw, 13);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = marker.color;
          ctx.fillText(labelStr, bx + tw / 2, by + 6.5);
        }
      }
      ctx.restore();
    }

    // 5a2c. Independent Line Tools (Standard Trendline, Horizontal Line, Vertical Line — strictly Quadrant I)
    if (lineDrawings.length > 0) {
      const ovTopClip = showTopAxis ? 30 : 0;
      const ovLeftClip = Math.max(mainLeft, Math.round(pan.x));
      const ovBottomClip = Math.min(mainBottom, Math.round(pan.y));
      renderIndependentLineDrawings({
        ctx,
        lines: lineDrawings,
        candles,
        currentTimeframe: timePerUnit || "1D",
        measurementScaleMode,
        hasOverlayHud: transparentOverlay.enabled || master360Circle.enabled,
        overlayHudCount: (transparentOverlay.enabled ? 1 : 0) + (master360Circle.enabled ? 1 : 0),
        selectedLineId,
        hoveredLineId,
        baseUnit,
        q1ClipLeft: ovLeftClip,
        q1ClipTop: ovTopClip,
        q1ClipWidth: Math.max(0, mainRight - ovLeftClip),
        q1ClipHeight: Math.max(0, ovBottomClip - ovTopClip),
        worldToScreen,
        priceToWorldY,
      });
    }

    // 5a3. 3-Tier Manual Seeds Layer (Historic / Intermediate / Intraday — strictly Quadrant I)
    if (tieredSeeds.length > 0) {
      renderTieredSeedsOnCanvas({
        ctx,
        seeds: tieredSeeds,
        candles,
        currentTimeframe: timePerUnit || "1D",
        panX: pan.x,
        panY: pan.y,
        baseUnit,
        scaledBase,
        mainLeft,
        mainRight,
        mainBottom,
        showTopAxis,
        worldToScreen,
        priceToWorldY,
      });
    }

    // 5b. Individual Custom Gann Angles (Full 15 Angles: 8*1..2*1, 1*1, 1*2..1*8 + Custom P*T)
    if (customAngles.length > 0) {
      ctx.save();
      // Clip strictly to Quadrant I (+x >= 0, +y >= 0) and cleanly between top & bottom axis rulers
      const topRulerClip = showTopAxis ? 30 : 0;
      const q1ClipLeft = Math.max(mainLeft, Math.round(pan.x));
      const q1ClipBottom = Math.min(mainBottom, Math.round(pan.y));
      const q1ClipW = Math.max(0, mainRight - q1ClipLeft);
      const q1ClipH = Math.max(0, q1ClipBottom - topRulerClip);
      if (q1ClipW > 0 && q1ClipH > 0) {
        ctx.beginPath();
        ctx.rect(q1ClipLeft, topRulerClip, q1ClipW, q1ClipH);
        ctx.clip();

        const activeTf = timePerUnit || "1D";
        const maxAngleCols = Math.max(60000, candles.length + 4000);

        for (const angle of customAngles) {
          if (!angle.visible || !isAngleVisibleOnTimeframe(angle, activeTf)) continue;

          const resolvedCol = resolveAngleDisplayCol(
            angle.anchorDate,
            angle.anchorCol,
            candles,
            activeTf
          );
          const endpoint = computeCustomAngleEndpoint(
            resolvedCol,
            angle.anchorPrice,
            angle.priceMult,
            angle.timeMult,
            angle.trend,
            safePricePerUnit,
            maxAngleCols
          );
          // Exact sub-pixel wick alignment at origin + unrounded slope delta (zero Math.round angle drift)
          const anchorWorldY = priceToWorldY(angle.anchorPrice);
          const endWorldY = priceToWorldY(endpoint.endPrice);
          const startScreen = {
            x: Math.round(pan.x + resolvedCol * scaledBase) + 0.5,
            y: pan.y - anchorWorldY * zoom,
          };
          const endScreen = {
            x: startScreen.x + (endpoint.endCol - resolvedCol) * scaledBase,
            y: startScreen.y - (endWorldY - anchorWorldY) * zoom,
          };

          const isSelected = angle.id === selectedAngleId;
          const isHoveredRay = angle.id === hoveredAngleId;

          // Subtle glow halo when hovered or selected on-graph
          if (isSelected || isHoveredRay) {
            ctx.save();
            ctx.strokeStyle = angle.color;
            ctx.globalAlpha = isSelected ? 0.28 : 0.18;
            ctx.lineWidth = isSelected ? 7.5 : 5.5;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(startScreen.x, startScreen.y);
            ctx.lineTo(endScreen.x, endScreen.y);
            ctx.stroke();
            ctx.restore();
          }

          // Ray stroke in permanent fixed per-angle color
          ctx.strokeStyle = angle.color;
          ctx.lineWidth = isSelected ? 2.8 : isHoveredRay ? 2.4 : 1.8;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(startScreen.x, startScreen.y);
          ctx.lineTo(endScreen.x, endScreen.y);
          ctx.stroke();

          // Pinpoint drafting anchor directly on the exact wick tip (never hides the black candle wick)
          if (isSelected || isHoveredRay) {
            ctx.save();
            ctx.strokeStyle = angle.color;
            ctx.globalAlpha = isSelected ? 0.65 : 0.45;
            ctx.lineWidth = isSelected ? 1.8 : 1.4;
            ctx.beginPath();
            ctx.arc(startScreen.x, startScreen.y, isSelected ? 8.5 : 6.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          ctx.fillStyle = angle.color;
          ctx.beginPath();
          ctx.arc(startScreen.x, startScreen.y, isSelected ? 3 : 2.2, 0, Math.PI * 2);
          ctx.fill();

          // Anchor coordinate pill respecting active Measurement Scale mode when angle is hovered or selected (skip if off-screen)
          if (
            (isSelected || isHoveredRay) &&
            startScreen.x >= q1ClipLeft - 8 &&
            startScreen.x <= mainRight + 8 &&
            startScreen.y >= topRulerClip - 8 &&
            startScreen.y <= q1ClipBottom + 8
          ) {
            const anchorText = formatAnchorCoordinate(
              angle.anchorDate,
              resolvedCol,
              angle.anchorPrice,
              candles,
              activeTf,
              "PRICE_TIME"
            );
            drawClampedCalloutPill({
              ctx,
              text: `⚓ ${anchorText}`,
              anchorX: startScreen.x,
              anchorY: startScreen.y,
              color: angle.color,
              bounds: {
                left: q1ClipLeft,
                right: mainRight,
                top: topRulerClip,
                bottom: q1ClipBottom,
              },
              offsetY: angle.trend === "BUY" ? 18 : -18,
              hasOverlayHud: transparentOverlay.enabled || master360Circle.enabled,
              overlayHudCount: (transparentOverlay.enabled ? 1 : 0) + (master360Circle.enabled ? 1 : 0),
            });
          }

          // Baseline termination marker when Sell Trend descends to hit ₹0 cleanly (skip zero-length rays)
          if (endpoint.hitsZeroBaseline && endpoint.endCol > resolvedCol) {
            ctx.fillStyle = angle.color;
            ctx.beginPath();
            ctx.arc(endScreen.x, endScreen.y, 3, 0, Math.PI * 2);
            ctx.fill();
          }

          // Direction & Ratio Pill Label (e.g., "▲ 2*1", "▼ 4*1", "▲ 1*1")
          const dx = endScreen.x - startScreen.x;
          const dy = endScreen.y - startScreen.y;
          const len = Math.hypot(dx, dy);
          if (len > 20) {
            // Keep label neatly inside visible vertical viewport even for very steep 8*1 rays
            let labelDist = Math.min(110, len * 0.5);
            if (dy < -1 && startScreen.y > topRulerClip + 20) {
              const maxDistToTop = ((startScreen.y - (topRulerClip + 18)) * len) / Math.abs(dy);
              labelDist = Math.min(labelDist, Math.max(24, maxDistToTop * 0.85));
            }
            const lx = startScreen.x + (dx / len) * labelDist;
            const ly = startScreen.y + (dy / len) * labelDist;

            ctx.font = "bold 9.5px 'Courier New', Courier, monospace";
            const txtW = ctx.measureText(angle.label).width;
            const boxW = txtW + 8;
            const boxH = 14;
            let bx = lx - boxW / 2;
            let by = ly - boxH / 2;
            // Dodge top-right BaseUnitCornerReadout HUD (P2-1)
            if (bx + boxW > mainRight - 332 && by < topRulerClip + 136) {
              by = Math.min(q1ClipBottom - boxH - 4, topRulerClip + 140);
            }
            const labelCenterX = bx + boxW / 2;
            const labelCenterY = by + boxH / 2;

            ctx.fillStyle = "rgba(247, 246, 240, 0.94)";
            ctx.strokeStyle = angle.color;
            ctx.lineWidth = 1;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(bx, by, boxW, boxH, 3);
            else ctx.rect(bx, by, boxW, boxH);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = angle.color;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(angle.label, labelCenterX, labelCenterY + 0.5);
          }
        }
      }
      ctx.restore();
    }

    // 6. Modular Overlay Extensions (Decoupled Plugin Architecture)
    const overlays = GridBridge.getOverlays();
    if (overlays.size > 0) {
      overlays.forEach((renderer) => {
        try {
          ctx.save();
          renderer(ctx, GridBridge, { width, height, dpr });
          ctx.restore();
        } catch (err) {
          console.error("[GannCanvas] Error in modular overlay renderer:", err);
          ctx.restore();
        }
      });
    }
  }, [
    pan,
    zoom,
    baseUnit,
    chartMode,
    showSwingVisualizer,
    showMechanicalTrend1D,
    mechanicalTrend1D,
    showMechanicalTrend2D,
    mechanicalTrend2D,
    showMechanicalTrend3D,
    mechanicalTrend3D,
    showSwingBalanceLabels,
    swingBalanceDisplayMode,
    showHarmonicResistance,
    harmonicResistanceConfig,
    harmonicResistanceResult,
    swingBalanceLegs,
    showLeftAxis,
    showRightAxis,
    showTopAxis,
    showBottomAxis,
    candles,
    validSwings,
    customAngles,
    importantDateMarkers,
    monthlyImportantBands,
    tbdMarkers,
    customSeeds,
    tieredSeeds,
    timePerUnit,
    transparentOverlay,
    master360Circle,
    lineDrawings,
    measurementScaleMode,
    selectedLineId,
    hoveredLineId,
    lowestSeed,
    highestSeed,
    selectedAngleId,
    hoveredAngleId,
    basePrice,
    pricePerUnit,
    priceCeiling,
    highestPrice,
    priceToWorldY,
    worldToScreen,
    activeSymbol,
    isHarmonicResistancePickArmed,
    updateCursor,
  ]);

  /**
   * LAYER 3 (z-index: 25): Static 4-Sided Axis Ruler Tracks & Corner Junctions
   * Completely isolated from mousemove events (Audits 4.2 & 4.3).
   * Redraws ONLY on pan/zoom or axis toggle operations.
   */
  const renderRulers = useCallback(() => {
    const canvas = rulerCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const scaledBase = baseUnit * zoom;
    const topLeftWorld = screenToWorld(0, 0);
    const bottomRightWorld = screenToWorld(width, height);

    const minWorldX = Math.min(topLeftWorld.x, bottomRightWorld.x);
    const maxWorldX = Math.max(topLeftWorld.x, bottomRightWorld.x);
    const minWorldY = Math.min(topLeftWorld.y, bottomRightWorld.y);
    const maxWorldY = Math.max(topLeftWorld.y, bottomRightWorld.y);

    const startCol = Math.floor(minWorldX / baseUnit) - 1;
    const endCol = Math.ceil(maxWorldX / baseUnit) + 1;
    const startRow = Math.floor(minWorldY / baseUnit) - 1;
    const endRow = Math.ceil(maxWorldY / baseUnit) + 1;

    const leftRulerWidth = showLeftAxis ? 84 : 0;
    const rightRulerWidth = showRightAxis ? 88 : 0;
    const topRulerHeight = showTopAxis ? 30 : 0;
    const bottomRulerHeight = showBottomAxis ? 32 : 0;

    const mainLeft = Math.round(leftRulerWidth);
    const mainRight = Math.round(width - rightRulerWidth);
    const mainTop = Math.round(topRulerHeight);
    const mainBottom = Math.round(height - bottomRulerHeight);

    ctx.save();
    const rulerBg = isAxisTransparent
      ? "rgba(247, 246, 240, 0.75)"
      : DRAFTING_THEME.paperBackground;
    const rulerBorder = "rgba(74, 120, 102, 0.50)";
    const charcoal = "#2C2C2C";
    const gannGreen = "rgba(74, 120, 102, 0.85)";
    const minorTickStroke = "rgba(74, 120, 102, 0.60)";
    // Dynamic tick stride eliminates 200k+ draw calls at extreme zoom-out (P0-1)
    const tickStep =
      scaledBase < 2
        ? subdivisions * Math.max(1, Math.ceil(4 / Math.max(0.05, scaledBase * subdivisions)))
        : scaledBase < 4
        ? subdivisions
        : 1;
    const majorStep = Math.max(subdivisions, tickStep);

    // 1. LEFT PRICE TRACK (Y-AXIS - Strictly positive Y >= 0, Clipped to [mainTop, mainBottom], World-Anchored Labels, ₹0 Origin Preserved)
    const yLabelStep = majorStep * Math.max(1, Math.ceil(16 / Math.max(1, majorStep * scaledBase)));
    if (showLeftAxis) {
      const axisY = Math.round(pan.y);
      const rulerBottom = axisY >= 0 ? Math.min(mainBottom, axisY) : 0;
      const trackHeight = Math.max(0, mainBottom - mainTop);
      if (trackHeight > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, mainTop, leftRulerWidth, trackHeight);
        ctx.clip();

        ctx.fillStyle = rulerBg;
        ctx.fillRect(0, mainTop, leftRulerWidth, trackHeight);
        ctx.strokeStyle = rulerBorder;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(Math.round(leftRulerWidth) - 0.5, mainTop);
        ctx.lineTo(Math.round(leftRulerWidth) - 0.5, mainBottom);
        ctx.stroke();

        const effectiveStartRow = Math.max(0, startRow);
        const firstStepRow = Math.ceil(effectiveStartRow / tickStep) * tickStep;
        const firstMajorRow = Math.ceil(effectiveStartRow / majorStep) * majorStep;
        const firstYLabelRow = Math.ceil(effectiveStartRow / yLabelStep) * yLabelStep;

        if (tickStep < subdivisions) {
          ctx.strokeStyle = minorTickStroke;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          for (let row = firstStepRow; row <= endRow; row += tickStep) {
            if (row % subdivisions === 0) continue;
            const sy = Math.round(pan.y - row * scaledBase) + 0.5;
            if (sy < mainTop || sy > mainBottom || sy > rulerBottom + 0.5) continue;
            const tickLength = row % 2 === 0 ? 5 : 3;
            ctx.moveTo(leftRulerWidth, sy);
            ctx.lineTo(leftRulerWidth - tickLength, sy);
          }
          ctx.stroke();
        }

        ctx.strokeStyle = charcoal;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let row = firstMajorRow; row <= endRow; row += majorStep) {
          const sy = Math.round(pan.y - row * scaledBase) + 0.5;
          if (sy < mainTop || sy > mainBottom || sy > rulerBottom + 0.5) continue;
          ctx.moveTo(leftRulerWidth, sy);
          ctx.lineTo(leftRulerWidth - 8, sy);
        }
        ctx.stroke();

        ctx.textBaseline = "middle";
        for (let row = firstYLabelRow; row <= endRow; row += yLabelStep) {
          const sy = Math.round(pan.y - row * scaledBase) + 0.5;
          if (sy < mainTop + 6 || sy > mainBottom - 6 || sy > rulerBottom + 0.5) continue;

          const priceVal = Math.max(0, (basePrice || 0) + row * safePricePerUnit);
          const priceStr = formatInrPrice(priceVal);
          const inchStr = `${row / subdivisions}"`;

          ctx.font = "bold 10px 'Courier New', Courier, monospace";
          const priceW = ctx.measureText(priceStr).width;
          ctx.font = "8px 'Courier New', Courier, monospace";
          const inchW = ctx.measureText(inchStr).width;

          ctx.fillStyle = charcoal;
          ctx.font = "bold 10px 'Courier New', Courier, monospace";
          ctx.textAlign = "left";
          ctx.fillText(priceStr, 6, sy, leftRulerWidth - 16);

          if (priceW + inchW + 18 <= leftRulerWidth) {
            ctx.fillStyle = "rgba(74, 120, 102, 0.70)";
            ctx.font = "8px 'Courier New', Courier, monospace";
            ctx.textAlign = "right";
            ctx.fillText(inchStr, leftRulerWidth - 10, sy);
          }
        }
        ctx.restore();
      }
    }

    // 2. RIGHT PRICE TRACK (Y-AXIS - Strictly positive Y >= 0, Clipped to [mainTop, mainBottom], World-Anchored Labels, ₹0 Origin Preserved)
    if (showRightAxis) {
      const axisY = Math.round(pan.y);
      const rulerBottom = axisY >= 0 ? Math.min(mainBottom, axisY) : 0;
      const trackHeight = Math.max(0, mainBottom - mainTop);
      if (trackHeight > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(mainRight, mainTop, rightRulerWidth, trackHeight);
        ctx.clip();

        ctx.fillStyle = rulerBg;
        ctx.fillRect(mainRight, mainTop, rightRulerWidth, trackHeight);
        ctx.strokeStyle = rulerBorder;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(Math.round(mainRight) + 0.5, mainTop);
        ctx.lineTo(Math.round(mainRight) + 0.5, mainBottom);
        ctx.stroke();

        const effectiveStartRow = Math.max(0, startRow);
        const firstStepRow = Math.ceil(effectiveStartRow / tickStep) * tickStep;
        const firstMajorRow = Math.ceil(effectiveStartRow / majorStep) * majorStep;
        const firstYLabelRow = Math.ceil(effectiveStartRow / yLabelStep) * yLabelStep;

        if (tickStep < subdivisions) {
          ctx.strokeStyle = minorTickStroke;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          for (let row = firstStepRow; row <= endRow; row += tickStep) {
            if (row % subdivisions === 0) continue;
            const sy = Math.round(pan.y - row * scaledBase) + 0.5;
            if (sy < mainTop || sy > mainBottom || sy > rulerBottom + 0.5) continue;
            const tickLength = row % 2 === 0 ? 5 : 3;
            ctx.moveTo(mainRight, sy);
            ctx.lineTo(mainRight + tickLength, sy);
          }
          ctx.stroke();
        }

        ctx.strokeStyle = charcoal;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let row = firstMajorRow; row <= endRow; row += majorStep) {
          const sy = Math.round(pan.y - row * scaledBase) + 0.5;
          if (sy < mainTop || sy > mainBottom || sy > rulerBottom + 0.5) continue;
          ctx.moveTo(mainRight, sy);
          ctx.lineTo(mainRight + 8, sy);
        }
        ctx.stroke();

        ctx.textBaseline = "middle";
        for (let row = firstYLabelRow; row <= endRow; row += yLabelStep) {
          const sy = Math.round(pan.y - row * scaledBase) + 0.5;
          if (sy < mainTop + 6 || sy > mainBottom - 6 || sy > rulerBottom + 0.5) continue;

          const priceVal = Math.max(0, (basePrice || 0) + row * safePricePerUnit);
          const priceStr = formatInrPrice(priceVal);
          const inchStr = `${row / subdivisions}"`;

          ctx.font = "bold 10px 'Courier New', Courier, monospace";
          const priceW = ctx.measureText(priceStr).width;
          ctx.font = "8px 'Courier New', Courier, monospace";
          const inchW = ctx.measureText(inchStr).width;

          ctx.fillStyle = charcoal;
          ctx.font = "bold 10px 'Courier New', Courier, monospace";
          ctx.textAlign = "left";
          ctx.fillText(priceStr, mainRight + 10, sy, rightRulerWidth - 18);

          if (priceW + inchW + 20 <= rightRulerWidth) {
            ctx.fillStyle = "rgba(74, 120, 102, 0.70)";
            ctx.font = "8px 'Courier New', Courier, monospace";
            ctx.textAlign = "right";
            ctx.fillText(inchStr, width - 8, sy);
          }
        }
        ctx.restore();
      }
    }

    const isIntradayAxis = (getTimeframeMinutes(timePerUnit) ?? 1440) < 1440;
    const formatAxisCalendarTick = (
      isoOrDateTime: string,
      prevDatePart: string | null
    ): { label: string; datePart: string | null } => {
      if (!isIntradayAxis) {
        return { label: formatShortDate(isoOrDateTime), datePart: isoOrDateTime.slice(0, 10) };
      }
      const datePart = isoOrDateTime.slice(0, 10);
      const timeMatch = isoOrDateTime.match(/(\d{2}:\d{2})/);
      const timePart = timeMatch ? timeMatch[1] : "";
      if (!timePart) {
        return { label: formatShortDate(datePart), datePart };
      }
      if (datePart !== prevDatePart) {
        return { label: `${formatCompactDayMonth(datePart)} ${timePart}`, datePart };
      }
      return { label: timePart, datePart };
    };

    // Pre-compute priority-ordered, exact-interval collision-safe X-axis pills for active highlighted Important Dates (P1-8)
    // Shown in CALENDAR_DATES mode on bottom axis (or mirrored to top axis when bottom axis is hidden)
    const keyPillPositions: {
      sx: number;
      left: number;
      right: number;
      pw: number;
      pillText: string;
      marker: (typeof importantDateMarkers)[number];
    }[] = [];
    if (
      (showBottomAxis || showTopAxis) &&
      xAxisTimeMode === "CALENDAR_DATES" &&
      importantDateMarkers.length > 0
    ) {
      ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
      const visibleCandidates: {
        sx: number;
        left: number;
        right: number;
        pw: number;
        pillText: string;
        marker: (typeof importantDateMarkers)[number];
      }[] = [];
      for (const marker of importantDateMarkers) {
        const sx = Math.round(pan.x + marker.gridCol * scaledBase) + 0.5;
        if (sx < mainLeft + 24 || sx > mainRight - 24) continue;
        const pillText = `${formatCompactDayMonth(marker.date)} · ${marker.pillTag || marker.tag}`;
        const pw = Math.min(112, ctx.measureText(pillText).width + 9);
        const left = Math.max(mainLeft + 2, Math.min(mainRight - pw - 2, Math.round(sx - pw / 2)));
        const right = left + pw;
        visibleCandidates.push({ sx, left, right, pw, pillText, marker });
      }
      visibleCandidates.sort(
        (a, b) =>
          CATEGORY_PRIORITY[b.marker.category] - CATEGORY_PRIORITY[a.marker.category] ||
          (b.marker.confluenceCount ?? b.marker.entries.length) -
            (a.marker.confluenceCount ?? a.marker.entries.length) ||
          a.sx - b.sx
      );
      for (const cand of visibleCandidates) {
        if (keyPillPositions.some((p) => cand.left - 4 <= p.right && cand.right + 4 >= p.left)) continue;
        keyPillPositions.push(cand);
      }
      keyPillPositions.sort((a, b) => a.sx - b.sx);
    }

    // Priority-ordered colored X-axis tick caps (3px width, 4px spatial dedup — P1-9)
    const priorityAxisCaps: { sx: number; color: string }[] = [];
    if ((showBottomAxis || showTopAxis) && importantDateMarkers.length > 0) {
      const capCandidates: { sx: number; color: string; prio: number }[] = [];
      for (const marker of importantDateMarkers) {
        const sx = Math.round(pan.x + marker.gridCol * scaledBase) + 0.5;
        if (sx < mainLeft || sx > mainRight) continue;
        capCandidates.push({ sx, color: marker.color, prio: CATEGORY_PRIORITY[marker.category] });
      }
      capCandidates.sort((a, b) => b.prio - a.prio || a.sx - b.sx);
      const usedCapBuckets = new Set<number>();
      for (const c of capCandidates) {
        const bucket = Math.floor(c.sx / 4);
        if (usedCapBuckets.has(bucket)) continue;
        usedCapBuckets.add(bucket);
        priorityAxisCaps.push({ sx: c.sx, color: c.color });
      }
    }

    // World-anchored label stride prevents horizontal-pan label flicker when zoomed out (P1-8)
    const minAxisGap = xAxisTimeMode === "CALENDAR_DATES" ? (isIntradayAxis ? 86 : 78) : 84;
    const axisLabelStep =
      majorStep * Math.max(1, Math.ceil(minAxisGap / Math.max(1, majorStep * scaledBase)));

    // 3. TOP TIME TRACK (X-AXIS - Dual Mode, Clipped & Collision-Safe)
    if (showTopAxis) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(mainLeft, 0, Math.max(0, mainRight - mainLeft), topRulerHeight);
      ctx.clip();

      ctx.fillStyle = rulerBg;
      ctx.fillRect(mainLeft, 0, mainRight - mainLeft, topRulerHeight);
      ctx.strokeStyle = rulerBorder;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(mainLeft, Math.round(topRulerHeight) - 0.5);
      ctx.lineTo(mainRight, Math.round(topRulerHeight) - 0.5);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const effectiveStartCol = Math.max(0, startCol);
      const firstStepCol = Math.ceil(effectiveStartCol / tickStep) * tickStep;
      const firstMajorCol = Math.ceil(effectiveStartCol / majorStep) * majorStep;
      const firstTopLabelCol = Math.ceil(effectiveStartCol / axisLabelStep) * axisLabelStep;
      let lastTopLabelRightX = -Infinity;
      let prevTopDatePart: string | null = null;
      const showTopKeyPills = !showBottomAxis && keyPillPositions.length > 0;

      if (tickStep < subdivisions) {
        ctx.strokeStyle = minorTickStroke;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let col = firstStepCol; col <= endCol; col += tickStep) {
          if (col % subdivisions === 0) continue;
          const sx = Math.round(pan.x + col * scaledBase) + 0.5;
          if (sx < mainLeft || sx > mainRight) continue;
          const tickLength = col % 2 === 0 ? 5 : 3;
          ctx.moveTo(sx, topRulerHeight);
          ctx.lineTo(sx, topRulerHeight - tickLength);
        }
        ctx.stroke();
      }

      ctx.strokeStyle = charcoal;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let col = firstMajorCol; col <= endCol; col += majorStep) {
        const sx = Math.round(pan.x + col * scaledBase) + 0.5;
        if (sx < mainLeft || sx > mainRight) continue;
        ctx.moveTo(sx, topRulerHeight);
        ctx.lineTo(sx, topRulerHeight - 8);
      }
      ctx.stroke();

      ctx.fillStyle = charcoal;
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      for (let col = firstTopLabelCol; col <= endCol; col += axisLabelStep) {
        const sx = Math.round(pan.x + col * scaledBase) + 0.5;
        if (sx < mainLeft || sx > mainRight) continue;

        let colStr = "";
        let nextDatePart: string | null = prevTopDatePart;
        if (xAxisTimeMode === "CALENDAR_DATES") {
          const iso = resolveDateForGridCol(candles, col, timePerUnit, activeSymbol);
          const fmt = formatAxisCalendarTick(iso, prevTopDatePart);
          colStr = fmt.label;
          nextDatePart = fmt.datePart;
        } else {
          const inchIdx = col / subdivisions;
          colStr = `${inchIdx}" [T+${col}]`;
        }

        const labelW = ctx.measureText(colStr).width;
        if (sx - labelW / 2 < mainLeft + 4 || sx + labelW / 2 > mainRight - 4) continue;
        if (sx - labelW / 2 < lastTopLabelRightX + 10) continue;
        if (
          showTopKeyPills &&
          keyPillPositions.some((p) => sx + labelW / 2 + 6 >= p.left && sx - labelW / 2 - 6 <= p.right)
        ) {
          continue;
        }

        ctx.fillText(colStr, sx, topRulerHeight / 2);
        lastTopLabelRightX = sx + labelW / 2;
        prevTopDatePart = nextDatePart;
      }

      if (!showBottomAxis && priorityAxisCaps.length > 0) {
        for (const cap of priorityAxisCaps) {
          ctx.fillStyle = cap.color;
          ctx.fillRect(Math.round(cap.sx) - 1, topRulerHeight - 4, 3, 4);
        }
      }
      if (showTopKeyPills) {
        ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const { left: px, pw, pillText, marker } of keyPillPositions) {
          const ph = 15;
          const py = Math.max(2, Math.round((topRulerHeight - ph) / 2) - 1);

          ctx.fillStyle = marker.color;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(px, py, pw, ph, 3);
          else ctx.rect(px, py, pw, ph);
          ctx.fill();

          ctx.fillStyle = "#FFFFFF";
          ctx.fillText(pillText, px + pw / 2, py + ph / 2 + 0.5, pw - 4);
        }
      }
      ctx.restore();
    }

    // 4. BOTTOM TIME TRACK (X-AXIS - Strictly positive X >= 0, Clipped, Dual Mode & Color-Coded Key Dates)
    if (showBottomAxis) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(mainLeft, mainBottom, Math.max(0, mainRight - mainLeft), bottomRulerHeight);
      ctx.clip();

      ctx.fillStyle = rulerBg;
      ctx.fillRect(mainLeft, mainBottom, mainRight - mainLeft, bottomRulerHeight);
      ctx.strokeStyle = rulerBorder;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(mainLeft, Math.round(mainBottom) + 0.5);
      ctx.lineTo(mainRight, Math.round(mainBottom) + 0.5);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const effectiveStartCol = Math.max(0, startCol);
      let lastBottomLabelRightX = -Infinity;
      let prevBottomDatePart: string | null = null;

      const firstStepColBtm = Math.ceil(effectiveStartCol / tickStep) * tickStep;
      const firstMajorColBtm = Math.ceil(effectiveStartCol / majorStep) * majorStep;
      const firstBtmLabelCol = Math.ceil(effectiveStartCol / axisLabelStep) * axisLabelStep;

      if (tickStep < subdivisions) {
        ctx.strokeStyle = minorTickStroke;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let col = firstStepColBtm; col <= endCol; col += tickStep) {
          if (col % subdivisions === 0) continue;
          const sx = Math.round(pan.x + col * scaledBase) + 0.5;
          if (sx < mainLeft || sx > mainRight) continue;
          const tickLength = col % 2 === 0 ? 5 : 3;
          ctx.moveTo(sx, mainBottom);
          ctx.lineTo(sx, mainBottom + tickLength);
        }
        ctx.stroke();
      }

      ctx.strokeStyle = charcoal;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let col = firstMajorColBtm; col <= endCol; col += majorStep) {
        const sx = Math.round(pan.x + col * scaledBase) + 0.5;
        if (sx < mainLeft || sx > mainRight) continue;
        ctx.moveTo(sx, mainBottom);
        ctx.lineTo(sx, mainBottom + 8);
      }
      ctx.stroke();

      ctx.fillStyle = charcoal;
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      for (let col = firstBtmLabelCol; col <= endCol; col += axisLabelStep) {
        const sx = Math.round(pan.x + col * scaledBase) + 0.5;
        if (sx < mainLeft || sx > mainRight) continue;

        let colStr = "";
        let nextDatePart: string | null = prevBottomDatePart;
        if (xAxisTimeMode === "CALENDAR_DATES") {
          const iso = resolveDateForGridCol(candles, col, timePerUnit, activeSymbol);
          const fmt = formatAxisCalendarTick(iso, prevBottomDatePart);
          colStr = fmt.label;
          nextDatePart = fmt.datePart;
        } else {
          const inchIdx = col / subdivisions;
          colStr = `${inchIdx}" [T+${col}]`;
        }

        const labelW = ctx.measureText(colStr).width;
        if (sx - labelW / 2 < mainLeft + 4 || sx + labelW / 2 > mainRight - 4) continue;
        if (sx - labelW / 2 < lastBottomLabelRightX + 10) continue;

        // Skip baseline T+no or plain calendar text if a color-coded key date pill occupies this X slot (P1-8)
        const collidesWithPill = keyPillPositions.some(
          (p) => sx + labelW / 2 + 6 >= p.left && sx - labelW / 2 - 6 <= p.right
        );
        if (!collidesWithPill) {
          ctx.fillText(colStr, sx, mainBottom + 19);
          lastBottomLabelRightX = sx + labelW / 2;
          prevBottomDatePart = nextDatePart;
        }
      }

      // Priority-ordered colored axis tick caps for ALL visible important dates (P1-9)
      for (const cap of priorityAxisCaps) {
        ctx.fillStyle = cap.color;
        ctx.fillRect(Math.round(cap.sx) - 1, mainBottom, 3, 4);
      }

      // Stamp color-coded Calendar Date pills on active highlighted Important Dates (exact clamped intervals — P1-8)
      ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const { left: px, pw, pillText, marker } of keyPillPositions) {
        const ph = 15;
        const py = mainBottom + 11;

        ctx.fillStyle = marker.color;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px, py, pw, ph, 3);
        else ctx.rect(px, py, pw, ph);
        ctx.fill();

        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(pillText, px + pw / 2, py + ph / 2 + 0.5, pw - 4);
      }
      ctx.restore();
    }

    // 5. CORNER JUNCTION BOXES
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (showTopAxis && showLeftAxis) {
      ctx.fillStyle = rulerBg;
      ctx.fillRect(0, 0, leftRulerWidth, topRulerHeight);
      ctx.strokeStyle = rulerBorder;
      ctx.strokeRect(0.5, 0.5, leftRulerWidth - 1, topRulerHeight - 1);
      ctx.fillStyle = gannGreen;
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.fillText("K&E 8x8", leftRulerWidth / 2, topRulerHeight / 2);
    }

    if (showTopAxis && showRightAxis) {
      ctx.fillStyle = rulerBg;
      ctx.fillRect(mainRight, 0, rightRulerWidth, topRulerHeight);
      ctx.strokeStyle = rulerBorder;
      ctx.strokeRect(mainRight + 0.5, 0.5, rightRulerWidth - 1, topRulerHeight - 1);
      ctx.fillStyle = gannGreen;
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.fillText("K&E 8x8", mainRight + rightRulerWidth / 2, topRulerHeight / 2);
    }

    if (showBottomAxis && showLeftAxis) {
      ctx.fillStyle = rulerBg;
      ctx.fillRect(0, mainBottom, leftRulerWidth, bottomRulerHeight);
      ctx.strokeStyle = rulerBorder;
      ctx.strokeRect(0.5, mainBottom + 0.5, leftRulerWidth - 1, bottomRulerHeight - 1);
      ctx.fillStyle = gannGreen;
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.fillText("K&E 8x8", leftRulerWidth / 2, mainBottom + bottomRulerHeight / 2);
    }

    if (showBottomAxis && showRightAxis) {
      ctx.fillStyle = rulerBg;
      ctx.fillRect(mainRight, mainBottom, rightRulerWidth, bottomRulerHeight);
      ctx.strokeStyle = rulerBorder;
      ctx.strokeRect(mainRight + 0.5, mainBottom + 0.5, rightRulerWidth - 1, bottomRulerHeight - 1);
      ctx.fillStyle = gannGreen;
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.fillText("K&E 8x8", mainRight + rightRulerWidth / 2, mainBottom + bottomRulerHeight / 2);
    }

    ctx.restore();
  }, [
    pan,
    zoom,
    baseUnit,
    subdivisions,
    isAxisTransparent,
    xAxisTimeMode,
    importantDateMarkers,
    candles,
    timePerUnit,
    showTopAxis,
    showBottomAxis,
    showLeftAxis,
    showRightAxis,
    basePrice,
    pricePerUnit,
    screenToWorld,
    activeSymbol,
  ]);

  /**
   * LAYER 4 (z-index: 30): Precision Crosshair & Dirty-Rect Reticle
   * Audits 4.2 & 4.3 Resolution: ZERO full-frame clearRect on mouse moves.
   * Erases ONLY the exact bounding rectangles of the previous crosshair lines & badges.
   */
  const renderCrosshair = useCallback(() => {
    const canvas = crosshairCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // If pan or zoom changed, reset dirty tracking and clear full frame once
    const panZoomChanged =
      prevPanZoomRef.current.panX !== pan.x ||
      prevPanZoomRef.current.panY !== pan.y ||
      prevPanZoomRef.current.zoom !== zoom;

    if (panZoomChanged) {
      prevPanZoomRef.current = { panX: pan.x, panY: pan.y, zoom };
      ctx.clearRect(0, 0, width, height);
      prevDirtyRectsRef.current = null;
      if (isHovered && lastMousePosRef.current) {
        updateCursor(lastMousePosRef.current.x, lastMousePosRef.current.y);
      }
    }

    // 1. Erase previous microscopic dirty rectangles (if any) or full clear during/after Angle, Line, or Seed Pick Mode
    const isLineDrawActive = activeLineTool !== "NONE";
    const isSeedPickActive = Boolean(activeTieredSeedPick);
    const exitedAngleDrawMode = prevAngleDrawModeRef.current && !isAngleDrawMode;
    const exitedLineDrawMode = prevLineDrawModeRef.current && !isLineDrawActive;
    const exitedSeedPickMode = prevTieredSeedPickRef.current && !isSeedPickActive;
    prevAngleDrawModeRef.current = isAngleDrawMode;
    prevLineDrawModeRef.current = isLineDrawActive;
    prevTieredSeedPickRef.current = isSeedPickActive;
    if (
      isAngleDrawMode ||
      exitedAngleDrawMode ||
      isLineDrawActive ||
      exitedLineDrawMode ||
      isSeedPickActive ||
      exitedSeedPickMode
    ) {
      ctx.clearRect(0, 0, width, height);
      prevDirtyRectsRef.current = null;
    } else if (prevDirtyRectsRef.current && prevDirtyRectsRef.current.length > 0) {
      for (const r of prevDirtyRectsRef.current) {
        ctx.clearRect(r.x, r.y, r.w, r.h);
      }
      prevDirtyRectsRef.current = null;
    }

    // 1a. Live Dashed Preview when an Independent Line Tool (Trendline / Horizontal / Vertical) is armed
    if (isHovered && isLineDrawActive && linePreviewRef.current) {
      const leftRulerWidth = showLeftAxis ? 84 : 0;
      const rightRulerWidth = showRightAxis ? 88 : 0;
      const topRulerClip = showTopAxis ? 30 : 0;
      const bottomRulerClip = height - (showBottomAxis ? 32 : 0);
      const q1ClipLeft = Math.max(Math.round(leftRulerWidth), Math.round(pan.x));
      const q1ClipBottom = Math.min(bottomRulerClip, Math.round(pan.y));
      const q1ClipW = Math.max(0, Math.round(width - rightRulerWidth) - q1ClipLeft);
      const q1ClipH = Math.max(0, q1ClipBottom - topRulerClip);
      renderPendingLinePreview({
        ctx,
        preview: linePreviewRef.current,
        candles,
        currentTimeframe: timePerUnit || "1D",
        measurementScaleMode,
        hasOverlayHud: transparentOverlay.enabled || master360Circle.enabled,
        overlayHudCount: (transparentOverlay.enabled ? 1 : 0) + (master360Circle.enabled ? 1 : 0),
        baseUnit,
        q1ClipLeft,
        q1ClipTop: topRulerClip,
        q1ClipWidth: q1ClipW,
        q1ClipHeight: q1ClipH,
        worldToScreen,
        priceToWorldY,
      });
    }

    const newDirtyRects: DirtyRect[] = [];

    // 1b. Live Custom Gann Angle Snap Preview & Ghost Ray (when Angle Draw Mode is active)
    if (isHovered && isAngleDrawMode && anglePreviewRef.current) {
      const preview = anglePreviewRef.current;
      const spec = parseRatioSpec(selectedAngleKey);
      const angleColor = getAngleColor(spec.key);
      const angleLabel = formatAngleLabel(selectedAngleTrend, spec.key);

      const leftRulerWidth = showLeftAxis ? 84 : 0;
      const rightRulerWidth = showRightAxis ? 88 : 0;
      const topRulerClip = showTopAxis ? 30 : 0;
      const bottomRulerClip = height - (showBottomAxis ? 32 : 0);
      const q1ClipLeft = Math.max(Math.round(leftRulerWidth), Math.round(pan.x));
      const q1ClipBottom = Math.min(bottomRulerClip, Math.round(pan.y));
      const q1ClipW = Math.max(0, Math.round(width - rightRulerWidth) - q1ClipLeft);
      const q1ClipH = Math.max(0, q1ClipBottom - topRulerClip);

      // Ghost Ray Preview clipped strictly to Quadrant I and between top/bottom axis rulers
      if (q1ClipW > 0 && q1ClipH > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(q1ClipLeft, topRulerClip, q1ClipW, q1ClipH);
        ctx.clip();

        const maxPreviewCols = Math.max(60000, candles.length + 4000);
        const ghostEnd = computeCustomAngleEndpoint(
          preview.gridCol,
          preview.price,
          spec.priceMult,
          spec.timeMult,
          selectedAngleTrend,
          safePricePerUnit,
          maxPreviewCols
        );
        const previewScaledBase = baseUnit * zoom;
        const previewAnchorWorldY = priceToWorldY(preview.price);
        const previewEndWorldY = priceToWorldY(ghostEnd.endPrice);
        const previewStartX = Math.round(pan.x + preview.gridCol * previewScaledBase) + 0.5;
        const previewStartY = pan.y - previewAnchorWorldY * zoom;
        const ghostEndX = previewStartX + (ghostEnd.endCol - preview.gridCol) * previewScaledBase;
        const ghostEndY = previewStartY - (previewEndWorldY - previewAnchorWorldY) * zoom;

        ctx.strokeStyle = angleColor;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(previewStartX, previewStartY);
        ctx.lineTo(ghostEndX, ghostEndY);
        ctx.stroke();

        // Target Highlight Ring (on latched HIGH/LOW wick) or Precision Reticle (FREE/GRID)
        ctx.setLineDash([]);
        ctx.globalAlpha = 1.0;
        if (preview.latchType === "HIGH" || preview.latchType === "LOW") {
          ctx.strokeStyle = angleColor;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(previewStartX, previewStartY, 7, 0, Math.PI * 2);
          ctx.stroke();

          ctx.setLineDash([3, 2]);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(previewStartX, previewStartY, 12, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = angleColor;
          ctx.beginPath();
          ctx.arc(previewStartX, previewStartY, 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = angleColor;
          ctx.lineWidth = 1.4;
          const arm = 10;
          ctx.beginPath();
          ctx.moveTo(previewStartX - arm, previewStartY);
          ctx.lineTo(previewStartX + arm, previewStartY);
          ctx.moveTo(previewStartX, previewStartY - arm);
          ctx.lineTo(previewStartX, previewStartY + arm);
          ctx.stroke();

          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.arc(previewStartX, previewStartY, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        ctx.restore();
      }

      // Compact Coordinate & Latch Preview Badge (clipped to Q1, respects Measurement Scale & HUD — P1-1, P2-1)
      ctx.save();
      const apLeftRuler = showLeftAxis ? 84 : 0;
      const apRightRuler = showRightAxis ? 88 : 0;
      const apTopRuler = showTopAxis ? 30 : 0;
      const apBottomRuler = showBottomAxis ? 32 : 0;
      const apQ1Left = Math.max(apLeftRuler, Math.round(pan.x));
      const apQ1Right = Math.round(width - apRightRuler);
      const apQ1Top = Math.round(apTopRuler);
      const apQ1Bottom = Math.min(Math.round(height - apBottomRuler), Math.round(pan.y));
      if (apQ1Right > apQ1Left && apQ1Bottom > apQ1Top) {
        ctx.beginPath();
        ctx.rect(apQ1Left, apQ1Top, apQ1Right - apQ1Left, apQ1Bottom - apQ1Top);
        ctx.clip();
      }
      const anglePreviewCoord = formatAnchorCoordinate(
        preview.dateLabel,
        preview.gridCol,
        preview.price,
        candles,
        timePerUnit || "1D",
        "PRICE_TIME"
      );
      const previewText = `${angleLabel} | ${anglePreviewCoord} | ${preview.latchType}`;
      ctx.font = "bold 9.5px 'Courier New', Courier, monospace";
      const txtW = ctx.measureText(previewText).width;
      const bW = txtW + 12;
      const bH = 18;
      let bX = preview.screenX + 14;
      let bY = preview.screenY - 24;
      if (bX + bW > apQ1Right - 6) bX = preview.screenX - bW - 14;
      if (bX < apQ1Left + 4) bX = apQ1Left + 4;
      if (bY < apQ1Top + 44) bY = preview.screenY + 14;
      if (bY + bH > apQ1Bottom - 4) bY = Math.max(apQ1Top + 4, apQ1Bottom - bH - 4);
      if (bX + bW > apQ1Right - 332 && bY < apQ1Top + 136) {
        bY = Math.min(apQ1Bottom - bH - 4, apQ1Top + 140);
      }

      ctx.fillStyle = "rgba(247, 246, 240, 0.96)";
      ctx.strokeStyle = angleColor;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bX, bY, bW, bH, 4);
      else ctx.rect(bX, bY, bW, bH);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = angleColor;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(previewText, bX + 6, bY + bH / 2);
      ctx.restore();
      return;
    }

    // 1b2. Live Magnetic Attachment Preview when picking a 3-Tier Seed (Historic / Intermediate / Intraday)
    if (isHovered && activeTieredSeedPick && tieredSeedPreviewRef.current) {
      const sp = tieredSeedPreviewRef.current;
      const seedColor = getFixedSeedColor(sp.polarity);
      const sx = Math.round(sp.screenX) + 0.5;
      const sy = Math.round(sp.screenY) + 0.5;

      const previewLeftRuler = showLeftAxis ? 84 : 0;
      const previewRightRuler = showRightAxis ? 88 : 0;
      const previewTopRuler = showTopAxis ? 30 : 0;
      const previewBottomRuler = showBottomAxis ? 32 : 0;
      const q1ClipLeft = Math.max(previewLeftRuler, Math.round(pan.x));
      const q1ClipRight = Math.round(width - previewRightRuler);
      const q1ClipTop = Math.round(previewTopRuler);
      const q1ClipBottom = Math.min(Math.round(height - previewBottomRuler), Math.round(pan.y));
      const q1ClipW = Math.max(0, q1ClipRight - q1ClipLeft);
      const q1ClipH = Math.max(0, q1ClipBottom - q1ClipTop);

      ctx.save();
      if (q1ClipW > 0 && q1ClipH > 0) {
        ctx.beginPath();
        ctx.rect(q1ClipLeft, q1ClipTop, q1ClipW, q1ClipH);
        ctx.clip();
      }
      // Hollow target ring + crisp 2.2px pinpoint right on the exact wick tip
      ctx.strokeStyle = seedColor;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([3, 2]);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = seedColor;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fill();

      const spCol = Math.max(0, Math.round(screenToWorld(sp.screenX, sp.screenY).x / baseUnit));
      const spCoord = formatAnchorCoordinate(
        sp.date || undefined,
        spCol,
        sp.price,
        candles,
        timePerUnit || "1D",
        "PRICE_TIME"
      );
      const snapIcon = sp.isCandleSnap ? "🧲" : "✦";
      const badgeText = `${snapIcon} ${sp.polarity} · ${spCoord}`;
      ctx.font = "bold 9.5px 'Courier New', Courier, monospace";
      const txtW = ctx.measureText(badgeText).width;
      const bW = txtW + 12;
      const bH = 18;
      let bX = sx + 14;
      let bY = sp.polarity === "HIGH" ? sy - 24 : sy + 10;
      if (bX + bW > q1ClipRight - 6) bX = sx - bW - 14;
      if (bX < q1ClipLeft + 4) bX = q1ClipLeft + 4;
      if (bY < q1ClipTop + 44) bY = sy + 14;
      if (bY + bH > q1ClipBottom - 4) bY = Math.max(q1ClipTop + 4, q1ClipBottom - bH - 4);
      // Dodge top-right BaseUnitCornerReadout HUD (P1-2)
      if (bX + bW > q1ClipRight - 332 && bY < q1ClipTop + 136) {
        bY = Math.min(q1ClipBottom - bH - 4, q1ClipTop + 140);
      }

      ctx.fillStyle = "rgba(247, 246, 240, 0.96)";
      ctx.strokeStyle = seedColor;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bX, bY, bW, bH, 4);
      else ctx.rect(bX, bY, bW, bH);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = seedColor;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(badgeText, bX + 6, bY + bH / 2);
      ctx.restore();
      return;
    }

    // 1c. Independent Free-Moving Precision Cursor INSIDE Active Master 360° Circle (topmost) or Transparent Sheet Overlay
    // Moves smoothly pixel-by-pixel without snapping to the outside graph grid so marking inside the overlay is effortless.
    const { cursorScreen, cursorGrid } = useCursorStore.getState();
    let handledInsideOverlay = false;

    if (isHovered && !isAngleDrawMode && !isLineDrawActive && master360Circle.enabled) {
      const mBounds = computeMaster360ScreenBounds({
        config: master360Circle,
        lowestSeed,
        highestSeed,
        tieredSeeds,
        candles,
        timePerUnit,
        baseUnit,
        pricePerUnit: safePricePerUnit,
        worldToScreen,
        priceToWorldY,
      });

      if (mBounds) {
        const leftRulerW = showLeftAxis ? 84 : 0;
        const rightRulerW = showRightAxis ? 88 : 0;
        const topRulerH = showTopAxis ? 30 : 0;
        const bottomRulerH = showBottomAxis ? 32 : 0;
        const visLeft = Math.max(leftRulerW, Math.round(pan.x), mBounds.rectLeft);
        const visRight = Math.min(width - rightRulerW, mBounds.rectRight);
        const visTop = Math.max(topRulerH, mBounds.rectTop);
        const visBottom = Math.min(height - bottomRulerH, Math.round(pan.y), mBounds.rectBottom);

        const sx = cursorScreen.x;
        const sy = cursorScreen.y;

        if (sx >= visLeft && sx <= visRight && sy >= visTop && sy <= visBottom) {
          handledInsideOverlay = true;
          prevInOverlayCursorRef.current = true;
          ctx.clearRect(0, 0, width, height);
          prevDirtyRectsRef.current = null;

          const ovW = Math.max(1, mBounds.rectRight - mBounds.rectLeft);
          const ovH = Math.max(1, mBounds.rectBottom - mBounds.rectTop);
          const fracX = Math.max(0, Math.min(0.999999, (sx - mBounds.rectLeft) / ovW));
          const rawFracY = Math.max(0, Math.min(0.999999, (mBounds.rectBottom - sy) / ovH));

          const totalColsAll = 12 * mBounds.timeRepeat;
          const totalRowsAll = 24 * mBounds.priceRepeat;
          const globalCol0 = Math.min(totalColsAll - 1, Math.floor(fracX * totalColsAll));
          const tileX = Math.floor(globalCol0 / 12);
          const localCol1 = (globalCol0 % 12) + 1;
          const colDeg = localCol1 * 30;

          const rawRow0 = Math.min(totalRowsAll - 1, Math.floor(rawFracY * totalRowsAll));
          const tileY = mBounds.direction === "DOWN"
            ? Math.floor((totalRowsAll - 1 - rawRow0) / 24)
            : Math.floor(rawRow0 / 24);
          const localRow1 = (rawRow0 % 24) + 1;
          const cellVal = getMaster360CellValue(globalCol0 + 1, localRow1);

          const freePrice = Math.max(0, mBounds.priceLow + rawFracY * (mBounds.priceHigh - mBounds.priceLow));
          const freeCol = Math.max(0, Math.round(mBounds.colStart + fracX * (mBounds.colEnd - mBounds.colStart)));
          const freeDate = resolveDateForGridCol(candles, freeCol, timePerUnit);

          ctx.save();
          ctx.beginPath();
          ctx.rect(visLeft, visTop, Math.max(0, visRight - visLeft), Math.max(0, visBottom - visTop));
          ctx.clip();

          const snappedSx = Math.round(sx) + 0.5;
          const snappedSy = Math.round(sy) + 0.5;
          ctx.strokeStyle = mBounds.primaryStroke;
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(snappedSx, visTop);
          ctx.lineTo(snappedSx, visBottom);
          ctx.moveTo(visLeft, snappedSy);
          ctx.lineTo(visRight, snappedSy);
          ctx.stroke();

          ctx.setLineDash([]);
          ctx.globalAlpha = 1.0;
          ctx.strokeStyle = mBounds.primaryStroke;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(sx, sy, 6, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = mBounds.primaryStroke;
          ctx.beginPath();
          ctx.arc(sx, sy, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.save();
          const mCoordText = formatAnchorCoordinate(
            freeDate,
            freeCol,
            freePrice,
            candles,
            timePerUnit || "1D",
            "PRICE_TIME"
          );
          const tileTag = mBounds.timeRepeat > 1 || mBounds.priceRepeat > 1 ? ` T(${tileX + 1},${tileY + 1})` : "";
          const mBadge = `[${mBounds.sheetTitle}${tileTag}] ${colDeg}° R${localRow1} #${cellVal} | ${mCoordText}`;
          ctx.font = "bold 9.5px 'Courier New', Courier, monospace";
          const txtW = ctx.measureText(mBadge).width;
          const bW = txtW + 12;
          const bH = 18;
          let bX = sx + 12;
          let bY = sy - 24;
          if (bX + bW > width - rightRulerW - 6) bX = Math.max(leftRulerW + 6, sx - bW - 12);
          if (bY < topRulerH + 6) bY = sy + 12;
          bY = Math.min(bY, height - bottomRulerH - bH - 4);
          const cornerHudBottom =
            topRulerH + 96 + (transparentOverlay.enabled ? 40 : 0) + (width < 1180 ? 40 : 0);
          const cornerHudLeft = width - rightRulerW - 332;
          if (bY < cornerHudBottom && bX + bW > cornerHudLeft) {
            const shiftedLeft = sx - bW - 12;
            if (shiftedLeft >= leftRulerW + 6 && shiftedLeft + bW <= cornerHudLeft) {
              bX = shiftedLeft;
            } else {
              bY = Math.min(height - bottomRulerH - bH - 4, Math.max(bY, cornerHudBottom + 4));
            }
          }

          ctx.fillStyle = "rgba(250, 249, 245, 0.96)";
          ctx.strokeStyle = mBounds.primaryStroke;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bX, bY, bW, bH, 4);
          else ctx.rect(bX, bY, bW, bH);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = mBounds.primaryStroke;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(mBadge, bX + 6, bY + bH / 2 + 0.5);
          ctx.restore();
        }
      }
    }

    if (!handledInsideOverlay && isHovered && !isAngleDrawMode && !isLineDrawActive && transparentOverlay.enabled) {
      const ovBounds = computeOverlayScreenBounds({
        config: transparentOverlay,
        lowestSeed,
        highestSeed,
        tieredSeeds,
        candles,
        timePerUnit,
        baseUnit,
        pricePerUnit: safePricePerUnit,
        worldToScreen,
        priceToWorldY,
      });

      if (ovBounds) {
        const leftRulerW = showLeftAxis ? 84 : 0;
        const rightRulerW = showRightAxis ? 88 : 0;
        const topRulerH = showTopAxis ? 30 : 0;
        const bottomRulerH = showBottomAxis ? 32 : 0;
        const visLeft = Math.max(leftRulerW, Math.round(pan.x), ovBounds.rectLeft);
        const visRight = Math.min(width - rightRulerW, ovBounds.rectRight);
        const visTop = Math.max(topRulerH, ovBounds.rectTop);
        const visBottom = Math.min(height - bottomRulerH, Math.round(pan.y), ovBounds.rectBottom);

        const sx = cursorScreen.x;
        const sy = cursorScreen.y;

        if (sx >= visLeft && sx <= visRight && sy >= visTop && sy <= visBottom) {
          handledInsideOverlay = true;
          prevInOverlayCursorRef.current = true;
          ctx.clearRect(0, 0, width, height);
          prevDirtyRectsRef.current = null;

          // Compute exact continuous free-moving local overlay (x, y), price, and calendar date
          const ovW = Math.max(1, ovBounds.rectRight - ovBounds.rectLeft);
          const ovH = Math.max(1, ovBounds.rectBottom - ovBounds.rectTop);
          const fracX = Math.max(0, Math.min(1, (sx - ovBounds.rectLeft) / ovW));
          const rawFracY = Math.max(0, Math.min(1, (ovBounds.rectBottom - sy) / ovH));
          const localX = (fracX * ovBounds.xUnitsTotal).toFixed(2);
          const localY = (
            (transparentOverlay.direction === "DOWN" ? 1 - rawFracY : rawFracY) * ovBounds.yUnitsTotal
          ).toFixed(2);
          const freePrice = Math.max(0, ovBounds.priceLow + rawFracY * (ovBounds.priceHigh - ovBounds.priceLow));
          const freeCol = Math.max(0, Math.round(ovBounds.colStart + fracX * ovBounds.xUnitsTotal));
          const freeDate = resolveDateForGridCol(candles, freeCol, timePerUnit);

          ctx.save();
          // Clip strictly inside the visible overlay box
          ctx.beginPath();
          ctx.rect(visLeft, visTop, Math.max(0, visRight - visLeft), Math.max(0, visBottom - visTop));
          ctx.clip();

          // Smooth free-moving horizontal & vertical precision hairlines inside overlay only (HiDPI snapped — P2-9)
          const snappedSx = Math.round(sx) + 0.5;
          const snappedSy = Math.round(sy) + 0.5;
          ctx.strokeStyle = ovBounds.primaryStroke;
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 1.1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(snappedSx, visTop);
          ctx.lineTo(snappedSx, visBottom);
          ctx.moveTo(visLeft, snappedSy);
          ctx.lineTo(visRight, snappedSy);
          ctx.stroke();

          // Precision free-moving marker reticle (ring + pinpoint dot)
          ctx.setLineDash([]);
          ctx.globalAlpha = 1.0;
          ctx.strokeStyle = ovBounds.primaryStroke;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(sx, sy, 6, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = ovBounds.primaryStroke;
          ctx.beginPath();
          ctx.arc(sx, sy, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Local Overlay Cursor Coordinate Readout Pill (respects active Measurement Scale mode)
          ctx.save();
          const ovCoordText = formatAnchorCoordinate(
            freeDate,
            freeCol,
            freePrice,
            candles,
            timePerUnit || "1D",
            "PRICE_TIME"
          );
          const ovBadge = `[${ovBounds.sheetTitle}] x:${localX} y:${localY} | ${ovCoordText}`;
          ctx.font = "bold 9.5px 'Courier New', Courier, monospace";
          const txtW = ctx.measureText(ovBadge).width;
          const bW = txtW + 12;
          const bH = 18;
          let bX = sx + 12;
          let bY = sy - 24;
          if (bX + bW > width - rightRulerW - 6) bX = Math.max(leftRulerW + 6, sx - bW - 12);
          if (bY < topRulerH + 6) bY = sy + 12;
          bY = Math.min(bY, height - bottomRulerH - bH - 4);
          // Avoid top-right BaseUnitCornerReadout HUD zone (P2-6)
          const cornerHudBottom =
            topRulerH + 96 + (master360Circle.enabled ? 40 : 0) + (width < 1180 ? 40 : 0);
          const cornerHudLeft = width - rightRulerW - 332;
          if (bY < cornerHudBottom && bX + bW > cornerHudLeft) {
            const shiftedLeft = sx - bW - 12;
            if (shiftedLeft >= leftRulerW + 6 && shiftedLeft + bW <= cornerHudLeft) {
              bX = shiftedLeft;
            } else {
              bY = Math.min(height - bottomRulerH - bH - 4, Math.max(bY, cornerHudBottom + 4));
            }
          }

          ctx.fillStyle = "rgba(250, 249, 245, 0.96)";
          ctx.strokeStyle = ovBounds.primaryStroke;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(bX, bY, bW, bH, 4);
          else ctx.rect(bX, bY, bW, bH);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = ovBounds.primaryStroke;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillText(ovBadge, bX + 6, bY + bH / 2 + 0.5);
          ctx.restore();
        }
      }
    }

    if (handledInsideOverlay) {
      return;
    }

    // If cursor just exited the overlay box, wipe Layer 4 once (skip when isLineDrawActive already cleared and painted preview)
    if (prevInOverlayCursorRef.current) {
      prevInOverlayCursorRef.current = false;
      if (!isLineDrawActive) {
        ctx.clearRect(0, 0, width, height);
        prevDirtyRectsRef.current = null;
      }
    }

    // If cursor is outside the chart, exit cleanly
    if (!isHovered) {
      return;
    }

    const leftRulerWidth = showLeftAxis ? 84 : 0;
    const rightRulerWidth = showRightAxis ? 88 : 0;
    const topRulerHeight = showTopAxis ? 30 : 0;
    const bottomRulerHeight = showBottomAxis ? 32 : 0;

    const mainLeft = Math.round(leftRulerWidth);
    const mainRight = Math.round(width - rightRulerWidth);
    const mainTop = Math.round(topRulerHeight);
    const mainBottom = Math.round(height - bottomRulerHeight);
    const hasOverlayHud = transparentOverlay.enabled || master360Circle.enabled;

    // 1d. Hovered 3-Tier Manual Seed Anchor Coordinate Callout (works even when Precision Crosshair is OFF)
    let hoveredSeedAnchor: {
      seed: (typeof tieredSeeds)[number];
      pt: { x: number; y: number };
      col: number;
    } | null = null;
    if (tieredSeeds.length > 0 && !isAngleDrawMode && !isLineDrawActive && !isSeedPickActive) {
      const activeTf = timePerUnit || "1D";
      const seedQ1Left = Math.max(mainLeft, Math.round(pan.x));
      const seedQ1Bottom = Math.min(mainBottom, Math.round(pan.y));
      let nearestDist = 14;
      for (const sd of tieredSeeds) {
        if (!isSeedVisibleOnTimeframe(sd, activeTf)) continue;
        const sdCol = resolveSeedDisplayColInRange(sd, candles, activeTf);
        if (sdCol === null) continue;
        const pt = worldToScreen(sdCol * baseUnit, priceToWorldY(Math.max(0, sd.price)));
        // Ignore seeds clipped behind rulers or outside visible Quadrant I (P1-3)
        if (pt.x < seedQ1Left || pt.x > mainRight || pt.y < mainTop || pt.y > seedQ1Bottom) continue;
        const d = Math.hypot(cursorScreen.x - pt.x, cursorScreen.y - pt.y);
        if (d <= nearestDist) {
          nearestDist = d;
          hoveredSeedAnchor = { seed: sd, pt, col: sdCol };
        }
      }
      if (hoveredSeedAnchor) {
        const sdCoord = formatAnchorCoordinate(
          hoveredSeedAnchor.seed.date,
          hoveredSeedAnchor.col,
          hoveredSeedAnchor.seed.price,
          candles,
          activeTf,
          "PRICE_TIME"
        );
        const sdColor = getFixedSeedColor(hoveredSeedAnchor.seed.polarity);
        const sdTitle = hoveredSeedAnchor.seed.name ? `${hoveredSeedAnchor.seed.name} · ` : "";
        const pillRect = drawClampedCalloutPill({
          ctx,
          text: `${hoveredSeedAnchor.seed.symbol} ${sdTitle}${sdCoord}`,
          anchorX: hoveredSeedAnchor.pt.x,
          anchorY: hoveredSeedAnchor.pt.y,
          color: sdColor,
          bounds: {
            left: seedQ1Left,
            right: mainRight,
            top: mainTop,
            bottom: seedQ1Bottom,
          },
          offsetY: hoveredSeedAnchor.seed.polarity === "HIGH" ? -20 : 20,
          hasOverlayHud,
          overlayHudCount: (transparentOverlay.enabled ? 1 : 0) + (master360Circle.enabled ? 1 : 0),
        });
        if (pillRect) {
          newDirtyRects.push({
            x: pillRect.x - 3,
            y: pillRect.y - 3,
            w: pillRect.w + 6,
            h: pillRect.h + 6,
          });
        }
      }
    }

    // Magnet Anchor Picker live hover preview for Resistance & Support Line
    if (isHarmonicResistancePickArmed && hrHoverCandidateRef.current) {
      const cand = hrHoverCandidateRef.current;
      const pt = worldToScreen(cand.gridCol * baseUnit, priceToWorldY(cand.price));
      const pColor = cand.kind === "HIGH" ? "#B91C1C" : "#15803D";
      ctx.save();
      ctx.strokeStyle = pColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      newDirtyRects.push({ x: pt.x - 10, y: pt.y - 10, w: 20, h: 20 });

      const srcTag = cand.isTrendVertex && cand.trendSourceLabel ? ` [${cand.trendSourceLabel}]` : "";
      const previewText = `${cand.kind === "HIGH" ? "H" : "L"}: ${formatInrPrice(cand.price)}${srcTag}`;
      const pillRect = drawClampedCalloutPill({
        ctx,
        text: previewText,
        anchorX: pt.x,
        anchorY: pt.y,
        color: pColor,
        bounds: {
          left: Math.max(showLeftAxis ? 84 : 0, pan.x),
          right: width - (showRightAxis ? 88 : 0),
          top: showTopAxis ? 30 : 0,
          bottom: Math.min(height - (showBottomAxis ? 32 : 0), pan.y),
        },
        offsetY: cand.kind === "HIGH" ? -20 : 20,
        hasOverlayHud: Boolean(transparentOverlay.enabled || master360Circle.enabled),
        overlayHudCount: (transparentOverlay.enabled ? 1 : 0) + (master360Circle.enabled ? 1 : 0),
      });
      if (pillRect) {
        newDirtyRects.push({
          x: pillRect.x - 3,
          y: pillRect.y - 3,
          w: pillRect.w + 6,
          h: pillRect.h + 6,
        });
      }
      ctx.restore();
    }

    if (!showCrosshair) {
      prevDirtyRectsRef.current = newDirtyRects.length > 0 ? newDirtyRects : null;
      return;
    }

    const snapScreen = worldToScreen(cursorGrid.col * baseUnit, cursorGrid.row * baseUnit);
    const cx = Math.round(snapScreen.x);
    const cy = Math.round(snapScreen.y);

    // Boundary check
    if (cx < -50 || cx > width + 50 || cy < -50 || cy > height + 50) {
      prevDirtyRectsRef.current = newDirtyRects.length > 0 ? newDirtyRects : null;
      return;
    }

    const snappedPrice = Math.max(0, (basePrice || 0) + cursorGrid.row * safePricePerUnit);

    ctx.save();

    // 2. Render Snapped Dashed Lines & Reticle Strictly inside Quadrant I Plot Rect (never over ruler tracks — P2-2)
    const chClipLeft = Math.max(mainLeft, Math.round(pan.x));
    const chClipTop = mainTop;
    const chClipRight = mainRight;
    const chClipBottom = Math.min(mainBottom, Math.round(pan.y));
    const chClipW = Math.max(0, chClipRight - chClipLeft);
    const chClipH = Math.max(0, chClipBottom - chClipTop);

    if (chClipW > 0 && chClipH > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(chClipLeft, chClipTop, chClipW, chClipH);
      ctx.clip();

      ctx.lineWidth = 1.0;
      ctx.strokeStyle = "rgba(55, 71, 79, 0.85)";
      ctx.setLineDash([4, 4]);

      ctx.beginPath();
      ctx.moveTo(cx + 0.5, chClipTop);
      ctx.lineTo(cx + 0.5, chClipBottom);
      ctx.stroke();
      newDirtyRects.push({ x: cx - 2, y: chClipTop, w: 5, h: chClipH + 2 });

      ctx.beginPath();
      ctx.moveTo(chClipLeft, cy + 0.5);
      ctx.lineTo(chClipRight, cy + 0.5);
      ctx.stroke();
      newDirtyRects.push({ x: chClipLeft, y: cy - 2, w: chClipW + 2, h: 5 });

      // 3. Precision Drafting Reticle Target (Circle + 4 Brackets)
      ctx.setLineDash([]);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "#1E2A24";
      ctx.fillStyle = "rgba(46, 125, 50, 0.90)";
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const gap = 5;
      const arm = 10;
      ctx.beginPath();
      ctx.moveTo(cx - arm, cy); ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + arm);
      ctx.stroke();
      newDirtyRects.push({ x: cx - 16, y: cy - 16, w: 32, h: 32 });
      ctx.restore();
    }

    // 4. Snapped Coordinate HUD Floating Badge (respects Measurement Scale mode; suppressed during active line preview or seed hover to prevent pill collisions)
    const inchX = (cursorGrid.col / subdivisions).toFixed(2);
    const inchY = (cursorGrid.row / subdivisions).toFixed(2);
    const cursorDateStr = resolveDateForGridCol(candles, cursorGrid.col, timePerUnit, activeSymbol);
    const hasCalendarDate = Boolean(cursorDateStr && !cursorDateStr.startsWith("T+"));
    const activeDateMarker =
      markerByCol.get(cursorGrid.col) ||
      (hasCalendarDate ? markerByDate.get(cursorDateStr.slice(0, 10)) || null : null);
    // Sorted early-exit scan over monthlyImportantBands (zero full-array filter allocation per mousemove — P1-10)
    const activeBandTags: string[] = [];
    for (let bi = 0; bi < monthlyImportantBands.length; bi++) {
      const b = monthlyImportantBands[bi];
      if (b.startCol > cursorGrid.col) break;
      if (cursorGrid.col <= b.endCol) {
        activeBandTags.push(`Zone: ${b.label}`);
      }
    }
    const markerTags = activeDateMarker
      ? activeDateMarker.entries.map((e) => `${e.categoryName}: ${e.tag}`)
      : [];
    const activeTbdList =
      tbdMarkerByCol.get(cursorGrid.col) ||
      (hasCalendarDate ? tbdMarkerByDate.get(cursorDateStr.slice(0, 10)) || [] : []);
    const formatTbdDeg = (d: number) => (Number.isInteger(d) ? `${d}°` : `${Number(d.toFixed(2))}°`);
    const tbdTags = activeTbdList.slice(0, 2).map((tm) => {
      const pfx = tm.circleMode === "ELLIPTICAL_SOLAR" ? "☉TBD" : "1d°TBD";
      return `${pfx} ${formatTbdDeg(tm.deltaDeg)} (λ${tm.lambda0.toFixed(1)}°→${tm.lambdaTarget.toFixed(1)}° · ${tm.exactIstTimestamp} · Δ${tm.elapsedDays.toFixed(1)}d)`;
    });
    if (activeTbdList.length > 2) {
      tbdTags.push(`+${activeTbdList.length - 2} TBD`);
    }
    const allCycleTags = [...markerTags, ...activeBandTags, ...tbdTags];
    const trueMarkerConf = activeDateMarker
      ? (activeDateMarker.confluenceCount ?? activeDateMarker.entries.length)
      : 0;
    // Count overlapping Monthly Zones as at most +1 confluence source only when paired with a date marker (P1-10)
    const effectiveConf = trueMarkerConf + (trueMarkerConf >= 1 && activeBandTags.length > 0 ? 1 : 0);
    const confluencePrefix = effectiveConf >= 2 ? "⚡CONFLUENCE " : "";
    const cycleSuffix =
      allCycleTags.length > 0 ? ` | ${confluencePrefix}${allCycleTags.join(" · ")}` : "";

    const suppressCrosshairHud = Boolean((isLineDrawActive && linePreviewRef.current) || hoveredSeedAnchor);
    const cursorTimePrefix = hasCalendarDate
      ? `T+${cursorGrid.col} (${cursorDateStr})`
      : `T+${cursorGrid.col}`;
    if (!suppressCrosshairHud) {
      const rawBadgeText =
        measurementScaleMode === "PRICE"
          ? `${formatInrPrice(snappedPrice)} | (${inchY}")`
          : measurementScaleMode === "TIME"
          ? `${cursorTimePrefix} | (${inchX}")${cycleSuffix}`
          : `${cursorTimePrefix} | (${inchX}", ${inchY}") ${formatInrPrice(snappedPrice)}${cycleSuffix}`;

      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      const maxBadgeW = Math.max(160, mainRight - mainLeft - 16);
      const maxTextW = maxBadgeW - 12;
      let badgeText = rawBadgeText;
      let txtW = ctx.measureText(badgeText).width;
      if (txtW > maxTextW) {
        // O(log N) binary-search truncation instead of O(N) char-by-char measureText loop (P1-7)
        let lo = 16;
        let hi = badgeText.length;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (ctx.measureText(`${badgeText.slice(0, mid)}…`).width <= maxTextW) lo = mid;
          else hi = mid - 1;
        }
        badgeText = `${badgeText.slice(0, lo)}…`;
        txtW = ctx.measureText(badgeText).width;
      }
      const bW = Math.min(txtW + 12, maxBadgeW);
      const bH = 16;
      let bX = cx + 8;
      let bY = cy - 20;

      if (bX + bW > width - rightRulerWidth - 4) bX = cx - bW - 8;
      bX = Math.max(leftRulerWidth + 4, Math.min(width - rightRulerWidth - bW - 4, bX));
      if (bY < topRulerHeight + 14) bY = cy + 18;
      // Keep crosshair HUD clear of top-right BaseUnitCornerReadout (P2-5, P2-9)
      const activeOverlayCardCount = (transparentOverlay.enabled ? 1 : 0) + (master360Circle.enabled ? 1 : 0);
      const cornerHudBottom =
        topRulerHeight +
        (activeOverlayCardCount >= 2 ? 136 : activeOverlayCardCount === 1 ? 96 : 56) +
        (width < 1180 ? 40 : 0);
      if (bY - 11 < cornerHudBottom && bX + bW > mainRight - 332) {
        const shiftedLeft = cx - bW - 8;
        if (shiftedLeft >= leftRulerWidth + 4 && shiftedLeft + bW <= mainRight - 332) {
          bX = shiftedLeft;
        } else {
          bY = cornerHudBottom + 14;
        }
      }

      const hudAccentColor = activeDateMarker?.color || activeTbdList[0]?.color || null;
      ctx.fillStyle = hudAccentColor ? "rgba(250, 249, 245, 0.97)" : "rgba(247, 246, 240, 0.94)";
      ctx.strokeStyle = hudAccentColor || "rgba(74, 120, 102, 0.55)";
      ctx.lineWidth = hudAccentColor ? 1.5 : 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bX, bY - 11, bW, bH, 3);
      else ctx.rect(bX, bY - 11, bW, bH);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = hudAccentColor || "#2C2C2C";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(badgeText, bX + 6, bY - 3);
      newDirtyRects.push({ x: bX - 3, y: bY - 14, w: bW + 6, h: bH + 6 });
    }

    // 5. Live Snapped Indicators on Axis Tracks (clamped inside [mainTop, mainBottom] so corner junctions are never overlapped — P1-4, P2-2)
    ctx.textBaseline = "middle";
    const clampedTagTop = Math.max(mainTop, Math.min(mainBottom - 18, cy - 9));
    // Left Price Indicator (strictly positive Y >= 0, no -y axis)
    if (showLeftAxis && cy >= mainTop && cy <= mainBottom && cy <= Math.round(pan.y)) {
      const pStr = formatInrPrice(snappedPrice);
      ctx.fillStyle = "#1B5E20";
      ctx.fillRect(0, clampedTagTop, leftRulerWidth, 18);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.textAlign = "center";
      ctx.fillText(pStr, leftRulerWidth / 2, clampedTagTop + 9, leftRulerWidth - 6);
      newDirtyRects.push({ x: 0, y: clampedTagTop - 2, w: leftRulerWidth + 1, h: 22 });
    }

    // Right Price Indicator (strictly positive Y >= 0, no -y axis)
    if (showRightAxis && cy >= mainTop && cy <= mainBottom && cy <= Math.round(pan.y)) {
      const pStr = formatInrPrice(snappedPrice);
      ctx.fillStyle = "#1B5E20";
      ctx.fillRect(mainRight, clampedTagTop, rightRulerWidth, 18);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 9px 'Courier New', Courier, monospace";
      ctx.textAlign = "center";
      ctx.fillText(pStr, mainRight + rightRulerWidth / 2, clampedTagTop + 9, rightRulerWidth - 6);
      newDirtyRects.push({ x: mainRight - 1, y: clampedTagTop - 2, w: rightRulerWidth + 2, h: 22 });
    }

    // Top Time Indicator (Always shows T+no, exact Calendar Date when loaded, and active cycle tag + ⚡N× confluence if present — P2-6)
    const baseAxisTimeTag = hasCalendarDate
      ? `T+${cursorGrid.col} · ${cursorDateStr}`
      : `T+${cursorGrid.col}`;
    const axisConfTag =
      activeDateMarker && effectiveConf >= 2
        ? `⚡${effectiveConf}× ${activeDateMarker.pillTag || activeDateMarker.tag}`
        : activeDateMarker
        ? activeDateMarker.tag
        : activeBandTags.length > 0
        ? activeBandTags[0]
        : "";
    const axisTimeTag = axisConfTag
      ? `${baseAxisTimeTag} · ${axisConfTag}`
      : baseAxisTimeTag;
    const axisTimeBg = activeDateMarker ? activeDateMarker.color : "#1B5E20";

    if (showTopAxis && cx >= mainLeft && cx <= mainRight) {
      ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
      const tagW = Math.min(
        Math.max(96, mainRight - mainLeft),
        Math.max(96, Math.ceil(ctx.measureText(axisTimeTag).width) + 12)
      );
      const tagX = Math.max(mainLeft, Math.min(mainRight - tagW, Math.round(cx - tagW / 2)));
      ctx.fillStyle = axisTimeBg;
      ctx.fillRect(tagX, 0, tagW, topRulerHeight);
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.fillText(axisTimeTag, tagX + tagW / 2, topRulerHeight / 2, tagW - 6);
      newDirtyRects.push({ x: tagX - 2, y: 0, w: tagW + 4, h: topRulerHeight + 1 });
    }

    // Bottom Time Indicator (Always shows T+no, exact Calendar Date, and active cycle tag if present)
    if (showBottomAxis && cx >= mainLeft && cx <= mainRight) {
      ctx.font = "bold 8.5px 'Courier New', Courier, monospace";
      const tagW = Math.min(
        Math.max(96, mainRight - mainLeft),
        Math.max(96, Math.ceil(ctx.measureText(axisTimeTag).width) + 12)
      );
      const tagX = Math.max(mainLeft, Math.min(mainRight - tagW, Math.round(cx - tagW / 2)));
      ctx.fillStyle = axisTimeBg;
      ctx.fillRect(tagX, mainBottom, tagW, bottomRulerHeight);
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.fillText(axisTimeTag, tagX + tagW / 2, mainBottom + 19, tagW - 6);
      newDirtyRects.push({ x: tagX - 2, y: mainBottom - 1, w: tagW + 4, h: bottomRulerHeight + 2 });
    }

    ctx.restore();

    // Cache current bounding boxes for microscopic erasure on next tick
    prevDirtyRectsRef.current = newDirtyRects;
  }, [
    isHovered,
    showCrosshair,
    pan,
    zoom,
    baseUnit,
    subdivisions,
    basePrice,
    pricePerUnit,
    showTopAxis,
    showBottomAxis,
    showLeftAxis,
    showRightAxis,
    isAngleDrawMode,
    activeLineTool,
    measurementScaleMode,
    activeTieredSeedPick,
    tieredSeeds,
    selectedAngleKey,
    selectedAngleTrend,
    candles,
    timePerUnit,
    markerByCol,
    markerByDate,
    monthlyImportantBands,
    tbdMarkerByCol,
    tbdMarkerByDate,
    transparentOverlay,
    master360Circle,
    lowestSeed,
    highestSeed,
    priceToWorldY,
    worldToScreen,
    activeSymbol,
    isHarmonicResistancePickArmed,
    updateCursor,
  ]);

  // Request Animation Frame Schedulers for decoupled layers
  useEffect(() => {
    if (animFrameGridRef.current) cancelAnimationFrame(animFrameGridRef.current);
    animFrameGridRef.current = requestAnimationFrame(renderGrid);
    return () => {
      if (animFrameGridRef.current) cancelAnimationFrame(animFrameGridRef.current);
    };
  }, [renderGrid]);

  useEffect(() => {
    if (animFrameChartRef.current) cancelAnimationFrame(animFrameChartRef.current);
    animFrameChartRef.current = requestAnimationFrame(renderChart);
    return () => {
      if (animFrameChartRef.current) cancelAnimationFrame(animFrameChartRef.current);
    };
  }, [renderChart]);

  // Listen to modular overlay registration/update events from GridBridge
  useEffect(() => {
    return GridBridge.onOverlayChange(() => {
      if (animFrameChartRef.current) cancelAnimationFrame(animFrameChartRef.current);
      animFrameChartRef.current = requestAnimationFrame(renderChart);
    });
  }, [renderChart]);

  useEffect(() => {
    if (animFrameRulerRef.current) cancelAnimationFrame(animFrameRulerRef.current);
    animFrameRulerRef.current = requestAnimationFrame(renderRulers);
    return () => {
      if (animFrameRulerRef.current) cancelAnimationFrame(animFrameRulerRef.current);
    };
  }, [renderRulers]);

  useEffect(() => {
    if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
    animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
    return () => {
      if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
    };
  }, [renderCrosshair]);

  // Stable ref delegation for render callbacks and dimension constants to decouple ResizeObserver
  const renderFnsRef = useRef({
    renderGrid,
    renderChart,
    renderRulers,
    renderCrosshair,
    baseUnit,
    majorUnit,
  });
  renderFnsRef.current = {
    renderGrid,
    renderChart,
    renderRulers,
    renderCrosshair,
    baseUnit,
    majorUnit,
  };

  // Resize & DPI Watchdog (ResizeObserver & DPI Media Query Listener)
  // Enforces hardware-level Device Pixel Ratio (DPR) calibration across all 4 canvas layers
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleDpiOrResize = () => {
      const currentDpr = window.devicePixelRatio || 1;
      const rect = container.getBoundingClientRect();
      containerRectRef.current = rect;
      const logicalWidth = Math.round(rect.width) || window.innerWidth;
      const logicalHeight = Math.round(rect.height) || window.innerHeight;

      // Update Zustand screen dimensions for anchor calibrations
      useGridState.setState({ screenWidth: logicalWidth, screenHeight: logicalHeight });

      // 1. Update React state for inline styles and JSX attributes
      setViewportSize((prev) => {
        if (
          prev.width === logicalWidth &&
          prev.height === logicalHeight &&
          prev.dpr === currentDpr
        ) {
          return prev;
        }
        return { width: logicalWidth, height: logicalHeight, dpr: currentDpr };
      });

      // 2. Synchronize physical backing stores & CSS dimensions on all 4 canvas layers immediately
      const gCanvas = gridCanvasRef.current;
      const cCanvas = chartCanvasRef.current;
      const rCanvas = rulerCanvasRef.current;
      const uCanvas = crosshairCanvasRef.current;

      const physicalW = Math.round(logicalWidth * currentDpr);
      const physicalH = Math.round(logicalHeight * currentDpr);

      const canvases = [gCanvas, cCanvas, rCanvas, uCanvas];
      canvases.forEach((c) => {
        if (c) {
          if (c.width !== physicalW || c.height !== physicalH) {
            c.width = physicalW;
            c.height = physicalH;
          }
          c.style.width = `${logicalWidth}px`;
          c.style.height = `${logicalHeight}px`;
        }
      });

      // 3. Force OffscreenCanvas grid tile & pattern regeneration for the new DPR/zoom (Alpha P1-2)
      cachedZoomRef.current = -1;
      cachedDprRef.current = -1;
      gridPatternRef.current = null;

      // 4. Ratio Sentinel & Backing Store Integrity Audit
      if (gCanvas) {
        const backingAudit = auditCanvasBackingStore(gCanvas, currentDpr);
        const ratioAudit = verifyKeEAspectRatio(
          renderFnsRef.current.baseUnit,
          renderFnsRef.current.majorUnit
        );
        if (backingAudit.isDistorted || !ratioAudit.isValid) {
          console.warn("[RatioSentinel] Physical ratio deviation detected, maintaining K&E 8x8 lock.");
        }
      }

      prevDirtyRectsRef.current = null;

      renderFnsRef.current.renderGrid();
      renderFnsRef.current.renderChart();
      renderFnsRef.current.renderRulers();
      renderFnsRef.current.renderCrosshair();
    };

    // 1. ResizeObserver on the main canvas container
    const resizeObserver = new ResizeObserver(() => {
      handleDpiOrResize();
    });
    resizeObserver.observe(container);

    // 2. DPI Watchdog media query for monitor scale switches
    let dpiMediaQueryList: MediaQueryList | null = null;
    const handleDpiChange = () => {
      handleDpiOrResize();
      setupDpiListener();
    };

    const setupDpiListener = () => {
      if (typeof window === "undefined" || !window.matchMedia) return;
      if (dpiMediaQueryList) {
        if (dpiMediaQueryList.removeEventListener) {
          dpiMediaQueryList.removeEventListener("change", handleDpiChange);
        } else if ((dpiMediaQueryList as any).removeListener) {
          (dpiMediaQueryList as any).removeListener(handleDpiChange);
        }
      }
      dpiMediaQueryList = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      if (dpiMediaQueryList.addEventListener) {
        dpiMediaQueryList.addEventListener("change", handleDpiChange);
      } else if ((dpiMediaQueryList as any).addListener) {
        (dpiMediaQueryList as any).addListener(handleDpiChange);
      }
    };

    setupDpiListener();

    // 3. Window resize fallback
    window.addEventListener("resize", handleDpiOrResize);

    // Initial calibration
    handleDpiOrResize();

    return () => {
      // 1. Disconnect ResizeObserver
      resizeObserver.disconnect();

      // 2. Destroy DPI Watchdog matchMedia listener
      if (dpiMediaQueryList) {
        if (dpiMediaQueryList.removeEventListener) {
          dpiMediaQueryList.removeEventListener("change", handleDpiChange);
        } else if ((dpiMediaQueryList as any).removeListener) {
          (dpiMediaQueryList as any).removeListener(handleDpiChange);
        }
        dpiMediaQueryList = null;
      }

      // 3. Remove window resize fallback listener
      window.removeEventListener("resize", handleDpiOrResize);
    };
  }, [containerRef]);

  // Clear transient canvas overlays & refs whenever Undo/Redo executes (keyboard OR toolbar button — P1-4)
  useEffect(() => {
    if (historyRevision === 0) return;
    if (draggingLineRef.current) {
      draggingLineRef.current = null;
      setIsDraggingLine(false);
    }
    pendingLineStartRef.current = null;
    linePreviewRef.current = null;
    setHasPendingLineStart(false);
    anglePreviewRef.current = null;
    tieredSeedPreviewRef.current = null;
    setAngleContextMenu(null);
    setAngleHoverTooltip(null);
    setLineHoverCursor(null);
    if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
    animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
  }, [historyRevision, renderCrosshair]);

  /**
   * KEYBOARD ARROW KEY NAVIGATION
   */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA" ||
        document.activeElement?.tagName === "SELECT" ||
        (document.activeElement as HTMLElement | null)?.isContentEditable ||
        Boolean(targetEl?.closest?.("input, textarea, select, [contenteditable='true']"))
      ) {
        return;
      }

      const isBlockingModalOpen = () =>
        Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));

      const revertActiveLineDrag = (): boolean => {
        if (!draggingLineRef.current) return false;
        const drag = draggingLineRef.current;
        draggingLineRef.current = null;
        setIsDraggingLine(false);
        updateLineDrawingLive(drag.lineId, {
          startCol: drag.beforeLine.startCol,
          startPrice: drag.beforeLine.startPrice,
          startDate: drag.beforeLine.startDate,
          endCol: drag.beforeLine.endCol,
          endPrice: drag.beforeLine.endPrice,
          endDate: drag.beforeLine.endDate,
        });
        return true;
      };

      const stepDistance = e.shiftKey ? majorUnit : majorUnit / 2;
      const lowerKey = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && !e.altKey && lowerKey === "z" && !e.shiftKey) {
        if (e.repeat || e.defaultPrevented || isBlockingModalOpen()) return;
        // Revert any active live drag cleanly before touching Undo history (P0-1)
        const cancelledDrag = revertActiveLineDrag();
        if (cancelledDrag) {
          e.preventDefault();
          return;
        }
        if (useGridState.getState().undoStack.length === 0) return;
        e.preventDefault();
        MenuBarController.closeAll();
        const undone = undoLastChange();
        if (undone) {
          MenuBarController.showToast(`↩ Undid: ${undone}`);
        }
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        ((lowerKey === "y" && !e.shiftKey) || (lowerKey === "z" && e.shiftKey))
      ) {
        if (e.repeat || e.defaultPrevented || isBlockingModalOpen()) return;
        const cancelledDrag = revertActiveLineDrag();
        if (cancelledDrag) {
          e.preventDefault();
          return;
        }
        if (useGridState.getState().redoStack.length === 0) return;
        e.preventDefault();
        MenuBarController.closeAll();
        const redone = redoLastChange();
        if (redone) {
          MenuBarController.showToast(`↪ Redid: ${redone}`);
        }
        return;
      }

      switch (e.key) {
        case "Control": {
          const live = useGridState.getState();
          if (live.isAngleDrawMode && lastMousePosRef.current) {
            anglePreviewRef.current = resolveAngleAnchorPreview({
              screenX: lastMousePosRef.current.x,
              screenY: lastMousePosRef.current.y,
              ctrlKey: true,
              snapMode: live.angleSnapMode,
              candles: live.candles,
              baseUnit: live.baseUnit,
              scaledBase: live.baseUnit * live.zoom,
              pricePerUnit: live.pricePerUnit,
              screenToWorld: live.screenToWorld,
              worldToScreen: live.worldToScreen,
              priceToWorldY: live.priceToWorldY,
              worldToPrice: live.worldToPrice,
            });
            if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
            animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
          }
          break;
        }
        case "Delete":
        case "Backspace":
          if (isBlockingModalOpen()) return;
          // Revert any active live drag before Delete so Undo restores committed pre-drag coordinates (P0-1)
          revertActiveLineDrag();
          if (selectedLineId) {
            e.preventDefault();
            deleteLineDrawing(selectedLineId);
          } else if (selectedAngleId) {
            e.preventDefault();
            deleteCustomAngle(selectedAngleId);
            setAngleContextMenu(null);
          }
          break;
        case "Escape": {
          // Guard against double-handling when a blocking modal or MenuBarController already handled Escape
          if (e.defaultPrevented || isBlockingModalOpen()) return;
          // Priority 0: Cancel & revert an active in-progress line drag cleanly without corrupting Undo
          if (useGridState.getState().isHarmonicResistancePickArmed) {
            e.preventDefault();
            hrHoverCandidateRef.current = null;
            setHarmonicResistancePickArmed(false);
            MenuBarController.showToast("🧲 Anchor pick cancelled");
            if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
            animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
            return;
          }
          if (draggingLineRef.current) {
            e.preventDefault();
            const drag = draggingLineRef.current;
            draggingLineRef.current = null;
            setIsDraggingLine(false);
            updateLineDrawingLive(drag.lineId, {
              startCol: drag.beforeLine.startCol,
              startPrice: drag.beforeLine.startPrice,
              startDate: drag.beforeLine.startDate,
              endCol: drag.beforeLine.endCol,
              endPrice: drag.beforeLine.endPrice,
              endDate: drag.beforeLine.endDate,
            });
            return;
          }
          const live = useGridState.getState();
          // Priority 1 (2-step Esc): Close an open toolbar shelf first without disarming an active drawing tool
          if (live.activeToolbarPanel !== "NONE") {
            e.preventDefault();
            closeAllToolbarPanels();
            return;
          }
          // Priority 2 (2-step Esc): Cancel an in-progress 1st-click 2-point line anchor while keeping the tool armed
          if (isTwoPointLineTool(live.activeLineTool) && pendingLineStartRef.current) {
            e.preventDefault();
            pendingLineStartRef.current = null;
            linePreviewRef.current = null;
            setHasPendingLineStart(false);
            if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
            animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
            return;
          }
          if (
            live.activeCustomSeedPick ||
            live.activeTieredSeedPick ||
            live.seedPlacementBanner ||
            live.isAngleDrawMode ||
            live.activeLineTool !== "NONE" ||
            live.activeSeedTool !== "NONE"
          ) {
            e.preventDefault();
            setActiveCustomSeedPick(null);
            setActiveTieredSeedPick(null);
            tieredSeedPreviewRef.current = null;
            setSeedPlacementBanner(null);
            setAngleDrawMode(false);
            anglePreviewRef.current = null;
            setActiveLineTool("NONE");
            pendingLineStartRef.current = null;
            linePreviewRef.current = null;
            setHasPendingLineStart(false);
            setActiveSeedTool("NONE");
          } else if (selectedLineId || selectedAngleId || angleContextMenu) {
            e.preventDefault();
            setSelectedLineId(null);
            setSelectedAngleId(null);
            setAngleContextMenu(null);
          }
          break;
        }
        case "ArrowUp":
          e.preventDefault();
          if (!autoFitY) {
            panBy(0, stepDistance);
          }
          break;
        case "ArrowDown":
          e.preventDefault();
          if (!autoFitY) {
            panBy(0, -stepDistance);
          }
          break;
        case "ArrowLeft":
          e.preventDefault();
          if (autoFitY) {
            panHorizontal(stepDistance);
          } else {
            panBy(stepDistance, 0);
          }
          break;
        case "ArrowRight":
          e.preventDefault();
          if (autoFitY) {
            panHorizontal(-stepDistance);
          } else {
            panBy(-stepDistance, 0);
          }
          break;
        default:
          break;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Control") {
        const live = useGridState.getState();
        if (live.isAngleDrawMode && lastMousePosRef.current) {
          anglePreviewRef.current = resolveAngleAnchorPreview({
            screenX: lastMousePosRef.current.x,
            screenY: lastMousePosRef.current.y,
            ctrlKey: false,
            snapMode: live.angleSnapMode,
            candles: live.candles,
            baseUnit: live.baseUnit,
            scaledBase: live.baseUnit * live.zoom,
            pricePerUnit: live.pricePerUnit,
            screenToWorld: live.screenToWorld,
            worldToScreen: live.worldToScreen,
            priceToWorldY: live.priceToWorldY,
            worldToPrice: live.worldToPrice,
          });
          if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
          animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
        }
      }
    };

    const handleWindowBlur = () => {
      if (draggingLineRef.current) {
        const drag = draggingLineRef.current;
        draggingLineRef.current = null;
        setIsDraggingLine(false);
        commitLineDrawingDrag(drag.lineId, drag.beforeLine);
      }
      isDraggingRef.current = false;
    };

    window.addEventListener("keydown", handleKeyDown, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [panBy, panHorizontal, autoFitY, majorUnit, isAngleDrawMode, setAngleDrawMode, selectedAngleId, deleteCustomAngle, setSelectedAngleId, angleContextMenu, activeLineTool, setActiveLineTool, selectedLineId, deleteLineDrawing, setSelectedLineId, updateLineDrawingLive, commitLineDrawingDrag, renderCrosshair]);

  /**
   * WHEEL & TRACKPAD INPUT NORMALIZER
   * Native non-passive event listener prevents unwanted browser zooming and normalizes
   * high-precision trackpads vs. physical mouse wheels.
   * Wires horizontal wheel/trackpad pan to panHorizontal (with autoFitY support).
   */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = container.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      const isHorizontalPan = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey;
      if (isHorizontalPan && !e.ctrlKey) {
        const mult = e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? 100 : 1;
        const rawDelta = e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        const deltaX = -rawDelta * mult;
        if (deltaX !== 0) {
          if (autoFitY) {
            panHorizontal(deltaX);
          } else {
            panBy(deltaX, 0);
          }
          updateCursor(cursorX, cursorY);
        }
        return;
      }

      const { zoomMultiplier } = normalizeWheelEvent(e);
      // Clamp zoom anchor strictly inside active Quadrant I plot bounds so wheel zoom over ruler bands never drifts (P2-6)
      const st = useGridState.getState();
      const q1Left = Math.max(st.showLeftAxis ? 84 : 0, Math.round(st.pan.x));
      const q1Right = Math.max(q1Left, Math.round(rect.width - (st.showRightAxis ? 88 : 0)));
      const q1Top = st.showTopAxis ? 30 : 0;
      const q1Bottom = Math.max(q1Top, Math.min(rect.height - (st.showBottomAxis ? 32 : 0), Math.round(st.pan.y)));
      const clampedX = Math.max(q1Left, Math.min(q1Right, cursorX));
      const clampedY = Math.max(q1Top, Math.min(q1Bottom, cursorY));
      zoomAt(clampedX, clampedY, zoomMultiplier);
      updateCursor(cursorX, cursorY);
    };

    container.addEventListener("wheel", handleNativeWheel, { passive: false });
    return () => {
      container.removeEventListener("wheel", handleNativeWheel);
    };
  }, [zoomAt, autoFitY, panHorizontal, panBy, updateCursor]);

  /**
   * MOUSE HANDLERS (Master Container Interaction Capture - Pre-Flight Patch 2)
   * Captures interactions strictly on the outer master container to bypass canvas Z-index depth.
   */
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };
    if (angleContextMenu) {
      setAngleContextMenu(null);
    }

    // 0a. Independent Line Tools Click-to-Place Capture (Standard Trendline, Horizontal, Vertical — Quadrant I)
    if (activeLineTool !== "NONE" && e.button === 0) {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      const q1L = Math.max(showLeftAxis ? 84 : 0, Math.round(pan.x));
      const q1R = Math.round(rect.width - (showRightAxis ? 88 : 0));
      const q1T = showTopAxis ? 30 : 0;
      const q1B = Math.min(rect.height - (showBottomAxis ? 32 : 0), Math.round(pan.y));
      // Ignore clicks over axis rulers or outside Quadrant I plot area
      if (screenX < q1L || screenX > q1R || screenY < q1T || screenY > q1B) {
        return;
      }
      const world = screenToWorld(screenX, screenY);
      const col = Math.max(0, world.x / baseUnit);
      const price = Math.max(0, worldToPrice(world.y));
      const isIntradayLine = (getTimeframeMinutes(timePerUnit) ?? 1440) < 1440;
      const resolvedLineDate = resolveDateForGridCol(candles, Math.round(col), timePerUnit);
      const dateStr = resolvedLineDate.startsWith("T+")
        ? undefined
        : isIntradayLine
        ? resolvedLineDate
        : resolvedLineDate.slice(0, 10);

      if (activeLineTool === "HORIZONTAL") {
        addLineDrawing({
          type: "HORIZONTAL",
          startCol: col,
          startPrice: price,
          startDate: dateStr,
          endCol: col,
          endPrice: price,
          endDate: dateStr,
        });
        linePreviewRef.current = null;
        if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
        animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
        return;
      }

      if (activeLineTool === "VERTICAL") {
        addLineDrawing({
          type: "VERTICAL",
          startCol: Math.round(col),
          startPrice: price,
          startDate: dateStr,
          endCol: Math.round(col),
          endPrice: price,
          endDate: dateStr,
        });
        linePreviewRef.current = null;
        if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
        animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
        return;
      }

      if (isTwoPointLineTool(activeLineTool)) {
        if (!pendingLineStartRef.current) {
          pendingLineStartRef.current = { col, price, date: dateStr };
          setHasPendingLineStart(true);
          linePreviewRef.current = {
            type: activeLineTool,
            startCol: col,
            startPrice: price,
            cursorCol: col,
            cursorPrice: price,
            hasStartPoint: true,
          };
          if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
          animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
          return;
        } else {
          const st = pendingLineStartRef.current;
          const stScreen = worldToScreen(st.col * baseUnit, priceToWorldY(st.price));
          // Reject accidental zero-length double-click (< 2px screen span)
          if (Math.hypot(screenX - stScreen.x, screenY - stScreen.y) < 2) {
            return;
          }
          addLineDrawing({
            type: activeLineTool,
            startCol: st.col,
            startPrice: st.price,
            startDate: st.date,
            endCol: col,
            endPrice: price,
            endDate: dateStr,
          });
          pendingLineStartRef.current = null;
          setHasPendingLineStart(false);
          linePreviewRef.current = null;
          if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
          animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
          return;
        }
      }
    }

    // 00. Resistance & Support Line Magnet Anchor Picker Capture
    if (isHarmonicResistancePickArmed && e.button === 0) {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      const leftMargin = showLeftAxis ? 84 : 0;
      const rightMargin = showRightAxis ? 88 : 0;
      const topMargin = showTopAxis ? 30 : 0;
      const bottomMargin = showBottomAxis ? 32 : 0;
      if (
        screenX < leftMargin ||
        screenX > rect.width - rightMargin ||
        screenY < topMargin ||
        screenY > rect.height - bottomMargin ||
        screenX < pan.x ||
        screenY > pan.y
      ) {
        // Clicking an axis ruler or outside Quadrant I cancels anchor pick cleanly
        hrHoverCandidateRef.current = null;
        setHarmonicResistancePickArmed(false);
        MenuBarController.showToast("🧲 Anchor pick cancelled");
        if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
        animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
        return;
      }

      const trendGroups: Array<{ source: "1D" | "2D" | "3D"; vertices: ReadonlyArray<{ gridCol: number; price: number; anchorType: "HIGH" | "LOW" }> }> = [];
      if (showMechanicalTrend3D && mechanicalTrend3D) trendGroups.push({ source: "3D", vertices: mechanicalTrend3D.vertices });
      if (showMechanicalTrend2D && mechanicalTrend2D) trendGroups.push({ source: "2D", vertices: mechanicalTrend2D.vertices });
      if (showMechanicalTrend1D && mechanicalTrend1D) trendGroups.push({ source: "1D", vertices: mechanicalTrend1D.vertices });

      const snapped = findNearestMagnetAnchor({
        mouseX: screenX,
        mouseY: screenY,
        candles,
        trendVertices: trendGroups,
        colToScreenX: (col) => worldToScreen(col * baseUnit, 0).x,
        priceToScreenY: (p) => worldToScreen(0, priceToWorldY(p)).y,
        magnetRadiusPx: 28,
      });

      if (snapped) {
        const tfKey = (timePerUnit || "1D").toUpperCase();
        const activeLane: "HTF" | "INTRADAY" =
          tfKey === "1M" || tfKey === "1W" || tfKey === "1D" ? "HTF" : "INTRADAY";
        setHarmonicResistanceConfig({
          anchorPrice: snapped.price,
          anchorSource: "MAGNET_PICK",
          anchorKind: snapped.kind,
          anchorGridCol: snapped.gridCol,
          anchorLane: activeLane,
        });
        hrHoverCandidateRef.current = null;
        setHarmonicResistancePickArmed(false);
        MenuBarController.showToast(
          `🧲 Anchor locked: ${snapped.kind === "HIGH" ? "H" : "L"} ${formatInrPrice(snapped.price)}`
        );
        if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
        animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
      }
      return;
    }

    // 0. Individual Custom Gann Angle Click-to-Place Capture (Never overwrites manual seeds)
    if (isAngleDrawMode && e.button === 0) {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      // Reject clicks landing on axis rulers or outside Quadrant I (P1-1)
      const leftMargin = showLeftAxis ? 84 : 0;
      const rightMargin = showRightAxis ? 88 : 0;
      const topMargin = showTopAxis ? 30 : 0;
      const bottomMargin = showBottomAxis ? 32 : 0;
      if (
        screenX < leftMargin ||
        screenX > rect.width - rightMargin ||
        screenY < topMargin ||
        screenY > rect.height - bottomMargin ||
        screenX < pan.x ||
        screenY > pan.y
      ) {
        return;
      }

      const preview = resolveAngleAnchorPreview({
        screenX,
        screenY,
        ctrlKey: e.ctrlKey,
        snapMode: angleSnapMode,
        candles,
        baseUnit,
        scaledBase: baseUnit * zoom,
        pricePerUnit: safePricePerUnit,
        screenToWorld,
        worldToScreen,
        priceToWorldY,
        worldToPrice,
      });

      addCustomAngle({
        anchorCol: preview.gridCol,
        anchorPrice: preview.price,
        anchorDate: preview.dateLabel,
        latchType: preview.latchType,
      });

      // Auto-disarm after placing 1 clean ray so subsequent clicks/drags never stamp accidental floating rays
      setAngleDrawMode(false);
      anglePreviewRef.current = null;

      MenuBarController.showToast(
        `📐 Placed ${formatAngleLabel(selectedAngleTrend, selectedAngleKey)} @ ${preview.dateLabel} (₹${preview.price.toLocaleString("en-IN")} · ${preview.latchType})`
      );
      return;
    }

    // 0.4. 3-Tier Magnetic Seed Pick Capture (stays on current chart, locks exact 1D/1m turning bar)
    if (activeTieredSeedPick && e.button === 0) {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      // Reject clicks landing on axis rulers so seeds only attach inside the Quadrant I plot area (P2-1)
      const leftMargin = showLeftAxis ? 84 : 0;
      const rightMargin = showRightAxis ? 88 : 0;
      const topMargin = showTopAxis ? 30 : 0;
      const bottomMargin = showBottomAxis ? 32 : 0;
      if (
        screenX < leftMargin ||
        screenX > rect.width - rightMargin ||
        screenY < topMargin ||
        screenY > rect.height - bottomMargin ||
        screenX < pan.x ||
        screenY > pan.y
      ) {
        return;
      }
      const worldX = (screenX - pan.x) / zoom;
      const worldY = (pan.y - screenY) / zoom;
      const clickedPrice = Math.max(0, worldToPrice(worldY));
      const clickedCol = Math.max(0, Math.round(worldX / baseUnit));

      const resolved = resolveMagneticSeedPick({
        candles,
        clickedCol,
        clickedPrice,
        tier: activeTieredSeedPick.tier,
        polarity: activeTieredSeedPick.polarity,
        currentTimeframe: timePerUnit || "1D",
      });

      const activeSym = (useGridState.getState().activeSymbol || DataDisplayCoordinator.getState().activeSymbol || "NIFTY 50").trim().toUpperCase();
      const created = addTieredSeed({
        tier: activeTieredSeedPick.tier,
        polarity: activeTieredSeedPick.polarity,
        name: activeTieredSeedPick.name || "",
        symbol:
          activeTieredSeedPick.symbol ||
          getDefaultSeedSymbol(activeTieredSeedPick.tier, activeTieredSeedPick.polarity),
        date: resolved.date,
        gridCol: resolved.gridCol,
        price: resolved.price,
        sourceTimeframe: timePerUnit || "1D",
        originSymbol: activeSym,
        active: true,
        visibilityByTimeframe: {},
        showOnAllTimeframes: false,
      });

      setActiveTieredSeedPick(null);
      tieredSeedPreviewRef.current = null;
      setSeedPlacementBanner({
        seedId: created.id,
        tier: created.tier,
        polarity: created.polarity,
        date: created.date,
        gridCol: created.gridCol,
        price: created.price,
        inspectTimeframe: created.resolvedTimeframe,
        timestamp: Date.now(),
      });

      // True 1m Magnetic Drilldown for aggregated intraday bars (60m, 15m, 8m, 5m, 4m, 2m, custom)
      if (created.tier === "INTRADAY" && resolved.nearCandle) {
        const expectedSymbol = activeSym;
        const initialDate = created.date;
        const initialPrice = created.price;
        seedDrilldownAbortRef.current?.abort();
        const controller = new AbortController();
        seedDrilldownAbortRef.current = controller;
        void resolveExact1mTurningBarAsync({
          symbol: expectedSymbol,
          clickedTimestamp: resolved.nearCandle.timestamp,
          sourceTimeframe: timePerUnit || "60m",
          polarity: created.polarity,
          fallbackDate: initialDate,
          fallbackPrice: initialPrice,
          signal: controller.signal,
        }).then((refined) => {
          if (controller.signal.aborted || !refined.refined) return;
          // Guard against symbol switch, deleted seed, or user-edited seed before applying async refinement (P0-3)
          const coordSym = (DataDisplayCoordinator.getState().activeSymbol || "").trim().toUpperCase();
          const liveState = useGridState.getState();
          const storeSym = (liveState.activeSymbol || "").trim().toUpperCase();
          if (coordSym !== expectedSymbol || storeSym !== expectedSymbol) return;
          const currentSeed = liveState.tieredSeeds.find((s) => s.id === created.id);
          if (!currentSeed) return;
          if (currentSeed.date !== initialDate || currentSeed.price !== initialPrice) return;

          liveState.updateTieredSeed(
            created.id,
            {
              date: refined.date,
              price: refined.price,
            },
            { recordUndo: false }
          );
          if (liveState.seedPlacementBanner?.seedId === created.id) {
            liveState.setSeedPlacementBanner({
              seedId: created.id,
              tier: created.tier,
              polarity: created.polarity,
              date: refined.date,
              gridCol: created.gridCol,
              price: refined.price,
              inspectTimeframe: "1m",
              timestamp: Date.now(),
            });
          }
        });
      }
      return;
    }

    // 1. Primary Seed Pick — clean slate (no seed module active)

    if (e.button === 0 && !isAngleDrawMode && activeLineTool === "NONE" && activeSeedTool === "NONE") {
      const container = containerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        const screenX = e.clientX - rect.left;
        const screenY = e.clientY - rect.top;
        const q1L = Math.max(showLeftAxis ? 84 : 0, Math.round(pan.x));
        const q1R = Math.round(rect.width - (showRightAxis ? 88 : 0));
        const q1T = showTopAxis ? 30 : 0;
        const q1B = Math.min(rect.height - (showBottomAxis ? 32 : 0), Math.round(pan.y));
        const insidePlot =
          screenX >= (showLeftAxis ? 84 : 0) &&
          screenX <= rect.width - (showRightAxis ? 88 : 0) &&
          screenY >= (showTopAxis ? 30 : 0) &&
          screenY <= rect.height - (showBottomAxis ? 32 : 0);

        // 2a. Independent Line Drawing Hit-Test Selection & Drag-to-Adjust / Extend (strictly inside plot area — P1-9)
        if (insidePlot && lineDrawings.length > 0) {
          const hitLine = hitTestIndependentLines({
            screenX,
            screenY,
            lines: lineDrawings,
            candles,
            currentTimeframe: timePerUnit || "1D",
            baseUnit,
            q1Left: q1L,
            q1Right: q1R,
            q1Top: q1T,
            q1Bottom: q1B,
            worldToScreen,
            priceToWorldY,
          });
          if (hitLine) {
            const world = screenToWorld(screenX, screenY);
            const grabCol = Math.max(0, world.x / baseUnit);
            const grabPrice = Math.max(0, worldToPrice(world.y));
            const activeTf = timePerUnit || "1D";
            const resolvedStartCol =
              hitLine.line.startDate && candles.length > 0
                ? resolveAngleDisplayCol(hitLine.line.startDate, hitLine.line.startCol, candles, activeTf)
                : Math.max(0, hitLine.line.startCol);
            const resolvedEndCol =
              hitLine.line.endDate && candles.length > 0
                ? resolveAngleDisplayCol(hitLine.line.endDate, hitLine.line.endCol, candles, activeTf)
                : Math.max(0, hitLine.line.endCol);
            setSelectedLineId(hitLine.line.id);
            setSelectedAngleId(null);
            draggingLineRef.current = {
              lineId: hitLine.line.id,
              part: hitLine.part,
              beforeLine: { ...hitLine.line },
              resolvedStartCol,
              resolvedEndCol,
              grabCol,
              grabPrice,
            };
            setIsDraggingLine(true);
            return;
          }
        }

        // 2b. Single-Angle On-Graph Hit-Test Selection (within ~9px perpendicular distance, strictly inside plot area — P1-9)
        if (insidePlot && customAngles.length > 0) {
          const hit = hitTestCustomAngles({
            screenX,
            screenY,
            customAngles,
            candles,
            currentTimeframe: timePerUnit || "1D",
            baseUnit,
            pricePerUnit: safePricePerUnit,
            q1Left: q1L,
            q1Right: q1R,
            q1Top: q1T,
            q1Bottom: q1B,
            worldToScreen,
            priceToWorldY,
          });
          if (hit) {
            setSelectedAngleId(hit.angle.id);
            return;
          }
        }
      }
    }

    if (e.button === 0 || e.button === 1) {
      isDraggingRef.current = true;
      setIsPanning(true);
      dragStartRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;

    const rect = containerRectRef.current ?? container.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    lastMousePosRef.current = { x: screenX, y: screenY };

    // Guarantee hover state is active even when moving directly from a floating panel onto the canvas
    if (!useGridState.getState().isHovered) {
      setHovered(true);
    }

    updateCursor(screenX, screenY);

    // Live Drag-to-Adjust / Extend an existing Independent Line Drawing (Horizontal, Vertical, or Trendline)
    if (draggingLineRef.current) {
      const drag = draggingLineRef.current;
      const world = screenToWorld(screenX, screenY);
      const currCol = Math.max(0, world.x / baseUnit);
      const currPrice = Math.max(0, worldToPrice(world.y));
      const isIntradayDrag = (getTimeframeMinutes(timePerUnit) ?? 1440) < 1440;
      const toDragDate = (c: number): string | undefined => {
        const raw = resolveDateForGridCol(candles, Math.round(c), timePerUnit);
        return raw.startsWith("T+") ? undefined : isIntradayDrag ? raw : raw.slice(0, 10);
      };
      const before = drag.beforeLine;

      if (before.type === "HORIZONTAL") {
        updateLineDrawingLive(drag.lineId, {
          startPrice: currPrice,
          endPrice: currPrice,
        });
      } else if (before.type === "VERTICAL") {
        const snappedCol = Math.max(0, Math.round(currCol));
        const dateStr = toDragDate(snappedCol);
        updateLineDrawingLive(drag.lineId, {
          startCol: snappedCol,
          endCol: snappedCol,
          startDate: dateStr,
          endDate: dateStr,
        });
      } else if (isTwoPointLineTool(before.type)) {
        if (drag.part === "START") {
          const otherPt = worldToScreen(
            drag.resolvedEndCol * baseUnit,
            priceToWorldY(safeNonNeg(before.endPrice))
          );
          if (Math.hypot(screenX - otherPt.x, screenY - otherPt.y) >= 2) {
            updateLineDrawingLive(drag.lineId, {
              startCol: currCol,
              startPrice: currPrice,
              startDate: toDragDate(currCol),
              endCol: drag.resolvedEndCol,
            });
          }
        } else if (drag.part === "END") {
          const otherPt = worldToScreen(
            drag.resolvedStartCol * baseUnit,
            priceToWorldY(safeNonNeg(before.startPrice))
          );
          if (Math.hypot(screenX - otherPt.x, screenY - otherPt.y) >= 2) {
            updateLineDrawingLive(drag.lineId, {
              startCol: drag.resolvedStartCol,
              endCol: currCol,
              endPrice: currPrice,
              endDate: toDragDate(currCol),
            });
          }
        } else {
          // Translate entire Trendline using active-timeframe resolved columns while clamping inside Quadrant I (>= 0)
          const minCol = Math.min(drag.resolvedStartCol, drag.resolvedEndCol);
          const minPrice = Math.min(before.startPrice, before.endPrice);
          const dCol = Math.max(-minCol, currCol - drag.grabCol);
          const dPrice = Math.max(-minPrice, currPrice - drag.grabPrice);
          const newStartCol = drag.resolvedStartCol + dCol;
          const newEndCol = drag.resolvedEndCol + dCol;
          updateLineDrawingLive(drag.lineId, {
            startCol: newStartCol,
            startPrice: before.startPrice + dPrice,
            startDate: toDragDate(newStartCol),
            endCol: newEndCol,
            endPrice: before.endPrice + dPrice,
            endDate: toDragDate(newEndCol),
          });
        }
      }
      if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
      animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
      return;
    }

    // Live Dashed Preview when an Independent Line Tool is armed (strictly inside Quadrant I & inside active rulers — P1-3)
    if (activeLineTool !== "NONE") {
      const q1L = Math.max(showLeftAxis ? 84 : 0, Math.round(pan.x));
      const q1R = Math.round(rect.width - (showRightAxis ? 88 : 0));
      const q1T = showTopAxis ? 30 : 0;
      const q1B = Math.min(rect.height - (showBottomAxis ? 32 : 0), Math.round(pan.y));
      if (screenX < q1L || screenX > q1R || screenY < q1T || screenY > q1B) {
        linePreviewRef.current = null;
      } else {
        const world = screenToWorld(screenX, screenY);
        const col = Math.max(0, activeLineTool === "VERTICAL" ? Math.round(world.x / baseUnit) : world.x / baseUnit);
        const price = Math.max(0, worldToPrice(world.y));
        const st = pendingLineStartRef.current;
        linePreviewRef.current = {
          type: activeLineTool,
          startCol: st ? st.col : col,
          startPrice: st ? st.price : price,
          cursorCol: col,
          cursorPrice: price,
          hasStartPoint: Boolean(st),
        };
      }
    } else if (linePreviewRef.current !== null) {
      linePreviewRef.current = null;
    }

    const insidePlotArea =
      screenX >= (showLeftAxis ? 84 : 0) &&
      screenX <= rect.width - (showRightAxis ? 88 : 0) &&
      screenY >= (showTopAxis ? 30 : 0) &&
      screenY <= rect.height - (showBottomAxis ? 32 : 0);

    // Hover Hit-Testing for Independent Line Drawings (when idle, strictly inside plot area — P1-9)
    if (
      insidePlotArea &&
      activeLineTool === "NONE" &&
      !isAngleDrawMode &&
      activeSeedTool === "NONE" &&
      !activeTieredSeedPick &&
      !isDraggingRef.current &&
      lineDrawings.length > 0
    ) {
      const hitLine = hitTestIndependentLines({
        screenX,
        screenY,
        lines: lineDrawings,
        candles,
        currentTimeframe: timePerUnit || "1D",
        baseUnit,
        q1Left: Math.max(showLeftAxis ? 84 : 0, Math.round(pan.x)),
        q1Right: Math.round(rect.width - (showRightAxis ? 88 : 0)),
        q1Top: showTopAxis ? 30 : 0,
        q1Bottom: Math.min(rect.height - (showBottomAxis ? 32 : 0), Math.round(pan.y)),
        worldToScreen,
        priceToWorldY,
      });
      const nextHoverId = hitLine ? hitLine.line.id : null;
      if (hoveredLineId !== nextHoverId) {
        setHoveredLineId(nextHoverId);
      }
      const nextCursor = hitLine
        ? hitLine.line.type === "HORIZONTAL"
          ? "ns-resize"
          : hitLine.line.type === "VERTICAL"
          ? "ew-resize"
          : hitLine.part === "BODY"
          ? "move"
          : "grab"
        : null;
      if (lineHoverCursor !== nextCursor) {
        setLineHoverCursor(nextCursor);
      }
    } else if (hoveredLineId !== null || lineHoverCursor !== null) {
      setHoveredLineId(null);
      setLineHoverCursor(null);
    }

    // Live Magnet Anchor Picker Preview for Resistance & Support Line
    if (isHarmonicResistancePickArmed) {
      const leftMargin = showLeftAxis ? 84 : 0;
      const rightMargin = showRightAxis ? 88 : 0;
      const topMargin = showTopAxis ? 30 : 0;
      const bottomMargin = showBottomAxis ? 32 : 0;
      const inQ1Plot =
        screenX >= leftMargin &&
        screenX <= rect.width - rightMargin &&
        screenY >= topMargin &&
        screenY <= rect.height - bottomMargin &&
        screenX >= pan.x &&
        screenY <= pan.y;
      if (inQ1Plot) {
        const trendGroups: Array<{ source: "1D" | "2D" | "3D"; vertices: ReadonlyArray<{ gridCol: number; price: number; anchorType: "HIGH" | "LOW" }> }> = [];
        if (showMechanicalTrend3D && mechanicalTrend3D) trendGroups.push({ source: "3D", vertices: mechanicalTrend3D.vertices });
        if (showMechanicalTrend2D && mechanicalTrend2D) trendGroups.push({ source: "2D", vertices: mechanicalTrend2D.vertices });
        if (showMechanicalTrend1D && mechanicalTrend1D) trendGroups.push({ source: "1D", vertices: mechanicalTrend1D.vertices });
        hrHoverCandidateRef.current = findNearestMagnetAnchor({
          mouseX: screenX,
          mouseY: screenY,
          candles,
          trendVertices: trendGroups,
          colToScreenX: (col) => worldToScreen(col * baseUnit, 0).x,
          priceToScreenY: (p) => worldToScreen(0, priceToWorldY(p)).y,
          magnetRadiusPx: 28,
        });
      } else {
        hrHoverCandidateRef.current = null;
      }
    } else if (hrHoverCandidateRef.current !== null) {
      hrHoverCandidateRef.current = null;
    }

    // Live Weak Magnet / Free Anchor Preview when Angle Draw Mode is active (only inside Q1 plot area — P1-1)
    if (isAngleDrawMode) {
      const leftMargin = showLeftAxis ? 84 : 0;
      const rightMargin = showRightAxis ? 88 : 0;
      const topMargin = showTopAxis ? 30 : 0;
      const bottomMargin = showBottomAxis ? 32 : 0;
      const inQ1Plot =
        screenX >= leftMargin &&
        screenX <= rect.width - rightMargin &&
        screenY >= topMargin &&
        screenY <= rect.height - bottomMargin &&
        screenX >= pan.x &&
        screenY <= pan.y;
      anglePreviewRef.current = inQ1Plot
        ? resolveAngleAnchorPreview({
            screenX,
            screenY,
            ctrlKey: e.ctrlKey,
            snapMode: angleSnapMode,
            candles,
            baseUnit,
            scaledBase: baseUnit * zoom,
            pricePerUnit: safePricePerUnit,
            screenToWorld,
            worldToScreen,
            priceToWorldY,
            worldToPrice,
          })
        : null;
    } else if (anglePreviewRef.current !== null) {
      anglePreviewRef.current = null;
    }

    // Live Magnetic Wick-Tip Preview when 3-Tier Seed Pick Mode is active (suppressed over ruler bands & outside Q1)
    if (activeTieredSeedPick && insidePlotArea && screenX >= pan.x && screenY <= pan.y) {
      const worldX = (screenX - pan.x) / zoom;
      const worldY = (pan.y - screenY) / zoom;
      const clickedPrice = Math.max(0, worldToPrice(worldY));
      const clickedCol = Math.max(0, Math.round(worldX / baseUnit));
      const resolved = resolveMagneticSeedPick({
        candles,
        clickedCol,
        clickedPrice,
        tier: activeTieredSeedPick.tier,
        polarity: activeTieredSeedPick.polarity,
        currentTimeframe: timePerUnit || "1D",
      });
      const pt = worldToScreen(resolved.gridCol * baseUnit, priceToWorldY(resolved.price));
      tieredSeedPreviewRef.current = {
        screenX: pt.x,
        screenY: pt.y,
        date: resolved.date,
        price: resolved.price,
        isCandleSnap: Boolean(resolved.nearCandle),
        polarity: activeTieredSeedPick.polarity,
        tier: activeTieredSeedPick.tier,
      };
    } else if (tieredSeedPreviewRef.current !== null) {
      tieredSeedPreviewRef.current = null;
    }

    // On-Graph Hover Hit-Testing for Drawn Custom Gann Angles (strictly inside plot area — P1-9)
    if (insidePlotArea && activeLineTool === "NONE" && !isAngleDrawMode && activeSeedTool === "NONE" && !activeTieredSeedPick && !isDraggingRef.current && customAngles.length > 0) {
      const hit = hitTestCustomAngles({
        screenX,
        screenY,
        customAngles,
        candles,
        currentTimeframe: timePerUnit || "1D",
        baseUnit,
        pricePerUnit: safePricePerUnit,
        q1Left: Math.max(showLeftAxis ? 84 : 0, Math.round(pan.x)),
        q1Right: Math.round(rect.width - (showRightAxis ? 88 : 0)),
        q1Top: showTopAxis ? 30 : 0,
        q1Bottom: Math.min(rect.height - (showBottomAxis ? 32 : 0), Math.round(pan.y)),
        worldToScreen,
        priceToWorldY,
      });
      if (hit) {
        if (hoveredAngleId !== hit.angle.id) {
          setHoveredAngleId(hit.angle.id);
        }
        setAngleHoverTooltip((prev) =>
          prev &&
          prev.angle.id === hit.angle.id &&
          Math.abs(prev.x - screenX) < 4 &&
          Math.abs(prev.y - screenY) < 4
            ? prev
            : { angle: hit.angle, x: Math.round(screenX), y: Math.round(screenY) }
        );
      } else {
        if (hoveredAngleId !== null) {
          setHoveredAngleId(null);
        }
        if (angleHoverTooltip !== null) {
          setAngleHoverTooltip(null);
        }
      }
    } else {
      if (hoveredAngleId !== null) setHoveredAngleId(null);
      if (angleHoverTooltip !== null) setAngleHoverTooltip(null);
    }

    // Schedule Layer 4 crosshair dirty-rect redraw directly via RAF without React re-render
    if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
    animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);

    if (isDraggingRef.current) {
      const deltaX = e.clientX - dragStartRef.current.x;
      const deltaY = e.clientY - dragStartRef.current.y;
      dragStartRef.current = { x: e.clientX, y: e.clientY };
      if (autoFitY) {
        if (deltaX !== 0) {
          panHorizontal(deltaX);
        }
      } else {
        panBy(deltaX, deltaY);
      }
      updateCursor(screenX, screenY);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (
      isAngleDrawMode ||
      activeLineTool !== "NONE" ||
      activeSeedTool !== "NONE" ||
      Boolean(activeTieredSeedPick)
    ) {
      return;
    }
    if (timePerUnit === "1M" || timePerUnit === "1W") {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      // Reject clicks landing on axis rulers or outside Quadrant I (P1-1)
      const leftMargin = showLeftAxis ? 84 : 0;
      const rightMargin = showRightAxis ? 88 : 0;
      const topMargin = showTopAxis ? 30 : 0;
      const bottomMargin = showBottomAxis ? 32 : 0;
      if (
        screenX < leftMargin ||
        screenX > rect.width - rightMargin ||
        screenY < topMargin ||
        screenY > rect.height - bottomMargin ||
        screenX < pan.x ||
        screenY > pan.y
      ) {
        return;
      }
      const worldX = (screenX - pan.x) / zoom;
      const worldY = (pan.y - screenY) / zoom;
      const clickedCol = Math.round(worldX / baseUnit);
      const clickedPrice = worldToPrice(worldY);

      let nearestCandle = candles[0];
      let minColDiff = Infinity;
      for (const c of candles) {
        const diff = Math.abs(c.gridCol - clickedCol);
        if (diff < minColDiff) {
          minColDiff = diff;
          nearestCandle = c;
        }
      }

      if (nearestCandle && minColDiff <= 4) {
        const midPrice = (nearestCandle.high + nearestCandle.low) / 2;
        const targetDate =
          clickedPrice >= midPrice
            ? nearestCandle.exactHighestDate || nearestCandle.timestamp
            : nearestCandle.exactLowestDate || nearestCandle.timestamp;
        void DataDisplayCoordinator.drillDownTo1D(targetDate);
      }
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draggingLineRef.current) {
      const drag = draggingLineRef.current;
      draggingLineRef.current = null;
      setIsDraggingLine(false);
      commitLineDrawingDrag(drag.lineId, drag.beforeLine);
      return;
    }

    const wasDragging = isDraggingRef.current;
    isDraggingRef.current = false;
    if (wasDragging) setIsPanning(false);

    // Clean click on empty canvas space (< 4px drag) clears selectedLineId / selectedAngleId without interfering with panning
    if (wasDragging && (selectedLineId || selectedAngleId) && activeLineTool === "NONE" && !isAngleDrawMode && activeSeedTool === "NONE" && !activeTieredSeedPick) {
      const moved = Math.hypot(
        e.clientX - mouseDownPosRef.current.x,
        e.clientY - mouseDownPosRef.current.y
      );
      if (moved < 4) {
        if (selectedLineId) setSelectedLineId(null);
        if (selectedAngleId) setSelectedAngleId(null);
      }
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeLineTool !== "NONE" || isAngleDrawMode || activeSeedTool !== "NONE" || Boolean(activeTieredSeedPick) || customAngles.length === 0) return;
    const container = containerRef.current;
    if (!container) return;
    const rect = containerRectRef.current ?? container.getBoundingClientRect();
    const screenX = e.clientX - rect.left;
    const screenY = e.clientY - rect.top;
    // Reject right-clicks over active axis ruler bands (P1-9)
    if (
      screenX < (showLeftAxis ? 84 : 0) ||
      screenX > rect.width - (showRightAxis ? 88 : 0) ||
      screenY < (showTopAxis ? 30 : 0) ||
      screenY > rect.height - (showBottomAxis ? 32 : 0)
    ) {
      return;
    }
    lastMousePosRef.current = { x: screenX, y: screenY };

    const hit = hitTestCustomAngles({
      screenX,
      screenY,
      customAngles,
      candles,
      currentTimeframe: timePerUnit || "1D",
      baseUnit,
      pricePerUnit: safePricePerUnit,
      q1Left: Math.max(showLeftAxis ? 84 : 0, Math.round(pan.x)),
      q1Right: Math.round(rect.width - (showRightAxis ? 88 : 0)),
      q1Top: showTopAxis ? 30 : 0,
      q1Bottom: Math.min(rect.height - (showBottomAxis ? 32 : 0), Math.round(pan.y)),
      worldToScreen,
      priceToWorldY,
    });

    if (hit) {
      e.preventDefault();
      setSelectedAngleId(hit.angle.id);
      setAngleHoverTooltip(null);
      setAngleContextMenu({ angle: hit.angle, x: screenX, y: screenY });
    }
  };

  const handleMouseEnter = () => {
    if (containerRef.current) {
      containerRectRef.current = containerRef.current.getBoundingClientRect();
    }
    setHovered(true);
    if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
    animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
  };

  const handleMouseLeave = () => {
    if (draggingLineRef.current) {
      const drag = draggingLineRef.current;
      draggingLineRef.current = null;
      setIsDraggingLine(false);
      commitLineDrawingDrag(drag.lineId, drag.beforeLine);
    }
    isDraggingRef.current = false;
    setIsPanning(false);
    setHovered(false);
    setHoveredAngleId(null);
    setHoveredLineId(null);
    setLineHoverCursor(null);
    setAngleHoverTooltip(null);
    tieredSeedPreviewRef.current = null;
    hrHoverCandidateRef.current = null;
    lastMousePosRef.current = null;
    if (animFrameCrosshairRef.current) cancelAnimationFrame(animFrameCrosshairRef.current);
    animFrameCrosshairRef.current = requestAnimationFrame(renderCrosshair);
  };

  const selectedAngleObj = selectedAngleId
    ? customAngles.find((a) => a.id === selectedAngleId) || null
    : null;

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        backgroundColor: DRAFTING_THEME.paperBackground,
        cursor:
          isDraggingLine
            ? "grabbing"
            : isPanning
            ? "grabbing"
            : lineHoverCursor
            ? lineHoverCursor
            : angleHoverTooltip
            ? "pointer"
            : "crosshair",
        pointerEvents: "auto",
      }}
    >
      {/* LAYER 1 (z-index: 10): Background & K&E 8x8 Grid (backing store sized imperatively in handleDpiOrResize) */}
      <canvas
        ref={gridCanvasRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: `${viewportSize.width}px`,
          height: `${viewportSize.height}px`,
          zIndex: 10,
          pointerEvents: "none",
        }}
      />
      {/* LAYER 2 (z-index: 20): Candlesticks, Volume, and Swings */}
      <canvas
        ref={chartCanvasRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: `${viewportSize.width}px`,
          height: `${viewportSize.height}px`,
          zIndex: 20,
          pointerEvents: "none",
        }}
      />
      {/* LAYER 3 (z-index: 25): Fixed Four-Sided Axis Rulers & Corner Junctions */}
      <canvas
        ref={rulerCanvasRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: `${viewportSize.width}px`,
          height: `${viewportSize.height}px`,
          zIndex: 25,
          pointerEvents: "none",
        }}
      />
      {/* LAYER 4 (z-index: 30): Precision Crosshair & Reticle */}
      <canvas
        ref={crosshairCanvasRef}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: `${viewportSize.width}px`,
          height: `${viewportSize.height}px`,
          zIndex: 30,
          pointerEvents: "none",
          display: "block",
        }}
      />

      {/* Compact On-Graph Hover Badge for Drawn Custom Gann Angles */}
      {angleHoverTooltip && !angleContextMenu && (() => {
        const minL = showLeftAxis ? 90 : 12;
        const maxL = Math.max(minL, viewportSize.width - (showRightAxis ? 96 : 16) - 320);
        const clampedX = Math.min(Math.max(minL, angleHoverTooltip.x + 14), maxL);
        let clampedY = Math.min(
          Math.max(showTopAxis ? 38 : 12, angleHoverTooltip.y - 28),
          Math.max(40, viewportSize.height - (showBottomAxis ? 60 : 32))
        );
        if (clampedX + 260 > viewportSize.width - (showRightAxis ? 96 : 16) - 332 && clampedY < (showTopAxis ? 170 : 144)) {
          clampedY = showTopAxis ? 174 : 148;
        }
        const resolvedHoverCol = resolveAngleDisplayCol(
          angleHoverTooltip.angle.anchorDate,
          angleHoverTooltip.angle.anchorCol,
          candles,
          timePerUnit || "1D"
        );
        return (
          <div
            style={{
              position: "absolute",
              left: `${clampedX}px`,
              top: `${clampedY}px`,
              zIndex: 75,
              pointerEvents: "none",
              backgroundColor: "rgba(247, 246, 240, 0.96)",
              border: `1.5px solid ${angleHoverTooltip.angle.color}`,
              borderRadius: "4px",
              padding: "3px 8px",
              boxShadow: "0 2px 8px rgba(30, 42, 36, 0.14)",
              fontFamily: "'Courier New', Courier, monospace",
              fontSize: "10px",
              fontWeight: "bold",
              color: angleHoverTooltip.angle.color,
              whiteSpace: "nowrap",
            }}
          >
            {angleHoverTooltip.angle.label} |{" "}
            {formatAnchorCoordinate(
              angleHoverTooltip.angle.anchorDate,
              resolvedHoverCol,
              angleHoverTooltip.angle.anchorPrice,
              candles,
              timePerUnit || "1D",
              "PRICE_TIME"
            )}{" "}
            | Click to select
          </div>
        );
      })()}

      {/* Floating Independent Line Tool Status Pill (Standard Trendline, Ray, Extended, Horizontal, Vertical) */}
      {activeLineTool !== "NONE" && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            bottom: "94px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 92,
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "5px 12px",
            backgroundColor: "rgba(250, 249, 245, 0.96)",
            border: "1.5px solid #0F766E",
            borderRadius: "20px",
            boxShadow: "0 4px 14px rgba(15, 118, 110, 0.18)",
            fontFamily: "'Courier New', Courier, monospace",
            fontSize: "10.5px",
            color: "#1E2A24",
            whiteSpace: "nowrap",
            maxWidth: "calc(100vw - 24px)",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          <strong>✏️ {getLineToolLabel(activeLineTool).toUpperCase()}:</strong>
          {isTwoPointLineTool(activeLineTool) ? (
            <button
              type="button"
              aria-label={`Measurement scale: ${
                measurementScaleMode === "PRICE"
                  ? getMenuLabel("lines.SCALE_PRICE", "₹ Price")
                  : measurementScaleMode === "TIME"
                  ? getMenuLabel("lines.SCALE_TIME", "⏱ Time")
                  : getMenuLabel("lines.SCALE_PRICE_TIME", "₹+⏱ Both")
              }. Click to cycle.`}
              onClick={() => {
                const next =
                  measurementScaleMode === "PRICE"
                    ? "TIME"
                    : measurementScaleMode === "TIME"
                    ? "PRICE_TIME"
                    : "PRICE";
                MenuBarController.selectMeasurementScale(next);
              }}
              style={{
                padding: "1px 6px",
                borderRadius: "4px",
                fontSize: "9px",
                fontWeight: "bold",
                backgroundColor: "rgba(15, 118, 110, 0.14)",
                border: "1px solid rgba(15, 118, 110, 0.35)",
                color: "#0F766E",
                cursor: "pointer",
                fontFamily: "'Courier New', Courier, monospace",
              }}
              title="Active Measurement Scale — click to switch (₹ Price → ⏱ Time → ₹+⏱ Both)"
            >
              {measurementScaleMode === "PRICE"
                ? getMenuLabel("lines.SCALE_PRICE", "₹ Price")
                : measurementScaleMode === "TIME"
                ? getMenuLabel("lines.SCALE_TIME", "⏱ Time")
                : getMenuLabel("lines.SCALE_PRICE_TIME", "₹+⏱ Both")}
            </button>
          ) : (
            <span
              aria-label={activeLineTool === "HORIZONTAL" ? "Axis: Price" : "Axis: Time"}
              title="Horizontal and Vertical lines always show their own intrinsic axis"
              style={{
                padding: "1px 6px",
                borderRadius: "4px",
                fontSize: "9px",
                fontWeight: "bold",
                backgroundColor: "rgba(100, 116, 139, 0.12)",
                border: "1px solid rgba(100, 116, 139, 0.30)",
                color: "#475569",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              {activeLineTool === "HORIZONTAL" ? "₹ axis" : "⏱ axis"}
            </span>
          )}
          <span>
            {activeLineTool === "TRENDLINE"
              ? hasPendingLineStart
                ? "Click second point to finish Trendline"
                : "Click start point in Quadrant I"
              : activeLineTool === "RAY"
              ? hasPendingLineStart
                ? "Click direction point B to finish Ray"
                : "Click Anchor A in Quadrant I to start Ray"
              : activeLineTool === "EXTENDED"
              ? hasPendingLineStart
                ? "Click second point B to finish Extended Line"
                : "Click Anchor A in Quadrant I to start Extended Line"
              : activeLineTool === "HORIZONTAL"
              ? "Click anywhere in Quadrant I to place Horizontal Line"
              : "Click anywhere in Quadrant I to place Vertical Line"}
          </span>
          <button
            type="button"
            aria-label="Done drawing line"
            onClick={() => setActiveLineTool("NONE")}
            style={{
              padding: "2px 8px",
              fontSize: "9.5px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              border: "1px solid #0F766E",
              backgroundColor: "#0F766E",
              color: "#FFFFFF",
              cursor: "pointer",
            }}
          >
            Cancel (Esc)
          </button>
        </div>
      )}

      {/* Floating Resistance & Support Magnet Anchor Pick Banner */}
      {isHarmonicResistancePickArmed && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            top: "var(--gann-toolbar-bottom, 76px)",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 250,
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "5px 12px",
            backgroundColor: "rgba(239, 246, 255, 0.96)",
            border: "1.5px solid #1D4ED8",
            borderRadius: "20px",
            boxShadow: "0 4px 14px rgba(0, 0, 0, 0.14)",
            fontFamily: "'Courier New', Courier, monospace",
            fontSize: "10px",
            color: "#1E3A8A",
          }}
        >
          <strong>🧲 PICK RESISTANCE &amp; SUPPORT ANCHOR:</strong>
          <span>Click any candle High/Low or 1D/2D/3D Trend vertex (Esc to cancel)</span>
          <button
            type="button"
            onClick={() => {
              hrHoverCandidateRef.current = null;
              setHarmonicResistancePickArmed(false);
            }}
            style={{
              padding: "2px 8px",
              fontSize: "9.5px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              border: "1px solid #1D4ED8",
              backgroundColor: "#1D4ED8",
              color: "#FFFFFF",
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Floating 3-Tier Seed Pick Mode Banner */}
      {activeTieredSeedPick && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            bottom: "94px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 93,
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "5px 12px",
            backgroundColor:
              activeTieredSeedPick.polarity === "HIGH"
                ? "rgba(240, 253, 244, 0.96)"
                : "rgba(254, 242, 242, 0.96)",
            border: `1.5px solid ${getFixedSeedColor(activeTieredSeedPick.polarity)}`,
            borderRadius: "20px",
            boxShadow: "0 4px 14px rgba(0, 0, 0, 0.14)",
            fontFamily: "'Courier New', Courier, monospace",
            fontSize: "10px",
            color: "#1E2A24",
            whiteSpace: "nowrap",
          }}
        >
          <strong style={{ color: getFixedSeedColor(activeTieredSeedPick.polarity) }}>
            {activeTieredSeedPick.symbol || getDefaultSeedSymbol(activeTieredSeedPick.tier, activeTieredSeedPick.polarity)}{" "}
            PICK {getTierDisplayName(activeTieredSeedPick.tier).toUpperCase()} {activeTieredSeedPick.polarity}:
          </strong>
          <span>
            {activeTieredSeedPick.tier === "HISTORIC"
              ? "Click 1M bar → locks exact 1D turning bar (stays on 1M)"
              : activeTieredSeedPick.tier === "INTERMEDIATE"
              ? "Click 1W bar → locks exact 1D turning bar (stays on 1W)"
              : "Click intraday bar → locks exact 1m turning bar (stays on chart)"}
          </span>
          <button
            onClick={() => setActiveTieredSeedPick(null)}
            style={{
              padding: "2px 8px",
              fontSize: "9.5px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              border: `1px solid ${getFixedSeedColor(activeTieredSeedPick.polarity)}`,
              backgroundColor: getFixedSeedColor(activeTieredSeedPick.polarity),
              color: "#FFFFFF",
              cursor: "pointer",
            }}
          >
            Cancel (Esc)
          </button>
        </div>
      )}

      {/* Post-Placement Magnetic Confirmation Banner with 1-Click Inspect in 1D / 1m */}
      {seedPlacementBanner && !activeTieredSeedPick && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            bottom: showBottomAxis ? "62px" : "30px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 93,
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "5px 12px",
            backgroundColor: "rgba(250, 249, 245, 0.97)",
            border: `1.5px solid ${getFixedSeedColor(seedPlacementBanner.polarity)}`,
            borderRadius: "20px",
            boxShadow: "0 6px 18px rgba(15, 30, 22, 0.18)",
            fontFamily: "'Courier New', Courier, monospace",
            fontSize: "10px",
            color: "#1E2A24",
            whiteSpace: "nowrap",
          }}
        >
          <strong style={{ color: getFixedSeedColor(seedPlacementBanner.polarity) }}>
            ✓ {getTierDisplayName(seedPlacementBanner.tier)} {seedPlacementBanner.polarity} Locked:
          </strong>
          <span>
            <strong>
              {formatAnchorCoordinate(
                seedPlacementBanner.date || undefined,
                seedPlacementBanner.gridCol ?? 0,
                seedPlacementBanner.price,
                candles,
                timePerUnit || "1D",
                "PRICE_TIME"
              )}
            </strong>{" "}
            ({seedPlacementBanner.inspectTimeframe})
          </span>
          <button
            onClick={() => {
              inspectSeedOnTargetTimeframe(
                seedPlacementBanner.date,
                seedPlacementBanner.price,
                seedPlacementBanner.inspectTimeframe
              );
              setSeedPlacementBanner(null);
            }}
            style={{
              padding: "2px 8px",
              fontSize: "9.5px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              border: "1px solid #0F766E",
              backgroundColor: "#0F766E",
              color: "#FFFFFF",
              cursor: "pointer",
            }}
          >
            🔍 Inspect in {seedPlacementBanner.inspectTimeframe}
          </button>
          <button
            onClick={() => setSeedPlacementBanner(null)}
            style={{
              background: "none",
              border: "none",
              color: "#64748B",
              cursor: "pointer",
              fontSize: "11px",
              fontWeight: "bold",
              padding: "0 2px",
            }}
            title="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      {/* Floating Single-Angle Selection Pill on Chart (Delete / Hide / Edit) */}
      {selectedAngleObj && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            bottom: "94px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 88,
            display: "flex",
            alignItems: "center",
            gap: "8px",
            padding: "5px 10px",
            backgroundColor: "rgba(247, 246, 240, 0.97)",
            border: `1.5px solid ${selectedAngleObj.color}`,
            borderRadius: "20px",
            boxShadow: "0 4px 14px rgba(30, 42, 36, 0.18)",
            fontFamily: "'Courier New', Courier, monospace",
            fontSize: "10.5px",
            color: "#1E2A24",
            whiteSpace: "nowrap",
            maxWidth: "calc(100vw - 24px)",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              backgroundColor: selectedAngleObj.color,
              display: "inline-block",
            }}
          />
          <strong style={{ color: selectedAngleObj.color }}>{selectedAngleObj.label}</strong>
          <span style={{ color: "#4A5A52", fontSize: "10px" }}>
            {formatAnchorCoordinate(
              selectedAngleObj.anchorDate,
              resolveAngleDisplayCol(
                selectedAngleObj.anchorDate,
                selectedAngleObj.anchorCol,
                candles,
                timePerUnit || "1D"
              ),
              selectedAngleObj.anchorPrice,
              candles,
              timePerUnit || "1D",
              "PRICE_TIME"
            )}
          </span>
          <button
            onClick={() => {
              setAnglePanelOpen(true);
              setEditingAngleId(selectedAngleObj.id);
            }}
            style={{
              padding: "2px 7px",
              fontSize: "9.5px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              border: "1px solid rgba(74, 120, 102, 0.45)",
              backgroundColor: "#FFFFFF",
              color: "#1E2A24",
              cursor: "pointer",
            }}
            title="Edit exact (Time, Price) anchor coordinates"
          >
            ✎ Edit
          </button>
          <button
            onClick={() => toggleCustomAngleVisibility(selectedAngleObj.id)}
            style={{
              padding: "2px 7px",
              fontSize: "9.5px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              border: "1px solid rgba(74, 120, 102, 0.45)",
              backgroundColor: "#FFFFFF",
              color: "#1E2A24",
              cursor: "pointer",
            }}
            title={selectedAngleObj.visible ? "Hide this angle" : "Show this angle"}
          >
            {selectedAngleObj.visible ? "👁 Hide" : "👁 Show"}
          </button>
          <button
            onClick={() => deleteCustomAngle(selectedAngleObj.id)}
            style={{
              padding: "2px 8px",
              fontSize: "9.5px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              border: "1px solid #DC2626",
              backgroundColor: "#FEE2E2",
              color: "#991B1B",
              cursor: "pointer",
            }}
            title="Delete only this selected angle (or press Delete / Backspace)"
          >
            🗑 Delete
          </button>
          <button
            onClick={() => setSelectedAngleId(null)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: "11px",
              fontWeight: "bold",
              color: "#666",
              padding: "0 2px",
            }}
            title="Deselect angle (Esc)"
          >
            ✕
          </button>
        </div>
      )}

      {/* Minimal Right-Click Context Menu on Drawn Ray */}
      {angleContextMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "absolute",
            left: `${Math.min(angleContextMenu.x + 4, viewportSize.width - 170)}px`,
            top: `${Math.min(angleContextMenu.y + 4, viewportSize.height - 130)}px`,
            zIndex: 95,
            minWidth: "152px",
            backgroundColor: "rgba(247, 246, 240, 0.98)",
            border: `1.5px solid ${angleContextMenu.angle.color}`,
            borderRadius: "6px",
            boxShadow: "0 4px 16px rgba(30, 42, 36, 0.22)",
            fontFamily: "'Courier New', Courier, monospace",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              padding: "5px 9px",
              fontSize: "9.5px",
              fontWeight: "bold",
              color: angleContextMenu.angle.color,
              backgroundColor: `${angleContextMenu.angle.color}14`,
              borderBottom: "1px solid rgba(74, 120, 102, 0.2)",
            }}
          >
            {angleContextMenu.angle.label} (
            {formatAnchorCoordinate(
              angleContextMenu.angle.anchorDate,
              resolveAngleDisplayCol(
                angleContextMenu.angle.anchorDate,
                angleContextMenu.angle.anchorCol,
                candles,
                timePerUnit || "1D"
              ),
              angleContextMenu.angle.anchorPrice,
              candles,
              timePerUnit || "1D",
              "PRICE_TIME"
            )}
            )
          </div>
          <button
            onClick={() => {
              setAnglePanelOpen(true);
              setEditingAngleId(angleContextMenu.angle.id);
              setAngleContextMenu(null);
            }}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "6px 10px",
              background: "none",
              border: "none",
              fontSize: "10.5px",
              fontFamily: "'Courier New', Courier, monospace",
              color: "#1E2A24",
              cursor: "pointer",
            }}
          >
            ✎ Edit Anchor
          </button>
          <button
            onClick={() => {
              toggleCustomAngleVisibility(angleContextMenu.angle.id);
              setAngleContextMenu(null);
            }}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "6px 10px",
              background: "none",
              border: "none",
              borderTop: "1px solid rgba(74, 120, 102, 0.14)",
              fontSize: "10.5px",
              fontFamily: "'Courier New', Courier, monospace",
              color: "#1E2A24",
              cursor: "pointer",
            }}
          >
            👁 Hide Angle
          </button>
          <button
            onClick={() => {
              deleteCustomAngle(angleContextMenu.angle.id);
              setAngleContextMenu(null);
            }}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "6px 10px",
              background: "none",
              border: "none",
              borderTop: "1px solid rgba(74, 120, 102, 0.14)",
              fontSize: "10.5px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              color: "#B91C1C",
              cursor: "pointer",
            }}
          >
            🗑 Delete Angle
          </button>
        </div>
      )}
    </div>
  );
};
