import React, { useState, useEffect, useRef, useMemo } from "react";
import { useGridState } from "../store/useGridState";
import { ChartDisplayMode, CustomSeedType, CustomSeedSnapMode } from "../types/gann";
import { useActiveModuleTools } from "../ModuleRegistry";
import { GridBridge } from "../core-bridge/GridBridge";
import { DataDisplayCoordinator } from "../modules/data-display/DataDisplayCoordinator";
import { DisplayTimeframe } from "../modules/data-display/DisplayTypes";
import { SutraScaleModal } from "../modules/sutrascale-vibration/SutraScaleModal";
import { registerSutraScaleModalTrigger } from "../modules/sutrascale-vibration/SutraScaleVibrationModule";
import { GANN_HARMONIC_CATEGORIES } from "../modules/sutrascale-vibration/SutraScaleEngine";
import {
  IMPORTANT_DATE_COLORS,
  ImportantDateCategory,
  XAxisTimeMode,
  computeImportantDateMarkers,
  computeTimeCycleTableSummary,
  SHORT_TERM_RANGE_SPECS,
} from "../modules/time-cycles";
import {
  GENERAL_SHEET_SPECS,
  GeneralSheetType,
  PERMANENT_CHART_PRESETS,
  OVERLAY_PRICE_MULTIPLIERS,
} from "../modules/transparent-overlay";
import {
  MenuBarController,
  TOOLS_SUBSHELF_SPECS,
  ToolsSubShelfId,
} from "../modules/menu-bar";

interface DraftingToolbarProps {
  showGannRay: boolean;
  setShowGannRay: (val: boolean) => void;
  onOpenVaultBackup?: () => void;
  onToggleZenMode?: () => void;
}

export const DraftingToolbar: React.FC<DraftingToolbarProps> = ({
  showGannRay,
  setShowGannRay,
  onOpenVaultBackup,
  onToggleZenMode,
}) => {
  // Granular Isolated Zustand Selectors (DELTA-P0-02 Remediation)
  const zoomAt = useGridState((s) => s.zoomAt);
  const setZoom = useGridState((s) => s.setZoom);
  const resetView = useGridState((s) => s.resetView);
  const jumpToLatest = useGridState((s) => s.jumpToLatest);
  const chartMode = useGridState((s) => s.chartMode);
  const setChartMode = useGridState((s) => s.setChartMode);
  const showPatterns = useGridState((s) => s.showPatterns);
  const setShowPatterns = useGridState((s) => s.setShowPatterns);
  const showVolumeBars = useGridState((s) => s.showVolumeBars);
  const setShowVolumeBars = useGridState((s) => s.setShowVolumeBars);
  const showTopAxis = useGridState((s) => s.showTopAxis);
  const showBottomAxis = useGridState((s) => s.showBottomAxis);
  const showLeftAxis = useGridState((s) => s.showLeftAxis);
  const showRightAxis = useGridState((s) => s.showRightAxis);
  const isAxisTransparent = useGridState((s) => s.isAxisTransparent);
  const showCrosshair = useGridState((s) => s.showCrosshair);
  const toggleTopAxis = useGridState((s) => s.toggleTopAxis);
  const toggleBottomAxis = useGridState((s) => s.toggleBottomAxis);
  const toggleLeftAxis = useGridState((s) => s.toggleLeftAxis);
  const toggleRightAxis = useGridState((s) => s.toggleRightAxis);
  const toggleAxisTransparency = useGridState((s) => s.toggleAxisTransparency);
  const toggleCrosshair = useGridState((s) => s.toggleCrosshair);
  const clearAllData = useGridState((s) => s.clearAllData);
  const lowestSeed = useGridState((s) => s.lowestSeed);
  const highestSeed = useGridState((s) => s.highestSeed);
  const activeSeedTool = useGridState((s) => s.activeSeedTool);
  const setLowestSeed = useGridState((s) => s.setLowestSeed);
  const setHighestSeed = useGridState((s) => s.setHighestSeed);
  const setActiveSeedTool = useGridState((s) => s.setActiveSeedTool);
  const clearManualSeeds = useGridState((s) => s.clearManualSeeds);
  const customSeeds = useGridState((s) => s.customSeeds);
  const activeCustomSeedPick = useGridState((s) => s.activeCustomSeedPick);
  const addCustomSeed = useGridState((s) => s.addCustomSeed);
  const toggleCustomSeedLock = useGridState((s) => s.toggleCustomSeedLock);
  const removeCustomSeed = useGridState((s) => s.removeCustomSeed);
  const setActiveCustomSeedPick = useGridState((s) => s.setActiveCustomSeedPick);
  const undoStack = useGridState((s) => s.undoStack);
  const candles = useGridState((s) => s.candles);
  const hasCandles = useGridState((s) => s.candles.length > 0);
  const autoFitY = useGridState((s) => s.autoFitY);
  const toggleAutoFitY = useGridState((s) => s.toggleAutoFitY);
  const vaultSyncBadge = useGridState((s) => s.vaultSyncBadge);
  const pricePerUnit = useGridState((s) => s.pricePerUnit);
  const customScaleLocked = useGridState((s) => s.customScaleLocked);
  const scaleLockMode = useGridState((s) => s.scaleLockMode);
  const setCustomScale = useGridState((s) => s.setCustomScale);
  const fitViewportToActiveCandles = useGridState((s) => s.fitViewportToActiveCandles);
  const isBaseUnitCardTransparent = useGridState((s) => s.isBaseUnitCardTransparent);
  const toggleBaseUnitCardTransparent = useGridState((s) => s.toggleBaseUnitCardTransparent);
  const isAnglePanelOpen = useGridState((s) => s.isAnglePanelOpen);
  const setAnglePanelOpen = useGridState((s) => s.setAnglePanelOpen);
  const activeToolbarPanel = useGridState((s) => s.activeToolbarPanel);
  const closeAllToolbarPanels = useGridState((s) => s.closeAllToolbarPanels);
  const isAngleDrawMode = useGridState((s) => s.isAngleDrawMode);
  const customAnglesCount = useGridState((s) => s.customAngles.length);
  const xAxisTimeMode = useGridState((s) => s.xAxisTimeMode);
  const setXAxisTimeMode = useGridState((s) => s.setXAxisTimeMode);
  const importantDateToggles = useGridState((s) => s.importantDateToggles);
  const toggleImportantDateCategory = useGridState((s) => s.toggleImportantDateCategory);
  const shortTermRanges = useGridState((s) => s.shortTermRanges);
  const toggleShortTermRange = useGridState((s) => s.toggleShortTermRange);
  const customPinnedDates = useGridState((s) => s.customPinnedDates);
  const addCustomPinnedDate = useGridState((s) => s.addCustomPinnedDate);
  const deleteCustomPinnedDate = useGridState((s) => s.deleteCustomPinnedDate);
  const addCustomPinnedDatesBatch = useGridState((s) => s.addCustomPinnedDatesBatch);
  const clearCustomPinnedDates = useGridState((s) => s.clearCustomPinnedDates);
  const isCustomDatePickMode = useGridState((s) => s.isCustomDatePickMode);
  const setCustomDatePickMode = useGridState((s) => s.setCustomDatePickMode);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const transparentOverlay = useGridState((s) => s.transparentOverlay);
  const updateTransparentOverlay = useGridState((s) => s.updateTransparentOverlay);

  const [pinDateInput, setPinDateInput] = useState("");
  const [pinLabelInput, setPinLabelInput] = useState("");
  const [customDateMode, setCustomDateMode] = useState<"MANUAL" | "FROM_GRAPH">("MANUAL");
  const [multiDateLines, setMultiDateLines] = useState("");
  const [newSeedType, setNewSeedType] = useState<CustomSeedType>("HIGHER_HIGH");
  const [newSeedLabel, setNewSeedLabel] = useState("");
  const [newSeedSnap, setNewSeedSnap] = useState<CustomSeedSnapMode>("CANDLE_HIGH");
  const [newSeedDate, setNewSeedDate] = useState("");
  const [newSeedPrice, setNewSeedPrice] = useState("");
  const [lowestDateInput, setLowestDateInput] = useState("");
  const [lowestPriceInput, setLowestPriceInput] = useState("");
  const [highestDateInput, setHighestDateInput] = useState("");
  const [highestPriceInput, setHighestPriceInput] = useState("");
  const [customScaleInput, setCustomScaleInput] = useState("");
  const [customSquareN, setCustomSquareN] = useState("");
  const [customPermN, setCustomPermN] = useState("");
  const [customOverlayMult, setCustomOverlayMult] = useState("");
  type DropdownMenuKey = "NONE" | "TOOLS" | "OVERLAYS" | "SHEETS" | "TIME_CYCLES" | "SCALING";
  const isSeedModalOpen = activeToolbarPanel === "SEEDS";
  const isSutraScaleModalOpen = activeToolbarPanel === "SUTRASCALE";
  const openMenu: DropdownMenuKey =
    activeToolbarPanel === "TOOLS" ||
    activeToolbarPanel === "OVERLAYS" ||
    activeToolbarPanel === "SHEETS" ||
    activeToolbarPanel === "TIME_CYCLES" ||
    activeToolbarPanel === "SCALING"
      ? activeToolbarPanel
      : "NONE";

  const [activeToolsSubShelf, setActiveToolsSubShelf] = useState<"ALL" | ToolsSubShelfId>("ALL");

  const setOpenMenu = (next: DropdownMenuKey | ((prev: DropdownMenuKey) => DropdownMenuKey)) => {
    const resolved = typeof next === "function" ? next(openMenu) : next;
    MenuBarController.openPanel(resolved);
  };
  const setIsSeedModalOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(isSeedModalOpen) : next;
    MenuBarController.openPanel(resolved ? "SEEDS" : "NONE");
  };
  const setIsSutraScaleModalOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(isSutraScaleModalOpen) : next;
    MenuBarController.openPanel(resolved ? "SUTRASCALE" : "NONE");
  };
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Live Visual Time-Cycle Master Table summary (counts + latest matched date/tag per layer)
  const timeCycleSummary = useMemo(() => {
    if (openMenu !== "TIME_CYCLES" || candles.length === 0) {
      return computeTimeCycleTableSummary([]);
    }
    const markers = computeImportantDateMarkers({
      candles,
      lowestSeed,
      highestSeed,
      toggles: {
        SHORT_TERM: true,
        SEASONAL: true,
        INTERMEDIATE_SEASONAL: true,
        ANNIVERSARY: true,
        LONG_DURATION: true,
        CUSTOM_PINNED: true,
      },
      customPinnedDates,
      timePerUnit,
      activeSymbol: DataDisplayCoordinator.getState().activeSymbol,
    });
    return computeTimeCycleTableSummary(markers);
  }, [openMenu, candles, lowestSeed, highestSeed, customPinnedDates, timePerUnit]);

  // Centralized outside-click & Escape dismissal managed by MenuBarController
  useEffect(() => {
    return MenuBarController.attachDismissListeners(menuContainerRef);
  }, []);

  // Dynamic Modular Plugin Tools partitioned cleanly into Overlays vs Tools
  const moduleTools = useActiveModuleTools();
  const OVERLAY_TOOL_IDS = new Set([
    "toggle-genesis-nodes",
    "toggle-gann-swings-v2",
    "toggle-gann-octaves",
  ]);
  const HIDDEN_DUPLICATE_TOOL_IDS = new Set([
    "trigger-sutrascale-verifier",
    "tool-toggle-timeframe",
  ]);
  const overlayModuleTools = moduleTools.filter((t) => OVERLAY_TOOL_IDS.has(t.id));
  const actionModuleTools = moduleTools.filter(
    (t) => !OVERLAY_TOOL_IDS.has(t.id) && !HIDDEN_DUPLICATE_TOOL_IDS.has(t.id)
  );

  // Count active visual overlays for quick badge readout
  const activeOverlayCount =
    (showPatterns ? 1 : 0) +
    (showVolumeBars ? 1 : 0) +
    (showGannRay ? 1 : 0) +
    overlayModuleTools.filter((t) => (t.isActive ? t.isActive(GridBridge) : false)).length;

  const activeTimeCyclesCount = Object.values(importantDateToggles).filter(Boolean).length;
  const lockedSeedCount =
    (lowestSeed ? 1 : 0) +
    (highestSeed ? 1 : 0) +
    customSeeds.filter((cs) => cs.locked).length;

  const [coordinatorState, setCoordinatorState] = useState(DataDisplayCoordinator.getState());

  useEffect(() => {
    return DataDisplayCoordinator.subscribe((s) => setCoordinatorState({ ...s }));
  }, []);

  useEffect(() => {
    return registerSutraScaleModalTrigger(() => setIsSutraScaleModalOpen(true));
  }, []);

  const [isVaultLoading, setIsVaultLoading] = useState(false);

  const handleZoomIn = () => {
    const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    zoomAt(center.x, center.y, 1.25);
  };

  const handleZoomOut = () => {
    const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    zoomAt(center.x, center.y, 0.8);
  };

  const modes: { id: ChartDisplayMode; label: string; icon: string }[] = [
    { id: "HYBRID_CANDLE_SWING", label: "Hybrid (Candle + Swing)", icon: "⚡" },
    { id: "CANDLESTICK", label: "Candlesticks", icon: "🕯️" },
    { id: "OHLC_BAR", label: "OHLC Bars", icon: "📊" },
    { id: "SWING_STEP", label: "Swing Steps", icon: "📐" },
  ];

  return (
    <div
      id="gann-drafting-toolbar"
      style={{
        position: "absolute",
        top: showTopAxis ? 34 : 8,
        left: showLeftAxis ? 90 : 10,
        maxWidth: `calc(100vw - ${(showLeftAxis ? 90 : 10) + (showRightAxis ? 96 : 16) + 368}px)`,
        display: "flex",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "5px",
        backgroundColor: "rgba(247, 246, 240, 0.96)",
        border: "1px solid rgba(74, 120, 102, 0.50)",
        borderRadius: 4,
        padding: "4px 8px",
        boxShadow: "0 3px 12px rgba(0, 0, 0, 0.10)",
        fontFamily: "'Courier New', Courier, monospace",
        zIndex: 120,
        transition: "top 0.2s ease, left 0.2s ease",
      }}
    >
      {/* Compact Brand Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          paddingRight: "6px",
          borderRight: "1px solid rgba(74, 120, 102, 0.30)",
        }}
      >
        <span
          style={{
            fontWeight: "bold",
            color: "#1E332A",
            fontSize: "11px",
            letterSpacing: "0.4px",
            whiteSpace: "nowrap",
          }}
        >
          K&E 8×8
        </span>
      </div>

      {/* Vault Instrument & Timeframe Multi-Series Selector */}
      <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
        <select
          value={coordinatorState.activeSymbol}
          onChange={async (e) => {
            const sym = e.target.value;
            if (sym) {
              setIsVaultLoading(true);
              try {
                await DataDisplayCoordinator.setSeries(sym);
              } finally {
                setIsVaultLoading(false);
              }
            }
          }}
          style={{
            maxWidth: "185px",
            padding: "3px 6px",
            fontSize: "10.5px",
            fontFamily: "'Courier New', Courier, monospace",
            fontWeight: "bold",
            backgroundColor: "#FFFFFF",
            color: "#1B5E20",
            border: "1px solid rgba(74, 120, 102, 0.60)",
            borderRadius: 3,
            cursor: "pointer",
            outline: "none",
          }}
          title="Select active financial series from master DuckDB vault (NSE Index, MCX Energy, MCX Base Metals; Bullion excluded)"
        >
          {coordinatorState.availableSeries.length > 0 ? (
            coordinatorState.availableSeries.map((s) => (
              <option key={s.seriesId || s.symbol} value={s.symbol}>
                📈 {s.symbol} [{s.exchange} • {s.assetClass}] ({s.rowCount.toLocaleString()} bars)
              </option>
            ))
          ) : (
            <option value="NIFTY 50">📈 NIFTY 50 [NSE • INDEX]</option>
          )}
        </select>

        {/* Timeframe Buttons (1D, 1W, 1M, 15m, 5m, 1m) */}
        <div style={{ display: "flex", alignItems: "center", gap: "2px" }}>
          {(["1D", "1W", "1M", "15m", "5m", "1m"] as DisplayTimeframe[]).map((tf) => {
            const isActive = coordinatorState.activeTimeframe === tf;
            return (
              <button
                key={tf}
                onClick={() => DataDisplayCoordinator.setTimeframe(tf)}
                style={{
                  ...buttonStyle,
                  padding: "3px 6px",
                  fontSize: "10px",
                  backgroundColor: isActive ? "#1B5E20" : "#FFFFFF",
                  color: isActive ? "#FFFFFF" : "#2C3E35",
                  borderColor: isActive ? "#0D3311" : "rgba(74, 120, 102, 0.40)",
                  fontWeight: isActive ? "bold" : "normal",
                }}
                title={`Aggregate active series to ${tf} timeframe`}
              >
                {tf}
              </button>
            );
          })}
        </div>

        {/* Live Active Series Metadata Badge */}
        {coordinatorState.metadata && (
          <div
            style={{
              fontSize: "10px",
              color: "#1B5E20",
              backgroundColor: "#E8F5E9",
              padding: "3px 7px",
              borderRadius: 3,
              border: "1px solid rgba(46, 125, 50, 0.30)",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              whiteSpace: "nowrap",
            }}
            title={`${coordinatorState.metadata.symbol} on ${coordinatorState.metadata.timeframe} timeframe (${coordinatorState.metadata.startDate} to ${coordinatorState.metadata.endDate})`}
          >
            <span style={{ display: "inline-block", width: 6, height: 6, borderRadius: "50%", backgroundColor: "#2E7D32" }} />
            <span>
              <strong>{coordinatorState.metadata.symbol}</strong> ({coordinatorState.metadata.totalBars.toLocaleString()} bars)
            </span>
          </div>
        )}

        {/* Subtle Live Vault Sync Status Badge */}
        {vaultSyncBadge.visible && (
          <div
            style={{
              fontSize: "10px",
              color: "#1B5E20",
              backgroundColor: "#D7ECD9",
              padding: "3px 8px",
              borderRadius: 3,
              border: "1px solid #2E7D32",
              display: "flex",
              alignItems: "center",
              gap: "5px",
              fontWeight: "bold",
              boxShadow: "0 1px 4px rgba(46, 125, 50, 0.25)",
            }}
            title="DuckDB master vault detected new dropped data and updated the active chart automatically."
          >
            <span style={{ fontSize: "11px" }}>⚡</span>
            <span>{vaultSyncBadge.text}</span>
          </div>
        )}
      </div>

      <div style={dividerStyle} />

      {/* SEPARATE DEDICATED SECTIONS: [🛠 Tools ▾] & [🗂 Overlays ▾] for Easy Calling */}
      <div
        ref={menuContainerRef}
        style={{ position: "relative", display: "flex", alignItems: "center", gap: "6px" }}
      >
        {/* 1. DEDICATED TOOLS SECTION */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              setOpenMenu((prev) => (prev === "TOOLS" ? "NONE" : "TOOLS"));
            }}
            style={{
              ...buttonStyle,
              padding: "4px 10px",
              backgroundColor:
                isAngleDrawMode || activeSeedTool !== "NONE"
                  ? "#FEE2E2"
                  : openMenu === "TOOLS"
                  ? "#E8F5E9"
                  : "#FFFFFF",
              borderColor:
                isAngleDrawMode || activeSeedTool !== "NONE"
                  ? "#DC2626"
                  : openMenu === "TOOLS"
                  ? "#2E7D32"
                  : "rgba(74, 120, 102, 0.55)",
              color:
                isAngleDrawMode || activeSeedTool !== "NONE"
                  ? "#991B1B"
                  : "#1B5E20",
              fontWeight: "bold",
            }}
            title="Open Tools Menu: Gann Angles (8*1–1*8), SutraScale Verifier, Manual Seeds, Crosshair & Scaler"
          >
            🛠 Tools
            {customAnglesCount > 0 ? ` (${customAnglesCount})` : ""}
            {isAngleDrawMode ? " ●" : ""} ▾
          </button>

          {openMenu === "TOOLS" && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: "6px",
                width: "296px",
                backgroundColor: "#FAF9F5",
                border: "1.5px solid #2E7D32",
                borderRadius: "6px",
                padding: "8px",
                boxShadow: "0 8px 24px rgba(30, 42, 36, 0.20)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              {/* Tier 2 Draw-Down Sub-Shelf Filter: All | Drawing & Anchor | SutraScale | Analysis */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "0.7fr 1.25fr 1fr 1fr",
                  gap: "3px",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.24)",
                  paddingBottom: "6px",
                }}
              >
                <button
                  onClick={() => setActiveToolsSubShelf("ALL")}
                  title="Show all 3 tool groups at once"
                  style={{
                    ...buttonStyle,
                    padding: "4px 3px",
                    fontSize: "8.5px",
                    justifyContent: "center",
                    backgroundColor: activeToolsSubShelf === "ALL" ? "#1B5E20" : "#FFFFFF",
                    borderColor: activeToolsSubShelf === "ALL" ? "#1B5E20" : "rgba(74, 120, 102, 0.35)",
                    color: activeToolsSubShelf === "ALL" ? "#FFFFFF" : "#1E2A24",
                    fontWeight: activeToolsSubShelf === "ALL" ? "bold" : "normal",
                    whiteSpace: "nowrap",
                  }}
                >
                  All
                </button>
                {TOOLS_SUBSHELF_SPECS.map((sub) => {
                  const isSubActive = activeToolsSubShelf === sub.id;
                  return (
                    <button
                      key={sub.id}
                      onClick={() => setActiveToolsSubShelf(sub.id)}
                      title={sub.desc}
                      style={{
                        ...buttonStyle,
                        padding: "4px 3px",
                        fontSize: "8.5px",
                        justifyContent: "center",
                        backgroundColor: isSubActive ? "#1B5E20" : "#FFFFFF",
                        borderColor: isSubActive ? "#1B5E20" : "rgba(74, 120, 102, 0.35)",
                        color: isSubActive ? "#FFFFFF" : "#1E2A24",
                        fontWeight: isSubActive ? "bold" : "normal",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>

              {/* Sub-Shelf (a): Drawing & Anchor Tools */}
              {(activeToolsSubShelf === "ALL" || activeToolsSubShelf === "DRAWING_ANCHOR") && (
                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#2E7D32", letterSpacing: "0.4px", textTransform: "uppercase" }}>
                    (a) Drawing &amp; Anchor Tools
                  </div>
                  <button
                    onClick={() => {
                      setAnglePanelOpen(!isAnglePanelOpen);
                    }}
                    style={{
                      ...buttonStyle,
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "6px 8px",
                      backgroundColor: isAngleDrawMode ? "#FEE2E2" : isAnglePanelOpen ? "#E8F5E9" : "#FFFFFF",
                      borderColor: isAngleDrawMode ? "#DC2626" : isAnglePanelOpen ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                      color: isAngleDrawMode ? "#991B1B" : "#1E2A24",
                      fontWeight: "bold",
                    }}
                  >
                    <span>📐 Gann Angles (8*1 – 1*8)</span>
                    <span style={{ fontSize: "9.5px", opacity: 0.85 }}>
                      {isAngleDrawMode ? "ARMED" : customAnglesCount > 0 ? `${customAnglesCount} drawn` : isAnglePanelOpen ? "Open" : "Off"}
                    </span>
                  </button>

                  <button
                    onClick={() => MenuBarController.openPanel("SEEDS")}
                    style={{
                      ...buttonStyle,
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "6px 8px",
                      backgroundColor: activeSeedTool !== "NONE" || activeCustomSeedPick ? "#FFF8E1" : lockedSeedCount > 0 ? "#E8F5E9" : "#FFFFFF",
                      borderColor: activeSeedTool !== "NONE" || activeCustomSeedPick ? "#FFA000" : lockedSeedCount > 0 ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                      color: activeSeedTool !== "NONE" || activeCustomSeedPick ? "#B78103" : "#1E2A24",
                      fontWeight: "bold",
                    }}
                  >
                    <span>🌱 Manual Seeds (Time + Price)</span>
                    <span style={{ fontSize: "9.5px", opacity: 0.85 }}>
                      {activeSeedTool !== "NONE" || activeCustomSeedPick
                        ? "Picking..."
                        : lockedSeedCount > 0
                        ? `${lockedSeedCount} Locked`
                        : "None"}
                    </span>
                  </button>

                  <button
                    onClick={() => toggleCrosshair()}
                    style={{
                      ...buttonStyle,
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "6px 8px",
                      backgroundColor: showCrosshair ? "#E0F2F1" : "#FFFFFF",
                      borderColor: showCrosshair ? "#00796B" : "rgba(74, 120, 102, 0.35)",
                      color: showCrosshair ? "#004D40" : "#555",
                      fontWeight: showCrosshair ? "bold" : "normal",
                    }}
                  >
                    <span>🎯 Precision Crosshair</span>
                    <span style={{ fontSize: "9.5px" }}>{showCrosshair ? "ON" : "OFF"}</span>
                  </button>
                </div>
              )}

              {/* Sub-Shelf (b): SutraScale */}
              {(activeToolsSubShelf === "ALL" || activeToolsSubShelf === "SUTRASCALE") && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                    borderTop: activeToolsSubShelf === "ALL" ? "1px solid rgba(74, 120, 102, 0.22)" : "none",
                    paddingTop: activeToolsSubShelf === "ALL" ? "6px" : "0px",
                  }}
                >
                  <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#00695C", letterSpacing: "0.4px", textTransform: "uppercase" }}>
                    (b) SutraScale
                  </div>
                  <button
                    onClick={() => MenuBarController.openPanel("SUTRASCALE")}
                    style={{
                      ...buttonStyle,
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "6px 8px",
                      backgroundColor: scaleLockMode === "VIBRATION_LOCKED" ? "#E0F2F1" : "#E8F5E9",
                      borderColor: scaleLockMode === "VIBRATION_LOCKED" ? "#00796B" : "#2E7D32",
                      color: scaleLockMode === "VIBRATION_LOCKED" ? "#004D40" : "#1B5E20",
                      fontWeight: "bold",
                    }}
                  >
                    <span>⚡ SutraScale Verifier</span>
                    <span style={{ fontSize: "9.5px" }}>
                      {scaleLockMode === "VIBRATION_LOCKED" ? "LOCKED" : "Open"}
                    </span>
                  </button>
                  <div style={{ fontSize: "8.5px", color: "#546E7A", lineHeight: 1.35, padding: "2px 2px" }}>
                    Active Scale: <strong>₹{Number(pricePerUnit.toFixed(4))}/sq</strong> ({scaleLockMode}). Indian markets only (gold/silver/bullion excluded).
                  </div>
                </div>
              )}

              {/* Sub-Shelf (c): Analysis Tools */}
              {(activeToolsSubShelf === "ALL" || activeToolsSubShelf === "ANALYSIS") && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                    borderTop: activeToolsSubShelf === "ALL" ? "1px solid rgba(74, 120, 102, 0.22)" : "none",
                    paddingTop: activeToolsSubShelf === "ALL" ? "6px" : "0px",
                  }}
                >
                  <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#37474F", letterSpacing: "0.4px", textTransform: "uppercase" }}>
                    (c) Analysis Tools
                  </div>
                  {actionModuleTools.length > 0 ? (
                    actionModuleTools.map((tool) => {
                      const isActive = tool.isActive ? tool.isActive(GridBridge) : false;
                      return (
                        <button
                          key={`${tool.moduleId}-${tool.id}`}
                          onClick={() => {
                            tool.onClick(GridBridge);
                            MenuBarController.closeAll();
                          }}
                          style={{
                            ...buttonStyle,
                            width: "100%",
                            justifyContent: "space-between",
                            padding: "6px 8px",
                            backgroundColor: isActive ? "#E8F5E9" : "#FFFFFF",
                            borderColor: isActive ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                            color: isActive ? "#1B5E20" : "#2C3E35",
                            fontWeight: isActive ? "bold" : "normal",
                          }}
                          title={tool.title || tool.label}
                        >
                          <span>
                            {tool.icon && <span style={{ marginRight: 5 }}>{tool.icon}</span>}
                            {tool.label}
                          </span>
                          <span style={{ fontSize: "9px", opacity: 0.7 }}>Run</span>
                        </button>
                      );
                    })
                  ) : (
                    <div style={{ fontSize: "9px", color: "#64748B", padding: "4px 2px" }}>
                      No additional analysis plugins active.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Compact Top-Bar Manual Seeds Quick Button (reflects locked primary + custom seeds) */}
        <button
          onClick={() => {
            setOpenMenu("NONE");
            setIsSeedModalOpen((prev) => !prev);
          }}
          style={{
            ...buttonStyle,
            padding: "4px 8px",
            fontWeight: "bold",
            backgroundColor:
              activeSeedTool !== "NONE" || activeCustomSeedPick
                ? "#FFF8E1"
                : isSeedModalOpen || lockedSeedCount > 0
                ? "#E8F5E9"
                : "#FFFFFF",
            borderColor:
              activeSeedTool !== "NONE" || activeCustomSeedPick
                ? "#FFA000"
                : isSeedModalOpen || lockedSeedCount > 0
                ? "#2E7D32"
                : "rgba(74, 120, 102, 0.50)",
            color:
              activeSeedTool !== "NONE" || activeCustomSeedPick
                ? "#B78103"
                : "#1B5E20",
          }}
          title="Manual Seeds (Primary Lowest/Highest + Custom Higher High / Lower Low / Custom Seeds)"
        >
          Seeds{lockedSeedCount > 0 ? ` (${lockedSeedCount})` : ""} ▾
        </button>

        {/* Compact Transactional Undo Button (Ctrl+Z) — completely removes the last change */}
        <button
          disabled={undoStack.length === 0}
          onClick={() => MenuBarController.executeUndo()}
          style={{
            ...buttonStyle,
            padding: "4px 7px",
            fontWeight: "bold",
            backgroundColor: undoStack.length > 0 ? "#FFFBEB" : "#F5F5F4",
            borderColor: undoStack.length > 0 ? "#D97706" : "rgba(74, 120, 102, 0.28)",
            color: undoStack.length > 0 ? "#92400E" : "#9CA3AF",
            cursor: undoStack.length > 0 ? "pointer" : "not-allowed",
          }}
          title={
            undoStack.length > 0
              ? `Undo last change (${undoStack[undoStack.length - 1].label}) — Ctrl+Z`
              : "Nothing to undo (Ctrl+Z)"
          }
        >
          ↩ Undo{undoStack.length > 0 ? ` (${undoStack.length})` : ""}
        </button>

        {/* 2. DEDICATED OVERLAYS SECTION */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              setOpenMenu((prev) => (prev === "OVERLAYS" ? "NONE" : "OVERLAYS"));
            }}
            style={{
              ...buttonStyle,
              padding: "4px 10px",
              backgroundColor: openMenu === "OVERLAYS" ? "#E8F5E9" : "#FFFFFF",
              borderColor: openMenu === "OVERLAYS" ? "#2E7D32" : "rgba(74, 120, 102, 0.55)",
              color: "#1B5E20",
              fontWeight: "bold",
            }}
            title="Open Overlays Menu: Chart Mode, Patterns, Volume, 1x1 Ray, Genesis Nodes, 3-Day Swings, Octave Levels & Axis Rulers"
          >
            🗂 Overlays ({activeOverlayCount}) ▾
          </button>

          {openMenu === "OVERLAYS" && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: "6px",
                width: "312px",
                maxHeight: "calc(100vh - 110px)",
                overflowY: "auto",
                backgroundColor: "#FAF9F5",
                border: "1.5px solid #2E7D32",
                borderRadius: "6px",
                padding: "9px",
                boxShadow: "0 8px 24px rgba(30, 42, 36, 0.20)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                gap: "7px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              {/* Sub-group A: Chart Display Style */}
              <div
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                }}
              >
                CHART DISPLAY MODE
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
                {modes.map((m) => {
                  const isActive = chartMode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setChartMode(m.id)}
                      style={{
                        ...buttonStyle,
                        padding: "4px 6px",
                        fontSize: "9.5px",
                        justifyContent: "flex-start",
                        backgroundColor: isActive ? "#2E7D32" : "#FFFFFF",
                        color: isActive ? "#FFFFFF" : "#2C3E35",
                        fontWeight: isActive ? "bold" : "normal",
                        borderColor: isActive ? "#1B5E20" : "rgba(74, 120, 102, 0.35)",
                      }}
                    >
                      <span style={{ marginRight: 4 }}>{m.icon}</span>
                      {m.id === "HYBRID_CANDLE_SWING" ? "Hybrid" : m.label}
                    </button>
                  );
                })}
              </div>

              {/* Sub-group B: Visual Price & Gann Overlays */}
              <div
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "2px",
                }}
              >
                GANN & CHART OVERLAYS
              </div>

              <button
                onClick={() => setShowPatterns(!showPatterns)}
                style={{
                  ...buttonStyle,
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "5px 8px",
                  backgroundColor: showPatterns ? "#E8F5E9" : "#FFFFFF",
                  borderColor: showPatterns ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                  color: showPatterns ? "#1B5E20" : "#555",
                  fontWeight: showPatterns ? "bold" : "normal",
                }}
              >
                <span>🕯️ Candlestick Patterns</span>
                <span>{showPatterns ? "✓ ON" : "OFF"}</span>
              </button>

              <button
                onClick={() => setShowVolumeBars(!showVolumeBars)}
                style={{
                  ...buttonStyle,
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "5px 8px",
                  backgroundColor: showVolumeBars ? "#E8F5E9" : "#FFFFFF",
                  borderColor: showVolumeBars ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                  color: showVolumeBars ? "#1B5E20" : "#555",
                  fontWeight: showVolumeBars ? "bold" : "normal",
                }}
              >
                <span>📊 Volume Histogram</span>
                <span>{showVolumeBars ? "✓ ON" : "OFF"}</span>
              </button>

              <button
                onClick={() => setShowGannRay(!showGannRay)}
                style={{
                  ...buttonStyle,
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "5px 8px",
                  backgroundColor: showGannRay ? "#FBE9E7" : "#FFFFFF",
                  borderColor: showGannRay ? "#D84315" : "rgba(74, 120, 102, 0.35)",
                  color: showGannRay ? "#BF360C" : "#555",
                  fontWeight: showGannRay ? "bold" : "normal",
                }}
              >
                <span>📏 Origin 1×1 (45°) Ray</span>
                <span>{showGannRay ? "✓ ON" : "OFF"}</span>
              </button>

              {/* Modular Gann Visual Overlays (Genesis Nodes, 3-Day Swings, Octave Levels) */}
              {overlayModuleTools.map((tool) => {
                const isActive = tool.isActive ? tool.isActive(GridBridge) : false;
                return (
                  <button
                    key={`${tool.moduleId}-${tool.id}`}
                    onClick={() => tool.onClick(GridBridge)}
                    style={{
                      ...buttonStyle,
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "5px 8px",
                      backgroundColor: isActive ? "#E8F5E9" : "#FFFFFF",
                      borderColor: isActive ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                      color: isActive ? "#1B5E20" : "#555",
                      fontWeight: isActive ? "bold" : "normal",
                    }}
                    title={tool.title || tool.label}
                  >
                    <span>
                      {tool.icon && <span style={{ marginRight: 5 }}>{tool.icon}</span>}
                      {tool.label}
                    </span>
                    <span>{isActive ? "✓ ON" : "OFF"}</span>
                  </button>
                );
              })}

              {/* Sub-group C: Four-Sided Axis Rulers */}
              <div
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "2px",
                }}
              >
                AXIS RULERS
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px" }}>
                <button
                  onClick={toggleTopAxis}
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    backgroundColor: showTopAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showTopAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showTopAxis ? "#1B5E20" : "#777",
                    fontWeight: showTopAxis ? "bold" : "normal",
                  }}
                >
                  Top
                </button>
                <button
                  onClick={toggleBottomAxis}
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    backgroundColor: showBottomAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showBottomAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showBottomAxis ? "#1B5E20" : "#777",
                    fontWeight: showBottomAxis ? "bold" : "normal",
                  }}
                >
                  Btm
                </button>
                <button
                  onClick={toggleLeftAxis}
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    backgroundColor: showLeftAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showLeftAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showLeftAxis ? "#1B5E20" : "#777",
                    fontWeight: showLeftAxis ? "bold" : "normal",
                  }}
                >
                  Left
                </button>
                <button
                  onClick={toggleRightAxis}
                  style={{
                    ...buttonStyle,
                    padding: "4px 4px",
                    fontSize: "9.5px",
                    justifyContent: "center",
                    backgroundColor: showRightAxis ? "#E8F5E9" : "#FFFFFF",
                    borderColor: showRightAxis ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: showRightAxis ? "#1B5E20" : "#777",
                    fontWeight: showRightAxis ? "bold" : "normal",
                  }}
                >
                  Right
                </button>
              </div>
              <button
                onClick={toggleAxisTransparency}
                style={{
                  ...buttonStyle,
                  width: "100%",
                  justifyContent: "space-between",
                  padding: "4px 8px",
                  fontSize: "9.5px",
                  backgroundColor: isAxisTransparent ? "#E8F5E9" : "#FFFFFF",
                  borderColor: isAxisTransparent ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                  color: isAxisTransparent ? "#1B5E20" : "#555",
                  fontWeight: isAxisTransparent ? "bold" : "normal",
                }}
              >
                <span>{isAxisTransparent ? "🌓 Transparent Axes" : "🌔 Solid Axes"}</span>
                <span>Toggle</span>
              </button>

            </div>
          )}
        </div>

        {/* 2.5. DEDICATED TRANSPARENT OVERLAY SHEET MENU */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              setOpenMenu((prev) => (prev === "SHEETS" ? "NONE" : "SHEETS"));
            }}
            style={{
              ...buttonStyle,
              padding: "4px 8px",
              whiteSpace: "nowrap",
              backgroundColor:
                openMenu === "SHEETS"
                  ? "#E0F2F1"
                  : transparentOverlay.enabled
                  ? "#CCFBF1"
                  : "#FFFFFF",
              borderColor:
                openMenu === "SHEETS" || transparentOverlay.enabled
                  ? "#0F766E"
                  : "rgba(74, 120, 102, 0.55)",
              color: "#0F766E",
              fontWeight: "bold",
            }}
            title="Open Transparent Overlay Sheet Menu: General (Sq 52/90/144/Circle 360), Custom Sheets, Price-Unit Multiplier, 1/16ths & Opacity"
          >
            🪟 Transparent Sheet Overlay{transparentOverlay.enabled ? " (1)" : ""} ▾
          </button>

          {openMenu === "SHEETS" && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: "6px",
                width: "264px",
                backgroundColor: "#FAF9F5",
                border: "1.5px solid #0F766E",
                borderRadius: "6px",
                padding: "9px",
                boxShadow: "0 8px 24px rgba(30, 42, 36, 0.22)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              <div
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#0F766E",
                  borderBottom: "1px solid rgba(15, 118, 110, 0.25)",
                  paddingBottom: "3px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>GENERAL OVERLAY SHEETS</span>
                <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                  {transparentOverlay.enabled
                    ? transparentOverlay.mode === "PERMANENT"
                      ? `Perm ${transparentOverlay.permanentSize}×${transparentOverlay.permanentSize}`
                      : GENERAL_SHEET_SPECS[transparentOverlay.generalType].shortLabel
                    : "OFF"}
                </span>
              </div>

              {(["SQ52", "SQ90", "SQ144", "CIRCLE360"] as GeneralSheetType[]).map((st) => {
                const spec = GENERAL_SHEET_SPECS[st];
                const isActive =
                  transparentOverlay.enabled &&
                  transparentOverlay.mode === "GENERAL" &&
                  transparentOverlay.generalType === st;
                return (
                  <button
                    key={st}
                    onClick={() => {
                      if (isActive) {
                        updateTransparentOverlay({ enabled: false });
                      } else {
                        updateTransparentOverlay({
                          enabled: true,
                          mode: "GENERAL",
                          generalType: st,
                        });
                      }
                    }}
                    title={spec.desc}
                    style={{
                      ...buttonStyle,
                      display: "flex",
                      alignItems: "center",
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "6px 10px",
                      fontSize: "10px",
                      backgroundColor: isActive ? "#0F766E" : "#FFFFFF",
                      color: isActive ? "#FFFFFF" : "#1E2A24",
                      borderColor: isActive ? "#0F766E" : "rgba(15, 118, 110, 0.35)",
                      fontWeight: isActive ? "bold" : "normal",
                    }}
                  >
                    <span>{spec.label}</span>
                    <span style={{ fontSize: "9px", opacity: isActive ? 1 : 0.72 }}>
                      {isActive ? "✓ ON" : st === "CIRCLE360" ? "360°" : `${spec.units}×${spec.units}`}
                    </span>
                  </button>
                );
              })}

              {/* PERMANENT CHART (N×N): 8, 9, 10, 12, 16, 19 (361), Custom */}
              <div
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#1D4ED8",
                  borderBottom: "1px solid rgba(29, 78, 216, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "4px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>PERMANENT CHART (N×N)</span>
                <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                  {transparentOverlay.enabled && transparentOverlay.mode === "PERMANENT"
                    ? `${transparentOverlay.permanentSize}² = ${transparentOverlay.permanentSize * transparentOverlay.permanentSize}`
                    : "8–19 / Custom"}
                </span>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px" }}>
                {PERMANENT_CHART_PRESETS.map((n) => {
                  const isActive =
                    transparentOverlay.enabled &&
                    transparentOverlay.mode === "PERMANENT" &&
                    transparentOverlay.permanentSize === n;
                  return (
                    <button
                      key={n}
                      onClick={() => {
                        if (isActive) {
                          updateTransparentOverlay({ enabled: false });
                        } else {
                          updateTransparentOverlay({
                            enabled: true,
                            mode: "PERMANENT",
                            permanentSize: n,
                          });
                        }
                      }}
                      title={`Permanent Chart ${n}×${n} = ${n * n}`}
                      style={{
                        ...buttonStyle,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "5px 6px",
                        fontSize: "9.5px",
                        backgroundColor: isActive ? "#1D4ED8" : "#FFFFFF",
                        color: isActive ? "#FFFFFF" : "#1E2A24",
                        borderColor: isActive ? "#1D4ED8" : "rgba(29, 78, 216, 0.35)",
                        fontWeight: isActive ? "bold" : "normal",
                      }}
                    >
                      <span>{n}</span>
                      <span style={{ fontSize: "8px", opacity: isActive ? 1 : 0.72 }}>
                        {n * n}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Permanent Chart N×N Input */}
              <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                <input
                  type="number"
                  min={4}
                  max={500}
                  step={1}
                  placeholder="Custom N (e.g. 24)"
                  value={customPermN}
                  onChange={(e) => setCustomPermN(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const val = parseInt(customPermN, 10);
                      if (Number.isFinite(val) && val >= 4) {
                        updateTransparentOverlay({
                          enabled: true,
                          mode: "PERMANENT",
                          permanentSize: val,
                          priceMultiplier: 1,
                        });
                        setCustomPermN("");
                      }
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: "3px 6px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    border: "1px solid rgba(29, 78, 216, 0.45)",
                    borderRadius: "3px",
                  }}
                />
                <button
                  onClick={() => {
                    const val = parseInt(customPermN, 10);
                    if (Number.isFinite(val) && val >= 4) {
                      updateTransparentOverlay({
                        enabled: true,
                        mode: "PERMANENT",
                        permanentSize: val,
                        priceMultiplier: 1,
                      });
                      setCustomPermN("");
                    }
                  }}
                  style={{
                    ...buttonStyle,
                    padding: "3px 8px",
                    fontSize: "9px",
                    backgroundColor: "#EFF6FF",
                    borderColor: "#1D4ED8",
                    color: "#1D4ED8",
                    fontWeight: "bold",
                  }}
                >
                  Custom
                </button>
              </div>

              {/* Script-Adaptive Price-Unit Multiplier (N × ₹/sq × Multiplier) */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "3px",
                  paddingTop: "4px",
                  borderTop: "1px solid rgba(15, 118, 110, 0.20)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "8.5px",
                    color: "#37474F",
                  }}
                >
                  <span style={{ fontWeight: "bold" }}>Price Multiplier:</span>
                  <span style={{ fontWeight: "bold", color: "#0F766E" }}>
                    ×{transparentOverlay.priceMultiplier} (₹{Math.round(pricePerUnit * transparentOverlay.priceMultiplier * 10000) / 10000}/sq)
                  </span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "3px", alignItems: "center" }}>
                  {OVERLAY_PRICE_MULTIPLIERS.map((m) => {
                    const isActive = Math.abs(transparentOverlay.priceMultiplier - m) < 0.0001;
                    return (
                      <button
                        key={m}
                        onClick={() => updateTransparentOverlay({ priceMultiplier: m })}
                        style={{
                          ...buttonStyle,
                          padding: "2px 4px",
                          fontSize: "8.5px",
                          backgroundColor: isActive ? "#0F766E" : "#FFFFFF",
                          color: isActive ? "#FFFFFF" : "#1E2A24",
                          borderColor: isActive ? "#0F766E" : "rgba(15, 118, 110, 0.35)",
                          fontWeight: isActive ? "bold" : "normal",
                        }}
                      >
                        {m}x
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    step="any"
                    min={0.01}
                    placeholder="Custom"
                    value={customOverlayMult}
                    onChange={(e) => setCustomOverlayMult(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const v = parseFloat(customOverlayMult);
                        if (Number.isFinite(v) && v > 0) {
                          updateTransparentOverlay({ priceMultiplier: v });
                          setCustomOverlayMult("");
                        }
                      }
                    }}
                    onBlur={() => {
                      const v = parseFloat(customOverlayMult);
                      if (Number.isFinite(v) && v > 0) {
                        updateTransparentOverlay({ priceMultiplier: v });
                        setCustomOverlayMult("");
                      }
                    }}
                    style={{
                      width: "46px",
                      padding: "1px 3px",
                      fontSize: "8.5px",
                      fontFamily: "'Courier New', Courier, monospace",
                      border: "1px solid rgba(15, 118, 110, 0.45)",
                      borderRadius: "3px",
                    }}
                    title="Custom Price-Unit Multiplier (Enter)"
                  />
                </div>
              </div>

              {/* Compact W.D. Gann Edge-to-Edge Tiling Row: Time [1x 2x 3x] | Price [1x 2x 3x] */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "4px",
                  paddingTop: "4px",
                  borderTop: "1px solid rgba(15, 118, 110, 0.18)",
                  fontSize: "8.5px",
                  color: "#37474F",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "2px" }}>
                  <span style={{ fontWeight: "bold", marginRight: "1px" }}>Time:</span>
                  {([1, 2, 3] as const).map((r) => {
                    const active = (transparentOverlay.timeRepeat ?? 1) === r;
                    return (
                      <button
                        key={`t-${r}`}
                        onClick={() => updateTransparentOverlay({ timeRepeat: r })}
                        title={`Extend overlay ${r}x East in Time (edge-to-edge identical squares)`}
                        style={{
                          ...buttonStyle,
                          padding: "1.5px 4px",
                          fontSize: "8.5px",
                          backgroundColor: active ? "#0F766E" : "#FFFFFF",
                          color: active ? "#FFFFFF" : "#1E2A24",
                          borderColor: active ? "#0F766E" : "rgba(15, 118, 110, 0.35)",
                          fontWeight: active ? "bold" : "normal",
                        }}
                      >
                        {r}x
                      </button>
                    );
                  })}
                </div>
                <span style={{ color: "rgba(74, 120, 102, 0.45)" }}>|</span>
                <div style={{ display: "flex", alignItems: "center", gap: "2px" }}>
                  <span style={{ fontWeight: "bold", marginRight: "1px" }}>Price:</span>
                  {([1, 2, 3] as const).map((r) => {
                    const active = (transparentOverlay.priceRepeat ?? 1) === r;
                    return (
                      <button
                        key={`p-${r}`}
                        onClick={() => updateTransparentOverlay({ priceRepeat: r })}
                        title={`Extend overlay ${r}x North/South in Price (same ₹/sq, clamped >= ₹0)`}
                        style={{
                          ...buttonStyle,
                          padding: "1.5px 4px",
                          fontSize: "8.5px",
                          backgroundColor: active ? "#1D4ED8" : "#FFFFFF",
                          color: active ? "#FFFFFF" : "#1E2A24",
                          borderColor: active ? "#1D4ED8" : "rgba(29, 78, 216, 0.35)",
                          fontWeight: active ? "bold" : "normal",
                        }}
                      >
                        {r}x
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact Optional Toggles: 1/16ths + Circle 360 √P Angular Levels */}
              <div style={{ display: "flex", gap: "4px" }}>
                <button
                  onClick={() =>
                    updateTransparentOverlay({ showSixteenths: !transparentOverlay.showSixteenths })
                  }
                  style={{
                    ...buttonStyle,
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "3px 6px",
                    fontSize: "8.5px",
                    backgroundColor: transparentOverlay.showSixteenths ? "#CCFBF1" : "#FFFFFF",
                    borderColor: transparentOverlay.showSixteenths ? "#0F766E" : "rgba(74, 120, 102, 0.30)",
                    color: transparentOverlay.showSixteenths ? "#0F766E" : "#555",
                    fontWeight: transparentOverlay.showSixteenths ? "bold" : "normal",
                  }}
                >
                  <span>1/16ths</span>
                  <span>{transparentOverlay.showSixteenths ? "ON" : "OFF"}</span>
                </button>
                {transparentOverlay.mode === "GENERAL" &&
                  transparentOverlay.generalType === "CIRCLE360" && (
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          circleSqrtLevels: !(transparentOverlay.circleSqrtLevels !== false),
                        })
                      }
                      title="Square-Root (√P) angular price steps: 45°=0.25, 90°=0.50, 180°=1.00, 360°=2.00"
                      style={{
                        ...buttonStyle,
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "3px 6px",
                        fontSize: "8.5px",
                        backgroundColor:
                          transparentOverlay.circleSqrtLevels !== false ? "#EEF2FF" : "#FFFFFF",
                        borderColor:
                          transparentOverlay.circleSqrtLevels !== false
                            ? "#4338CA"
                            : "rgba(74, 120, 102, 0.30)",
                        color:
                          transparentOverlay.circleSqrtLevels !== false ? "#312E81" : "#555",
                        fontWeight:
                          transparentOverlay.circleSqrtLevels !== false ? "bold" : "normal",
                      }}
                    >
                      <span>√P 45°–360°</span>
                      <span>{transparentOverlay.circleSqrtLevels !== false ? "ON" : "OFF"}</span>
                    </button>
                  )}
              </div>

              {/* Clean Opacity Slider (15% - 60%) */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "9px",
                  color: "#37474F",
                  paddingTop: "4px",
                  borderTop: "1px solid rgba(15, 118, 110, 0.20)",
                }}
              >
                <span style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>Opacity:</span>
                <input
                  type="range"
                  min={15}
                  max={60}
                  step={5}
                  value={Math.round(transparentOverlay.opacity * 100)}
                  onChange={(e) =>
                    updateTransparentOverlay({ opacity: Number(e.target.value) / 100 })
                  }
                  style={{ flex: 1, accentColor: "#0F766E", cursor: "pointer" }}
                />
                <span style={{ width: "28px", textAlign: "right", fontWeight: "bold", color: "#0F766E" }}>
                  {Math.round(transparentOverlay.opacity * 100)}%
                </span>
              </div>

              {transparentOverlay.enabled && (
                <button
                  onClick={() => updateTransparentOverlay({ enabled: false })}
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "center",
                    padding: "4px 6px",
                    fontSize: "9px",
                    backgroundColor: "#FEF2F2",
                    borderColor: "#DC2626",
                    color: "#B91C1C",
                    fontWeight: "bold",
                  }}
                >
                  Hide Overlay Sheet
                </button>
              )}
            </div>
          )}
        </div>

        {/* 2.6. DEDICATED TIME PERIOD & SEASONAL CYCLES MENU */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              setOpenMenu((prev) => (prev === "TIME_CYCLES" ? "NONE" : "TIME_CYCLES"));
            }}
            style={{
              ...buttonStyle,
              padding: "4px 8px",
              whiteSpace: "nowrap",
              backgroundColor: openMenu === "TIME_CYCLES" ? "#E8F5E9" : "#FFFFFF",
              borderColor: openMenu === "TIME_CYCLES" ? "#2E7D32" : "rgba(74, 120, 102, 0.55)",
              color: "#1B5E20",
              fontWeight: "bold",
            }}
            title="Open Time Period & Cycles Menu: X-Axis Time Display, Seasonal, Anniversary, Long-Duration, Short-Term & Custom Pinned Dates"
          >
            🗓 Time Period ({activeTimeCyclesCount}) ▾
          </button>

          {openMenu === "TIME_CYCLES" && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: "6px",
                width: "312px",
                maxHeight: "calc(100vh - 110px)",
                overflowY: "auto",
                backgroundColor: "#FAF9F5",
                border: "1.5px solid #2E7D32",
                borderRadius: "6px",
                padding: "9px",
                boxShadow: "0 8px 24px rgba(30, 42, 36, 0.22)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                gap: "7px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              {/* Sub-group D: Dual X-Axis Time Display Mode */}
              <div
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "3px",
                }}
              >
                X-AXIS TIME DISPLAY
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px" }}>
                {(
                  [
                    { id: "T_PLUS_ONLY", label: "T+no Only" },
                    { id: "CALENDAR_DATES", label: "Calendar" },
                    { id: "T_PLUS_KEY_DATES", label: "T+no + Key" },
                  ] as { id: XAxisTimeMode; label: string }[]
                ).map((mode) => {
                  const isActive = xAxisTimeMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      onClick={() => setXAxisTimeMode(mode.id)}
                      style={{
                        ...buttonStyle,
                        padding: "4px 3px",
                        fontSize: "9px",
                        justifyContent: "center",
                        backgroundColor: isActive ? "#2E7D32" : "#FFFFFF",
                        color: isActive ? "#FFFFFF" : "#2C3E35",
                        borderColor: isActive ? "#1B5E20" : "rgba(74, 120, 102, 0.35)",
                        fontWeight: isActive ? "bold" : "normal",
                      }}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              {/* Sub-group E: Color-Coded Important Date Highlights */}
              <div
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "3px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>TIME-CYCLE MASTER TABLE</span>
                <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                  {lowestSeed || highestSeed ? "Manual Seed" : "Origin Base"}
                </span>
              </div>
              {(
                ["SEASONAL", "INTERMEDIATE_SEASONAL", "LONG_DURATION", "SHORT_TERM", "ANNIVERSARY", "CUSTOM_PINNED"] as ImportantDateCategory[]
              ).map((cat) => {
                const info = IMPORTANT_DATE_COLORS[cat];
                const isOn = importantDateToggles[cat];
                const summary = timeCycleSummary[cat];
                const matchCount = summary?.count ?? 0;
                const nextDateStr = summary?.nextDate || "—";
                return (
                  <button
                    key={cat}
                    onClick={() => toggleImportantDateCategory(cat)}
                    title={info.desc}
                    style={{
                      ...buttonStyle,
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "5px 8px",
                      backgroundColor: isOn ? `${info.color}16` : "#FFFFFF",
                      borderColor: isOn ? info.color : "rgba(74, 120, 102, 0.30)",
                      color: isOn ? info.color : "#555",
                      fontWeight: isOn ? "bold" : "normal",
                      fontSize: "9.5px",
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span
                        style={{
                          width: "8px",
                          height: "8px",
                          borderRadius: "50%",
                          backgroundColor: info.color,
                          display: "inline-block",
                          flexShrink: 0,
                        }}
                      />
                      {info.label}
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                      <span style={{ fontSize: "8.5px", opacity: 0.78 }}>{nextDateStr} · ({matchCount})</span>
                      <span>{isOn ? "✓ ON" : "OFF"}</span>
                    </span>
                  </button>
                );
              })}

              {/* Dedicated Short-Term Correction Day-Range Highlighter Pill Strip */}
              <div
                style={{
                  marginTop: "3px",
                  paddingTop: "5px",
                  borderTop: "1px solid rgba(217, 119, 6, 0.25)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "8.5px",
                    fontWeight: "bold",
                    color: "#B45309",
                  }}
                >
                  <span>SHORT-TERM DAY-RANGE SHADING</span>
                  <span style={{ fontWeight: "normal", opacity: 0.85 }}>Dashed Band</span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                  {SHORT_TERM_RANGE_SPECS.map((spec) => {
                    const active = shortTermRanges[spec.id];
                    return (
                      <button
                        key={spec.id}
                        onClick={() => toggleShortTermRange(spec.id)}
                        title={spec.desc}
                        style={{
                          ...buttonStyle,
                          flex: "1 1 auto",
                          justifyContent: "center",
                          padding: "3px 6px",
                          fontSize: "8.5px",
                          backgroundColor: active ? "#FEF3C7" : "#FFFFFF",
                          borderColor: active ? "#D97706" : "rgba(217, 119, 6, 0.35)",
                          color: active ? "#92400E" : "#555",
                          fontWeight: active ? "bold" : "normal",
                        }}
                      >
                        {active ? "✓ " : ""}
                        {spec.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Two-Mode Custom Date Insertion Control (Manual Entry | From Graph 1M -> 1W -> 1D) */}
              <div
                style={{
                  marginTop: "3px",
                  paddingTop: "5px",
                  borderTop: "1px solid rgba(190, 24, 93, 0.25)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "8.5px",
                    fontWeight: "bold",
                    color: "#BE185D",
                  }}
                >
                  <span>CUSTOM PINNED DATES ({customPinnedDates.length})</span>
                  {customPinnedDates.length > 0 && (
                    <button
                      onClick={() => clearCustomPinnedDates()}
                      style={{
                        background: "none",
                        border: "none",
                        color: "#B91C1C",
                        cursor: "pointer",
                        fontSize: "8.5px",
                        fontWeight: "bold",
                        fontFamily: "'Courier New', Courier, monospace",
                        padding: 0,
                      }}
                      title="Remove all custom pinned dates"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                {/* Mode Switch: Manual Entry vs From Graph (1M -> 1W -> 1D) */}
                <div style={{ display: "flex", gap: "4px" }}>
                  <button
                    onClick={() => {
                      setCustomDateMode("MANUAL");
                      if (isCustomDatePickMode) setCustomDatePickMode(false);
                    }}
                    style={{
                      ...buttonStyle,
                      flex: 1,
                      justifyContent: "center",
                      padding: "3px 5px",
                      fontSize: "8.5px",
                      backgroundColor: customDateMode === "MANUAL" ? "#FFF1F2" : "#FFFFFF",
                      borderColor: customDateMode === "MANUAL" ? "#BE185D" : "rgba(74, 120, 102, 0.30)",
                      color: customDateMode === "MANUAL" ? "#9F1239" : "#555",
                      fontWeight: customDateMode === "MANUAL" ? "bold" : "normal",
                    }}
                  >
                    Manual Entry
                  </button>
                  <button
                    onClick={() => setCustomDateMode("FROM_GRAPH")}
                    style={{
                      ...buttonStyle,
                      flex: 1,
                      justifyContent: "center",
                      padding: "3px 5px",
                      fontSize: "8.5px",
                      backgroundColor: customDateMode === "FROM_GRAPH" ? "#FFF1F2" : "#FFFFFF",
                      borderColor: customDateMode === "FROM_GRAPH" ? "#BE185D" : "rgba(74, 120, 102, 0.30)",
                      color: customDateMode === "FROM_GRAPH" ? "#9F1239" : "#555",
                      fontWeight: customDateMode === "FROM_GRAPH" ? "bold" : "normal",
                    }}
                  >
                    From Graph (1M-&gt;1W-&gt;1D)
                  </button>
                </div>

                {customDateMode === "MANUAL" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    {/* Single Date Entry */}
                    <div style={{ display: "flex", gap: "4px" }}>
                      <input
                        type="text"
                        placeholder="YYYY-MM-DD"
                        value={pinDateInput}
                        onChange={(e) => setPinDateInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && pinDateInput.trim()) {
                            addCustomPinnedDate(pinDateInput.trim(), pinLabelInput.trim() || "Pin");
                            setPinDateInput("");
                            setPinLabelInput("");
                          }
                        }}
                        style={{
                          width: "96px",
                          padding: "3px 5px",
                          fontSize: "9px",
                          fontFamily: "'Courier New', Courier, monospace",
                          border: "1px solid rgba(190, 24, 93, 0.45)",
                          borderRadius: "3px",
                        }}
                      />
                      <input
                        type="text"
                        placeholder="Label (opt)"
                        value={pinLabelInput}
                        onChange={(e) => setPinLabelInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && pinDateInput.trim()) {
                            addCustomPinnedDate(pinDateInput.trim(), pinLabelInput.trim() || "Pin");
                            setPinDateInput("");
                            setPinLabelInput("");
                          }
                        }}
                        style={{
                          flex: 1,
                          padding: "3px 5px",
                          fontSize: "9px",
                          fontFamily: "'Courier New', Courier, monospace",
                          border: "1px solid rgba(190, 24, 93, 0.35)",
                          borderRadius: "3px",
                        }}
                      />
                      <button
                        onClick={() => {
                          if (pinDateInput.trim()) {
                            addCustomPinnedDate(pinDateInput.trim(), pinLabelInput.trim() || "Pin");
                            setPinDateInput("");
                            setPinLabelInput("");
                          }
                        }}
                        style={{
                          ...buttonStyle,
                          padding: "3px 7px",
                          fontSize: "9px",
                          fontWeight: "bold",
                          backgroundColor: "#FFF1F2",
                          borderColor: "#BE185D",
                          color: "#9F1239",
                        }}
                      >
                        + Pin
                      </button>
                    </div>

                    {/* Dedicated Multi-Date Column (one date per row/line, no comma splitting) */}
                    <div style={{ display: "flex", gap: "4px", alignItems: "stretch" }}>
                      <textarea
                        rows={3}
                        placeholder={"Multi-Date Column (1 per line)\n2025-03-21\n2025-06-22 Peak\n2025-09-23"}
                        value={multiDateLines}
                        onChange={(e) => setMultiDateLines(e.target.value)}
                        style={{
                          flex: 1,
                          padding: "4px 5px",
                          fontSize: "8.5px",
                          fontFamily: "'Courier New', Courier, monospace",
                          border: "1px solid rgba(190, 24, 93, 0.40)",
                          borderRadius: "3px",
                          resize: "vertical",
                          lineHeight: 1.35,
                        }}
                      />
                      <button
                        onClick={() => {
                          const rows = multiDateLines
                            .split(/\r?\n/)
                            .map((line) => line.trim())
                            .filter(Boolean)
                            .map((line) => {
                              const parts = line.split(/\s+/);
                              const dateToken = parts[0];
                              const lbl = parts.slice(1).join(" ").trim() || "Pin";
                              return { date: dateToken, label: lbl };
                            });
                          if (rows.length > 0) {
                            addCustomPinnedDatesBatch(rows);
                            setMultiDateLines("");
                          }
                        }}
                        style={{
                          ...buttonStyle,
                          padding: "4px 7px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          backgroundColor: "#BE185D",
                          borderColor: "#BE185D",
                          color: "#FFFFFF",
                          whiteSpace: "nowrap",
                        }}
                        title="Add every line in the multi-date column (one date per row, no commas needed)"
                      >
                        + Add
                        <br />
                        Lines
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Mode 2: From Graph (1M -> 1W -> 1D) Click-to-Capture */
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <span style={{ fontSize: "8.5px", color: "#546E7A", fontWeight: "bold" }}>Step:</span>
                      {(["1M", "1W", "1D"] as const).map((tf) => {
                        const activeTf = (timePerUnit || "1D").toUpperCase() === tf;
                        return (
                          <button
                            key={`pick-tf-${tf}`}
                            onClick={() => DataDisplayCoordinator.setTimeframe(tf)}
                            style={{
                              ...buttonStyle,
                              flex: 1,
                              justifyContent: "center",
                              padding: "2px 4px",
                              fontSize: "8.5px",
                              backgroundColor: activeTf ? "#BE185D" : "#FFFFFF",
                              borderColor: activeTf ? "#BE185D" : "rgba(190, 24, 93, 0.35)",
                              color: activeTf ? "#FFFFFF" : "#881337",
                              fontWeight: activeTf ? "bold" : "normal",
                            }}
                          >
                            {tf}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      onClick={() => {
                        const next = !isCustomDatePickMode;
                        setCustomDatePickMode(next);
                        if (next) setOpenMenu("NONE");
                      }}
                      style={{
                        ...buttonStyle,
                        width: "100%",
                        justifyContent: "center",
                        padding: "5px 8px",
                        fontSize: "9px",
                        fontWeight: "bold",
                        backgroundColor: isCustomDatePickMode ? "#BE185D" : "#FFF1F2",
                        borderColor: "#BE185D",
                        color: isCustomDatePickMode ? "#FFFFFF" : "#9F1239",
                      }}
                    >
                      {isCustomDatePickMode
                        ? "Pick Mode ACTIVE (Click Chart / Esc to Stop)"
                        : "Arm Click-to-Capture Date on Chart"}
                    </button>
                    <span style={{ fontSize: "8px", color: "#64748B", lineHeight: 1.3 }}>
                      Drill 1M -&gt; 1W -&gt; 1D, then click any 1D candle to pin its exact date (leaves manual seeds untouched).
                    </span>
                  </div>
                )}

                {/* Removable Rose Pinned Date Chips */}
                {customPinnedDates.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "2px", maxHeight: "76px", overflowY: "auto" }}>
                    {customPinnedDates.map((pin) => (
                      <span
                        key={pin.id}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "2px 6px",
                          borderRadius: "10px",
                          backgroundColor: "rgba(190, 24, 93, 0.12)",
                          border: "1px solid #BE185D",
                          color: "#9F1239",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                        }}
                      >
                        {pin.date} ({pin.label})
                        <button
                          onClick={() => deleteCustomPinnedDate(pin.id)}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#9F1239",
                            cursor: "pointer",
                            fontSize: "9px",
                            padding: 0,
                            fontWeight: "bold",
                          }}
                          title="Remove pinned date"
                        >
                          x
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 3. DEDICATED SCALING & VIEWPORT SECTION */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              setOpenMenu((prev) => (prev === "SCALING" ? "NONE" : "SCALING"));
            }}
            style={{
              ...buttonStyle,
              padding: "4px 10px",
              backgroundColor:
                scaleLockMode === "VIBRATION_LOCKED"
                  ? "#E0F2F1"
                  : customScaleLocked
                  ? "#FFF8E1"
                  : openMenu === "SCALING"
                  ? "#E8F5E9"
                  : "#FFFFFF",
              borderColor:
                scaleLockMode === "VIBRATION_LOCKED"
                  ? "#00796B"
                  : customScaleLocked
                  ? "#FFA000"
                  : openMenu === "SCALING"
                  ? "#2E7D32"
                  : "rgba(74, 120, 102, 0.55)",
              color:
                scaleLockMode === "VIBRATION_LOCKED"
                  ? "#004D40"
                  : customScaleLocked
                  ? "#B78103"
                  : "#1B5E20",
              fontWeight: "bold",
            }}
            title="Open Scaling Menu: Custom ₹/sq Lock, Gann Harmonic Presets, Auto-Fit Y, Zoom (+/-/1:1) & Origin Reset"
          >
            ⚖️ Scaling (₹{pricePerUnit ? Number(pricePerUnit.toFixed(2)) : 25}
            {customScaleLocked ? " 🔒" : ""}) ▾
          </button>

          {openMenu === "SCALING" && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: "6px",
                width: "316px",
                maxHeight: "calc(100vh - 110px)",
                overflowY: "auto",
                backgroundColor: "#FAF9F5",
                border: "1.5px solid #2E7D32",
                borderRadius: "6px",
                padding: "10px",
                boxShadow: "0 8px 24px rgba(30, 42, 36, 0.20)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                gap: "9px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              {/* Status Header */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "5px",
                }}
              >
                <span>GANN HARMONIC SCALES (₹ / 1/8" SQ)</span>
                <span
                  style={{
                    fontSize: "8.5px",
                    padding: "1px 5px",
                    borderRadius: "3px",
                    backgroundColor:
                      scaleLockMode === "VIBRATION_LOCKED"
                        ? "#E0F2F1"
                        : customScaleLocked
                        ? "#FFF8E1"
                        : "#E8F5E9",
                    color:
                      scaleLockMode === "VIBRATION_LOCKED"
                        ? "#004D40"
                        : customScaleLocked
                        ? "#B78103"
                        : "#1B5E20",
                  }}
                >
                  {scaleLockMode === "VIBRATION_LOCKED"
                    ? "VIBRATION LOCKED"
                    : customScaleLocked
                    ? "CUSTOM LOCKED"
                    : "AUTO-FIT"}
                </span>
              </div>

              {/* Categories 1–4: Divisions of 100, Fine Fractions, Round Steps, Square Numbers */}
              {GANN_HARMONIC_CATEGORIES.map((cat) => (
                <div key={cat.id} style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#2A4B3E", letterSpacing: "0.2px" }}>
                    {cat.title}
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        cat.id === "ROUND_STEPS"
                          ? "repeat(2, 1fr)"
                          : cat.id === "FINE_FRACTIONS"
                          ? "repeat(4, 1fr)"
                          : "repeat(5, 1fr)",
                      gap: "4px",
                    }}
                  >
                    {cat.entries.map((entry) => {
                      const isCurrent = Math.abs((pricePerUnit || 0) - entry.value) < 0.005;
                      return (
                        <button
                          key={`${cat.id}-${entry.value}`}
                          onClick={() => setCustomScale(entry.value)}
                          title={`${cat.title}: ₹${entry.value}/sq${entry.sublabel ? ` (${entry.sublabel})` : ""}`}
                          style={{
                            ...buttonStyle,
                            padding: "3px 2px",
                            fontSize: "9px",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "1px",
                            backgroundColor: isCurrent ? "#FFF8E1" : "#FFFFFF",
                            borderColor: isCurrent ? "#FFA000" : "rgba(74, 120, 102, 0.35)",
                            color: isCurrent ? "#B78103" : "#2C3E35",
                            fontWeight: isCurrent ? "bold" : "normal",
                          }}
                        >
                          <span style={{ fontWeight: "bold" }}>{entry.label}</span>
                          {entry.sublabel && (
                            <span style={{ fontSize: "7.5px", opacity: 0.72 }}>{entry.sublabel}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom Square Number Generator (n -> n²) under Square Numbers */}
                  {cat.id === "SQUARE_NUMBERS" && (
                    <div style={{ display: "flex", alignItems: "center", gap: "5px", marginTop: "2px" }}>
                      <span style={{ fontSize: "8.5px", fontWeight: "bold", color: "#5A6B62" }}>
                        Custom n²:
                      </span>
                      <input
                        type="number"
                        step="1"
                        min={1}
                        max={100}
                        placeholder="n (e.g. 13)"
                        value={customSquareN}
                        onChange={(e) => setCustomSquareN(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const n = parseFloat(customSquareN);
                            if (Number.isFinite(n) && n > 0) {
                              setCustomScale(n * n);
                              setCustomSquareN("");
                            }
                          }
                        }}
                        style={{
                          flex: 1,
                          padding: "3px 5px",
                          fontSize: "10px",
                          fontFamily: "'Courier New', Courier, monospace",
                          border: "1px solid rgba(74, 120, 102, 0.45)",
                          borderRadius: "3px",
                          outline: "none",
                          backgroundColor: "#FFFFFF",
                          color: "#1B5E20",
                        }}
                      />
                      <button
                        onClick={() => {
                          const n = parseFloat(customSquareN);
                          if (Number.isFinite(n) && n > 0) {
                            setCustomScale(n * n);
                            setCustomSquareN("");
                          }
                        }}
                        style={{
                          ...buttonStyle,
                          padding: "3px 8px",
                          fontSize: "9px",
                          fontWeight: "bold",
                          backgroundColor: "#FFFFFF",
                          borderColor: "rgba(74, 120, 102, 0.45)",
                          color: "#1E2A24",
                        }}
                      >
                        Set n²
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {/* Category 5: Custom ₹/sq Scales */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  borderTop: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingTop: "6px",
                }}
              >
                <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#2A4B3E" }}>
                  5. Custom ₹/sq Scales (Direct Lock)
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                  <span style={{ fontSize: "10px", fontWeight: "bold", color: "#2A4B3E" }}>₹/sq:</span>
                  <input
                    type="number"
                    step="any"
                    placeholder={pricePerUnit ? String(Number(pricePerUnit.toFixed(4))) : "25"}
                    value={customScaleInput}
                    onChange={(e) => setCustomScaleInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        const val = parseFloat(customScaleInput);
                        if (Number.isFinite(val) && val > 0) {
                          setCustomScale(val);
                          setCustomScaleInput("");
                        }
                      }
                    }}
                    style={{
                      flex: 1,
                      padding: "4px 6px",
                      fontSize: "11px",
                      fontFamily: "'Courier New', Courier, monospace",
                      border: "1px solid rgba(74, 120, 102, 0.45)",
                      borderRadius: "3px",
                      outline: "none",
                      backgroundColor: "#FFFFFF",
                      color: "#1B5E20",
                      fontWeight: "bold",
                    }}
                    title="Type any positive scale (e.g. 33.3333, 6.25, 3.125, 144) and hit Enter or click Apply to lock"
                  />
                  <button
                    onClick={() => {
                      const val = parseFloat(customScaleInput);
                      if (Number.isFinite(val) && val > 0) {
                        setCustomScale(val);
                        setCustomScaleInput("");
                      }
                    }}
                    style={{
                      ...buttonStyle,
                      padding: "4px 10px",
                      backgroundColor: "#E8F5E9",
                      borderColor: "#2E7D32",
                      color: "#1B5E20",
                      fontWeight: "bold",
                      fontSize: "10px",
                    }}
                  >
                    Apply
                  </button>
                </div>
              </div>

              {/* Auto-Fit & Framing Actions (Clean Spacing) */}
              <div
                style={{
                  borderTop: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingTop: "7px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <div style={{ fontSize: "9px", fontWeight: "bold", color: "#4A7866" }}>
                  AUTO-FIT & DISPLAY
                </div>

                <button
                  onClick={toggleAutoFitY}
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 9px",
                    backgroundColor: autoFitY ? "#E8F5E9" : "#FFFFFF",
                    borderColor: autoFitY ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: autoFitY ? "#1B5E20" : "#555",
                    fontWeight: autoFitY ? "bold" : "normal",
                  }}
                >
                  <span>✓ Auto-Fit Y (Centered)</span>
                  <span>{autoFitY ? "ON" : "OFF"}</span>
                </button>

                <button
                  onClick={() => {
                    fitViewportToActiveCandles();
                    setOpenMenu("NONE");
                  }}
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 9px",
                    backgroundColor: "#FFFFFF",
                    borderColor: "rgba(74, 120, 102, 0.35)",
                    color: "#1E2A24",
                  }}
                >
                  <span>🎯 Center Visible Candles Now</span>
                  <span style={{ fontSize: "9px", opacity: 0.7 }}>Fit</span>
                </button>


                <button
                  onClick={toggleBaseUnitCardTransparent}
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 9px",
                    backgroundColor: isBaseUnitCardTransparent ? "#E8F5E9" : "#FFFFFF",
                    borderColor: isBaseUnitCardTransparent ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: isBaseUnitCardTransparent ? "#1B5E20" : "#2C3E35",
                    fontWeight: "bold",
                  }}
                  title="Toggle top-right BASE-UNIT (1/8&quot; SQ) card between Transparent and solid Opaque display"
                >
                  <span>{isBaseUnitCardTransparent ? "🌓 Base-Unit Card: Transparent" : "🌔 Base-Unit Card: Opaque"}</span>
                  <span style={{ fontSize: "9px" }}>Toggle</span>
                </button>
              </div>

              {/* Zoom & Camera Reset */}
              <div
                style={{
                  borderTop: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingTop: "6px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                }}
              >
                <div style={{ fontSize: "9px", fontWeight: "bold", color: "#4A7866" }}>
                  ISOTROPIC ZOOM & ORIGIN
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px" }}>
                  <button
                    onClick={handleZoomIn}
                    style={{ ...buttonStyle, justifyContent: "center", fontWeight: "bold" }}
                    title="Zoom In (1:1 Isotropic)"
                  >
                    + In
                  </button>
                  <button
                    onClick={handleZoomOut}
                    style={{ ...buttonStyle, justifyContent: "center", fontWeight: "bold" }}
                    title="Zoom Out (1:1 Isotropic)"
                  >
                    − Out
                  </button>
                  <button
                    onClick={() => setZoom(1.0)}
                    style={{ ...buttonStyle, justifyContent: "center", fontWeight: "bold" }}
                    title="Reset Zoom to 100% 1:1"
                  >
                    1:1
                  </button>
                  <button
                    onClick={() => {
                      resetView(window.innerWidth, window.innerHeight);
                      setOpenMenu("NONE");
                    }}
                    style={{ ...buttonStyle, justifyContent: "center" }}
                    title="Reset View to Fixed Origin (0, 0)"
                  >
                    Origin
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Manual Seed Configuration Popover (opened from 🛠 Tools -> 🌱 Manual Seeds) */}
        {isSeedModalOpen && (
          <div
            style={{
              position: "absolute",
              top: "100%",
              left: 0,
              marginTop: "6px",
              width: "370px",
              backgroundColor: "#FAF9F5",
              border: "1.5px solid #2E7D32",
              borderRadius: "8px",
              padding: "14px",
              boxShadow: "0 8px 24px rgba(0,0,0,0.22)",
              zIndex: 1000,
              fontFamily: "'Courier New', Courier, monospace",
              color: "#1E2A24",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "10px",
                borderBottom: "1px solid rgba(74, 120, 102, 0.3)",
                paddingBottom: "6px",
              }}
            >
              <strong style={{ fontSize: "12px", color: "#1B5E20" }}>
                🌱 MANUAL SEEDS (TIME + PRICE)
              </strong>
              <button
                onClick={() => setIsSeedModalOpen(false)}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontSize: "14px",
                  fontWeight: "bold",
                  color: "#666",
                }}
              >
                ✕
              </button>
            </div>

            {/* 1. LOWEST SEED */}
            <div
              style={{
                marginBottom: "12px",
                padding: "8px 10px",
                backgroundColor: "#FFF8E1",
                borderRadius: "6px",
                border: "1px solid #FFE082",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "4px",
                }}
              >
                <span style={{ fontWeight: "bold", fontSize: "11px", color: "#B78103" }}>
                  ★ LOWEST SEED (BULL ANCHOR)
                </span>
                {lowestSeed && (
                  <button
                    onClick={() => setLowestSeed(null)}
                    style={{
                      fontSize: "10px",
                      color: "#C62828",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      textDecoration: "underline",
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div style={{ fontSize: "10px", marginBottom: "6px", color: "#555" }}>
                Current:{" "}
                <strong>
                  {lowestSeed
                    ? `₹${lowestSeed.price.toLocaleString("en-IN")} | ${
                        lowestSeed.date || `Col ${lowestSeed.gridCol}`
                      }`
                    : "(Not Set)"}
                </strong>
              </div>
              <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
                <input
                  type="text"
                  placeholder="Date / Col (e.g. 2020-03-24)"
                  value={lowestDateInput}
                  onChange={(e) => setLowestDateInput(e.target.value)}
                  style={{
                    flex: 1,
                    padding: "4px 6px",
                    fontSize: "10px",
                    border: "1px solid #CCC",
                    borderRadius: "3px",
                  }}
                />
                <input
                  type="number"
                  placeholder="Price (₹)"
                  value={lowestPriceInput}
                  onChange={(e) => setLowestPriceInput(e.target.value)}
                  style={{
                    width: "95px",
                    padding: "4px 6px",
                    fontSize: "10px",
                    border: "1px solid #CCC",
                    borderRadius: "3px",
                  }}
                />
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  onClick={() => {
                    const price = parseFloat(lowestPriceInput);
                    if (Number.isFinite(price) && price > 0) {
                      const trimmed = lowestDateInput.trim();
                      const colMatch = trimmed.match(/col\s*(\d+)/i);
                      let gridCol = 0;
                      if (colMatch) {
                        gridCol = parseInt(colMatch[1], 10);
                      } else if (trimmed) {
                        const match = candles.find((c) =>
                          c.timestamp === trimmed ||
                          c.timestamp.startsWith(trimmed) ||
                          trimmed.startsWith(c.timestamp)
                        );
                        if (match) gridCol = match.gridCol;
                      }
                      setLowestSeed({ date: trimmed, gridCol, price });
                      setLowestPriceInput("");
                      setLowestDateInput("");
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: "4px 8px",
                    backgroundColor: "#FFD54F",
                    border: "1px solid #FFA000",
                    borderRadius: "3px",
                    fontSize: "10px",
                    fontWeight: "bold",
                    cursor: "pointer",
                  }}
                >
                  Set Lowest
                </button>
                <button
                  onClick={() => {
                    setActiveSeedTool("PICK_LOWEST");
                    setIsSeedModalOpen(false);
                  }}
                  style={{
                    flex: 1,
                    padding: "4px 8px",
                    backgroundColor: "#FFF",
                    border: "1px solid #FFA000",
                    borderRadius: "3px",
                    fontSize: "10px",
                    fontWeight: "bold",
                    cursor: "pointer",
                    color: "#B78103",
                  }}
                >
                  🎯 Pick on Chart
                </button>
              </div>
            </div>

            {/* 2. HIGHEST SEED */}
            <div
              style={{
                marginBottom: "12px",
                padding: "8px 10px",
                backgroundColor: "#E0F7FA",
                borderRadius: "6px",
                border: "1px solid #80DEEA",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "4px",
                }}
              >
                <span style={{ fontWeight: "bold", fontSize: "11px", color: "#00838F" }}>
                  ★ HIGHEST SEED (BEAR ANCHOR)
                </span>
                {highestSeed && (
                  <button
                    onClick={() => setHighestSeed(null)}
                    style={{
                      fontSize: "10px",
                      color: "#C62828",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      textDecoration: "underline",
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div style={{ fontSize: "10px", marginBottom: "6px", color: "#555" }}>
                Current:{" "}
                <strong>
                  {highestSeed
                    ? `₹${highestSeed.price.toLocaleString("en-IN")} | ${
                        highestSeed.date || `Col ${highestSeed.gridCol}`
                      }`
                    : "(Not Set)"}
                </strong>
              </div>
              <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
                <input
                  type="text"
                  placeholder="Date / Col (e.g. 2024-09-27)"
                  value={highestDateInput}
                  onChange={(e) => setHighestDateInput(e.target.value)}
                  style={{
                    flex: 1,
                    padding: "4px 6px",
                    fontSize: "10px",
                    border: "1px solid #CCC",
                    borderRadius: "3px",
                  }}
                />
                <input
                  type="number"
                  placeholder="Price (₹)"
                  value={highestPriceInput}
                  onChange={(e) => setHighestPriceInput(e.target.value)}
                  style={{
                    width: "95px",
                    padding: "4px 6px",
                    fontSize: "10px",
                    border: "1px solid #CCC",
                    borderRadius: "3px",
                  }}
                />
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  onClick={() => {
                    const price = parseFloat(highestPriceInput);
                    if (Number.isFinite(price) && price > 0) {
                      const trimmed = highestDateInput.trim();
                      const colMatch = trimmed.match(/col\s*(\d+)/i);
                      let gridCol = 0;
                      if (colMatch) {
                        gridCol = parseInt(colMatch[1], 10);
                      } else if (trimmed) {
                        const match = candles.find((c) =>
                          c.timestamp === trimmed ||
                          c.timestamp.startsWith(trimmed) ||
                          trimmed.startsWith(c.timestamp)
                        );
                        if (match) gridCol = match.gridCol;
                      }
                      setHighestSeed({ date: trimmed, gridCol, price });
                      setHighestPriceInput("");
                      setHighestDateInput("");
                    }
                  }}
                  style={{
                    flex: 1,
                    padding: "4px 8px",
                    backgroundColor: "#80DEEA",
                    border: "1px solid #00ACC1",
                    borderRadius: "3px",
                    fontSize: "10px",
                    fontWeight: "bold",
                    cursor: "pointer",
                  }}
                >
                  Set Highest
                </button>
                <button
                  onClick={() => {
                    setActiveSeedTool("PICK_HIGHEST");
                    setIsSeedModalOpen(false);
                  }}
                  style={{
                    flex: 1,
                    padding: "4px 8px",
                    backgroundColor: "#FFF",
                    border: "1px solid #00ACC1",
                    borderRadius: "3px",
                    fontSize: "10px",
                    fontWeight: "bold",
                    cursor: "pointer",
                    color: "#00838F",
                  }}
                >
                  🎯 Pick on Chart
                </button>
              </div>
            </div>

            {/* Additional Custom Seeds (+ Add Custom Seed: Higher High / Lower Low / Custom) */}
            <div
              style={{
                padding: "8px",
                backgroundColor: "rgba(194, 65, 12, 0.05)",
                border: "1px solid rgba(194, 65, 12, 0.28)",
                borderRadius: "4px",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "10.5px", fontWeight: "bold", color: "#9A3412" }}>
                  + ADD CUSTOM SEED (HH / LL / CUSTOM)
                </span>
                <span style={{ fontSize: "9px", color: "#7C2D12", fontWeight: "bold" }}>
                  {customSeeds.length} Added
                </span>
              </div>

              {/* Type Selector: Higher High | Lower Low | Custom */}
              <div style={{ display: "flex", gap: "4px" }}>
                {(
                  [
                    { id: "HIGHER_HIGH", lbl: "Higher High", defaultSnap: "CANDLE_HIGH" },
                    { id: "LOWER_LOW", lbl: "Lower Low", defaultSnap: "CANDLE_LOW" },
                    { id: "CUSTOM", lbl: "Custom", defaultSnap: "EXACT_XY" },
                  ] as const
                ).map((t) => {
                  const active = newSeedType === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => {
                        setNewSeedType(t.id);
                        setNewSeedSnap(t.defaultSnap);
                      }}
                      style={{
                        flex: 1,
                        padding: "3px 4px",
                        fontSize: "9px",
                        fontWeight: active ? "bold" : "normal",
                        fontFamily: "'Courier New', Courier, monospace",
                        borderRadius: "3px",
                        cursor: "pointer",
                        backgroundColor: active ? "#C2410C" : "#FFFFFF",
                        color: active ? "#FFFFFF" : "#7C2D12",
                        border: "1px solid rgba(194, 65, 12, 0.45)",
                      }}
                    >
                      {t.lbl}
                    </button>
                  );
                })}
              </div>

              {/* Optional Custom Label + Snap Mode Selector */}
              <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                <input
                  type="text"
                  placeholder="Label (opt, e.g. HH2, LL1)"
                  value={newSeedLabel}
                  onChange={(e) => setNewSeedLabel(e.target.value)}
                  style={{
                    flex: 1,
                    padding: "3px 6px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    border: "1px solid rgba(194, 65, 12, 0.35)",
                    borderRadius: "3px",
                  }}
                />
                <select
                  value={newSeedSnap}
                  onChange={(e) => setNewSeedSnap(e.target.value as CustomSeedSnapMode)}
                  style={{
                    padding: "3px 4px",
                    fontSize: "9px",
                    fontFamily: "'Courier New', Courier, monospace",
                    border: "1px solid rgba(194, 65, 12, 0.35)",
                    borderRadius: "3px",
                    backgroundColor: "#FFFFFF",
                    color: "#7C2D12",
                    fontWeight: "bold",
                  }}
                  title="Graph Pick Snap Mode"
                >
                  <option value="CANDLE_LOW">Candle Low</option>
                  <option value="CANDLE_HIGH">Candle High</option>
                  <option value="EXACT_XY">Exact (x, y)</option>
                </select>
              </div>

              {/* Direct Entry: Date + Price + Apply */}
              <div style={{ display: "flex", gap: "4px" }}>
                <input
                  type="text"
                  placeholder="YYYY-MM-DD"
                  value={newSeedDate}
                  onChange={(e) => setNewSeedDate(e.target.value)}
                  style={{
                    width: "92px",
                    padding: "3px 5px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    border: "1px solid rgba(194, 65, 12, 0.35)",
                    borderRadius: "3px",
                  }}
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="Price"
                  value={newSeedPrice}
                  onChange={(e) => setNewSeedPrice(e.target.value)}
                  style={{
                    flex: 1,
                    padding: "3px 5px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    border: "1px solid rgba(194, 65, 12, 0.35)",
                    borderRadius: "3px",
                  }}
                />
                <button
                  onClick={() => {
                    const pVal = parseFloat(newSeedPrice);
                    if (!Number.isFinite(pVal) || pVal < 0) return;
                    const dtClean = newSeedDate.trim();
                    let matchedCol = 0;
                    if (dtClean && candles.length > 0) {
                      const exact = candles.find((c) => c.timestamp.startsWith(dtClean));
                      if (exact) matchedCol = exact.gridCol;
                    }
                    const resolvedLabel =
                      newSeedLabel.trim() ||
                      (newSeedType === "HIGHER_HIGH"
                        ? "HH"
                        : newSeedType === "LOWER_LOW"
                        ? "LL"
                        : "Custom");
                    addCustomSeed({
                      type: newSeedType,
                      label: resolvedLabel,
                      date: dtClean || (candles[matchedCol]?.timestamp.slice(0, 10) ?? ""),
                      gridCol: Math.max(0, matchedCol),
                      price: Math.max(0, pVal),
                      exactTimeframe: timePerUnit || "1D",
                      locked: true,
                    });
                    setNewSeedLabel("");
                    setNewSeedDate("");
                    setNewSeedPrice("");
                  }}
                  style={{
                    padding: "3px 8px",
                    backgroundColor: "#C2410C",
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: "3px",
                    fontSize: "9.5px",
                    fontWeight: "bold",
                    fontFamily: "'Courier New', Courier, monospace",
                    cursor: "pointer",
                  }}
                >
                  Apply
                </button>
              </div>

              {/* 1M -> 1W -> 1D Graph Pick Button */}
              <button
                onClick={() => {
                  const resolvedLabel =
                    newSeedLabel.trim() ||
                    (newSeedType === "HIGHER_HIGH"
                      ? "HH"
                      : newSeedType === "LOWER_LOW"
                      ? "LL"
                      : "Custom");
                  setActiveCustomSeedPick({
                    seedId: null,
                    type: newSeedType,
                    label: resolvedLabel,
                    snapMode: newSeedSnap,
                  });
                  setIsSeedModalOpen(false);
                }}
                style={{
                  width: "100%",
                  padding: "4px 8px",
                  backgroundColor: "#FFF7ED",
                  border: "1px solid #C2410C",
                  borderRadius: "3px",
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  fontFamily: "'Courier New', Courier, monospace",
                  color: "#9A3412",
                  cursor: "pointer",
                }}
              >
                1M -&gt; 1W -&gt; 1D Graph Pick ({newSeedSnap.replace("_", " ")})
              </button>

              {/* List of Added Custom Seeds with Lock/Unlock, Re-pick, and Remove */}
              {customSeeds.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "2px" }}>
                  {customSeeds.map((cs) => {
                    const color =
                      cs.type === "HIGHER_HIGH"
                        ? "#C2410C"
                        : cs.type === "LOWER_LOW"
                        ? "#4338CA"
                        : "#0F766E";
                    return (
                      <div
                        key={cs.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "4px",
                          padding: "3px 6px",
                          backgroundColor: "#FFFFFF",
                          border: `1px solid ${color}55`,
                          borderRadius: "3px",
                          fontSize: "9px",
                        }}
                      >
                        <span style={{ color, fontWeight: "bold", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {cs.label}: {cs.date || `T+${cs.gridCol}`} @ {cs.price.toLocaleString("en-IN")}
                        </span>
                        <div style={{ display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
                          <button
                            onClick={() => toggleCustomSeedLock(cs.id)}
                            style={{
                              padding: "1px 4px",
                              fontSize: "8.5px",
                              fontWeight: "bold",
                              borderRadius: "3px",
                              border: `1px solid ${cs.locked ? "#2E7D32" : "#94A3B8"}`,
                              backgroundColor: cs.locked ? "#E8F5E9" : "#F8FAFC",
                              color: cs.locked ? "#1B5E20" : "#475569",
                              cursor: "pointer",
                            }}
                            title={cs.locked ? "Locked (click to unlock for Re-pick)" : "Unlocked (click to lock)"}
                          >
                            {cs.locked ? "Lock" : "Open"}
                          </button>
                          <button
                            disabled={cs.locked}
                            onClick={() => {
                              if (cs.locked) return;
                              setActiveCustomSeedPick({
                                seedId: cs.id,
                                type: cs.type,
                                label: cs.label,
                                snapMode: cs.type === "HIGHER_HIGH" ? "CANDLE_HIGH" : cs.type === "LOWER_LOW" ? "CANDLE_LOW" : "EXACT_XY",
                              });
                              setIsSeedModalOpen(false);
                            }}
                            style={{
                              padding: "1px 4px",
                              fontSize: "8.5px",
                              fontWeight: "bold",
                              borderRadius: "3px",
                              border: "1px solid #C2410C",
                              backgroundColor: cs.locked ? "#F1F5F9" : "#FFF7ED",
                              color: cs.locked ? "#94A3B8" : "#9A3412",
                              cursor: cs.locked ? "not-allowed" : "pointer",
                            }}
                            title={cs.locked ? "Unlock seed first to re-pick" : "Re-pick on chart (1M -> 1W -> 1D)"}
                          >
                            Re-pick
                          </button>
                          <button
                            onClick={() => removeCustomSeed(cs.id)}
                            style={{
                              background: "none",
                              border: "none",
                              color: "#B91C1C",
                              cursor: "pointer",
                              fontSize: "9.5px",
                              fontWeight: "bold",
                              padding: "0 2px",
                            }}
                            title="Remove custom seed"
                          >
                            x
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Actions */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderTop: "1px solid rgba(74, 120, 102, 0.2)",
                paddingTop: "8px",
              }}
            >
              <button
                onClick={() => {
                  clearManualSeeds();
                  setLowestDateInput("");
                  setLowestPriceInput("");
                  setHighestDateInput("");
                  setHighestPriceInput("");
                }}
                style={{
                  fontSize: "10px",
                  color: "#C62828",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                Clear All Seeds
              </button>
              <button
                onClick={() => setIsSeedModalOpen(false)}
                style={{
                  padding: "4px 14px",
                  backgroundColor: "#2E7D32",
                  color: "#FFF",
                  border: "none",
                  borderRadius: "4px",
                  fontSize: "10px",
                  fontWeight: "bold",
                  cursor: "pointer",
                }}
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>

      <div style={dividerStyle} />

      {/* Quick Jump to Latest */}
      <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
        <button
          onClick={() => jumpToLatest(window.innerWidth, window.innerHeight)}
          style={{
            ...buttonStyle,
            backgroundColor: "#E8F5E9",
            borderColor: "#2E7D32",
            color: "#1B5E20",
            fontWeight: "bold",
          }}
          title="Jump to Latest (Auto-Center with Future Space Buffer)"
        >
          ▶ Latest
        </button>
      </div>

      <div style={dividerStyle} />

      {/* Dedicated Vault & Zen Focus Controls */}
      <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
        {onToggleZenMode && (
          <button
            onClick={onToggleZenMode}
            style={{
              ...buttonStyle,
              padding: "4px 8px",
              backgroundColor: "#F5F7F6",
              borderColor: "rgba(74, 120, 102, 0.50)",
              color: "#1E332A",
              fontWeight: "bold",
            }}
            title="Zen / Full-Canvas Focus Mode: hides toolbar & secondary strips to maximize chart reading space (Esc to exit)"
          >
            ⛶ Zen
          </button>
        )}
        {onOpenVaultBackup && (
          <button
            onClick={() => {
              closeAllToolbarPanels();
              onOpenVaultBackup();
            }}
            style={{
              ...buttonStyle,
              backgroundColor: "#E8F5E9",
              borderColor: "#2E7D32",
              color: "#1B5E20",
              fontWeight: "bold",
            }}
            title="Open Market Data Vault Backup, Mail Bundler & Disaster Recovery Menu"
          >
            🛡️ Vault
          </button>
        )}

        {!hasCandles ? (
          <button
            onClick={async () => {
              setIsVaultLoading(true);
              try {
                await DataDisplayCoordinator.initializeStartupData();
              } finally {
                setIsVaultLoading(false);
              }
            }}
            disabled={isVaultLoading}
            style={{
              ...buttonStyle,
              backgroundColor: isVaultLoading ? "#EEE" : "#E8F0FE",
              borderColor: "#1967D2",
              color: "#1967D2",
              fontWeight: "bold",
            }}
            title="Load active series from Master DuckDB Vault"
          >
            {isVaultLoading ? "Loading..." : "🏛️ Reload Vault"}
          </button>
        ) : (
          <button
            onClick={() => {
              clearAllData();
              useGridState.getState().setCandles([]);
              useGridState.getState().setSwingPoints([]);
            }}
            style={{
              ...buttonStyle,
              color: "#C62828",
            }}
            title="Clear active chart bars"
          >
            Clear Data
          </button>
        )}

        <button
          onClick={() => {
            try {
              localStorage.removeItem("grid-state-storage");
              localStorage.removeItem("gann-grid-state");
            } catch {
              // ignore
            }
            useGridState.getState().resetScale();
          }}
          style={{
            ...buttonStyle,
            backgroundColor: "#FFEBEE",
            borderColor: "#E57373",
            color: "#C62828",
            fontWeight: "bold",
          }}
          title="Purge scale cache and reset Viewport scale"
        >
          🧹 Reset Scale
        </button>
      </div>

      {/* SutraScale Algorithmic Vibration Verification Modal */}
      <SutraScaleModal
        isOpen={isSutraScaleModalOpen}
        onClose={() => setIsSutraScaleModalOpen(false)}
        onOpenSeedModal={() => setIsSeedModalOpen(true)}
      />
    </div>
  );
};

const dividerStyle: React.CSSProperties = {
  width: 1,
  height: 20,
  backgroundColor: "rgba(74, 120, 102, 0.30)",
  margin: "0 2px",
};

const buttonStyle: React.CSSProperties = {
  backgroundColor: "#FFFFFF",
  border: "1px solid rgba(74, 120, 102, 0.40)",
  color: "#2C3E35",
  padding: "4px 8px",
  fontSize: "11px",
  fontFamily: "'Courier New', Courier, monospace",
  cursor: "pointer",
  borderRadius: 3,
  outline: "none",
  transition: "all 0.15s ease",
};
