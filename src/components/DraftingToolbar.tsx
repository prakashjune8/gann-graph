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
  MenuBarUISupport,
  useMenuBarLayout,
  LINE_TOOL_MENU_ITEMS,
  useMenuLabels,
  QuickRenameDialog,
  QuickRenameTarget,
  RenameMenuManagerModal,
  MenuLabelDefinition,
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
  const redoStack = useGridState((s) => s.redoStack);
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
  const master360Circle = useGridState((s) => s.master360Circle);
  const toggleMaster360Circle = useGridState((s) => s.toggleMaster360Circle);
  const updateMaster360Circle = useGridState((s) => s.updateMaster360Circle);
  const lineDrawings = useGridState((s) => s.lineDrawings);
  const activeLineTool = useGridState((s) => s.activeLineTool);
  const selectedLineId = useGridState((s) => s.selectedLineId);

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
  type DropdownMenuKey = "NONE" | "TIMEFRAME" | "TOOLS" | "LINES" | "OVERLAYS" | "SHEETS" | "TIME_CYCLES" | "SCALING";
  const isSeedModalOpen = activeToolbarPanel === "SEEDS";
  const isSutraScaleModalOpen = activeToolbarPanel === "SUTRASCALE";
  const openMenu: DropdownMenuKey =
    activeToolbarPanel === "TIMEFRAME" ||
    activeToolbarPanel === "TOOLS" ||
    activeToolbarPanel === "LINES" ||
    activeToolbarPanel === "OVERLAYS" ||
    activeToolbarPanel === "SHEETS" ||
    activeToolbarPanel === "TIME_CYCLES" ||
    activeToolbarPanel === "SCALING"
      ? activeToolbarPanel
      : "NONE";


  const [isBarCollapsed, setIsBarCollapsed] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isRenameManagerOpen, setIsRenameManagerOpen] = useState(false);
  const [quickRenameTarget, setQuickRenameTarget] = useState<QuickRenameTarget | null>(null);

  const { getLabel, getDefaultLabel, hasCustomLabel, customCount: customLabelCount } = useMenuLabels();

  const onRenameContext = (key: string, fallbackDefault?: string, contextTitle?: string) => (
    e: React.MouseEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const def = getDefaultLabel(key, fallbackDefault);
    const cur = getLabel(key, def);
    setQuickRenameTarget({
      key,
      defaultLabel: def,
      currentLabel: cur,
      contextTitle: contextTitle || def,
    });
  };

  const setOpenMenu = (next: DropdownMenuKey | ((prev: DropdownMenuKey) => DropdownMenuKey)) => {
    const resolved = typeof next === "function" ? next(openMenu) : next;
    setIsMoreMenuOpen(false);
    MenuBarController.openPanel(resolved);
  };
  const setIsSeedModalOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(isSeedModalOpen) : next;
    setIsMoreMenuOpen(false);
    MenuBarController.openPanel(resolved ? "SEEDS" : "NONE");
  };
  const setIsSutraScaleModalOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === "function" ? next(isSutraScaleModalOpen) : next;
    setIsMoreMenuOpen(false);
    MenuBarController.openPanel(resolved ? "SUTRASCALE" : "NONE");
  };
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  // Dedicated UI Support Team layout observer: broadcasts live --gann-toolbar-bottom / --gann-toolbar-left
  const barLayout = useMenuBarLayout(toolbarRef, showTopAxis, showLeftAxis, isBarCollapsed);

  // Close tiny utility popover (More) on outside click or Escape
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [isMoreMenuOpen]);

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
    <>
    <div
      id="gann-drafting-toolbar"
      ref={toolbarRef}
      style={MenuBarUISupport.getFloatingBarStyle({
        showTopAxis,
        showLeftAxis,
        showRightAxis,
        isCollapsed: isBarCollapsed,
      })}
    >
      {/* 1-Click Collapse / Expand Capsule (Figma UI3 Canvas-Priority) */}
      <button
        onClick={() => {
          MenuBarController.closeAll();
          setIsMoreMenuOpen(false);
          setIsBarCollapsed((prev) => !prev);
        }}
        style={{
          ...MenuBarUISupport.getFrontlinePillStyle({
            active: isBarCollapsed,
            iconOnly: !isBarCollapsed,
          }),
          padding: isBarCollapsed ? "0 7px" : "0 6px",
          fontWeight: "bold",
          color: "#1E332A",
        }}
        title={
          isBarCollapsed
            ? "Expand K&E 8×8 Menu Bar"
            : "Collapse Menu Bar into a tiny corner pill for maximum graph visibility"
        }
      >
        <span>{isBarCollapsed ? "K&E 8×8 ▸" : "◂"}</span>
      </button>

      {!isBarCollapsed && (
      <>
      {/* Compact Symbol & Timeframe Capsule (TradingView Supercharts Style) */}
      <div style={{ display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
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
            maxWidth: barLayout.isCompactViewport ? "118px" : "148px",
            height: "26px",
            padding: "0 5px",
            fontSize: "10.5px",
            fontFamily: MenuBarUISupport.theme.fontMono,
            fontWeight: "bold",
            backgroundColor: "rgba(255, 255, 255, 0.88)",
            color: "#1B5E20",
            border: "1px solid rgba(74, 120, 102, 0.42)",
            borderRadius: "5px",
            cursor: "pointer",
            outline: "none",
          }}
          title={
            coordinatorState.metadata
              ? `${coordinatorState.metadata.symbol} · ${coordinatorState.metadata.timeframe} · ${coordinatorState.metadata.totalBars.toLocaleString()} bars (${coordinatorState.metadata.startDate} to ${coordinatorState.metadata.endDate})`
              : "Select active financial series from master DuckDB vault (NSE Index, MCX Energy, MCX Base Metals; Bullion excluded)"
          }
        >
          {coordinatorState.availableSeries.length > 0 ? (
            coordinatorState.availableSeries.map((s) => (
              <option key={s.seriesId || s.symbol} value={s.symbol}>
                {s.symbol} [{s.exchange}]
              </option>
            ))
          ) : (
            <option value="NIFTY 50">NIFTY 50 [NSE]</option>
          )}
        </select>

      </div>

      <div style={MenuBarUISupport.getHairlineDividerStyle()} />

      {/* TIER 1 FRONTLINE SHELVES (Ultra-Compact Single Row) */}
      <div
        ref={menuContainerRef}
        style={{ position: "relative", display: "flex", alignItems: "center", gap: "3px" }}
      >
        {/* 0. FRONTLINE TIMEFRAME MENU (Driven by MenuBarController + Renameable) */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              setIsMoreMenuOpen(false);
              MenuBarController.toggleFrontline("TIMEFRAME");
            }}
            onContextMenu={onRenameContext("frontline.TIMEFRAME", "TF", "Frontline Timeframe Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "TIMEFRAME",
              accentColor: "#1B5E20",
              activeBg: "#E8F5E9",
            })}
            title={`Active Timeframe: ${getLabel(`timeframe.${coordinatorState.activeTimeframe}`, coordinatorState.activeTimeframe)} — Click to switch (1D, 1W, 1M, 15m, 5m, 1m) (Right-click to rename)`}
          >
            {!barLayout.isCompactViewport && (
              <span style={{ opacity: 0.78 }}>{getLabel("frontline.TIMEFRAME", "TF")}</span>
            )}
            <span>{getLabel(`timeframe.${coordinatorState.activeTimeframe}`, coordinatorState.activeTimeframe)}</span>
            <span style={{ fontSize: "8px", opacity: 0.75 }}>▾</span>
          </button>

          {openMenu === "TIMEFRAME" && (
            <div
              style={{
                ...MenuBarUISupport.getPopoverStyle({ width: "136px" }),
                gap: "4px",
                padding: "6px",
              }}
            >
              <div
                onContextMenu={onRenameContext("timeframe.HEADER", "TIMEFRAME", "Timeframe Shelf Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "8.5px",
                  fontWeight: "bold",
                  color: "#1B5E20",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.25)",
                  paddingBottom: "3px",
                  letterSpacing: "0.4px",
                }}
              >
                {getLabel("timeframe.HEADER", "TIMEFRAME")}
              </div>
              {(["1D", "1W", "1M", "15m", "5m", "1m"] as DisplayTimeframe[]).map((tf) => {
                const isActive = coordinatorState.activeTimeframe === tf;
                const tfKey = `timeframe.${tf}`;
                return (
                  <button
                    key={tf}
                    onClick={() => {
                      DataDisplayCoordinator.setTimeframe(tf);
                      MenuBarController.closeAll();
                    }}
                    onContextMenu={onRenameContext(tfKey, tf, `Timeframe Option: ${tf}`)}
                    title={`Switch to ${tf} (Right-click to rename)`}
                    style={{
                      ...buttonStyle,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      width: "100%",
                      padding: "4px 7px",
                      fontSize: "10px",
                      backgroundColor: isActive ? "#1B5E20" : "#FFFFFF",
                      color: isActive ? "#FFFFFF" : "#1E2A24",
                      borderColor: isActive ? "#0D3311" : "rgba(74, 120, 102, 0.30)",
                      fontWeight: isActive ? "bold" : "normal",
                    }}
                  >
                    <span>{getLabel(tfKey, tf)}</span>
                    {isActive && <span style={{ fontSize: "9px" }}>✓</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {/* 1. DEDICATED TOOLS SECTION */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              setOpenMenu((prev) => (prev === "TOOLS" ? "NONE" : "TOOLS"));
            }}
            onContextMenu={onRenameContext("frontline.TOOLS", "Tools", "Frontline Tools Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "TOOLS" || isAnglePanelOpen,
              armed: isAngleDrawMode || activeSeedTool !== "NONE",
            })}
            title="Tools Shelf: Gann Angles (8*1–1*8), Manual Seeds, Crosshair, SutraScale Verifier & Analysis Tools (Right-click to rename)"
          >
            🛠 {getLabel("frontline.TOOLS", "Tools")}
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
              {/* Sub-Shelf (a): Drawing & Anchor Tools */}
              <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                <div
                  onContextMenu={onRenameContext("tools.sub.DRAWING_ANCHOR", "(a) Drawing & Anchor Tools", "Tools Sub-Shelf (a) Header")}
                  title="Right-click to rename"
                  style={{ fontSize: "8.5px", fontWeight: "bold", color: "#2E7D32", letterSpacing: "0.4px", textTransform: "uppercase" }}
                >
                  {getLabel("tools.sub.DRAWING_ANCHOR", "(a) Drawing & Anchor Tools")}
                </div>
                <button
                  onClick={() => {
                    setAnglePanelOpen(!isAnglePanelOpen);
                  }}
                  onContextMenu={onRenameContext("tools.GANN_ANGLES", "Gann Angles (8*1 – 1*8)", "Gann Angles Tool")}
                  title="Right-click to rename"
                  style={{
                    ...buttonStyle,
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 8px",
                    backgroundColor: isAngleDrawMode ? "#FEE2E2" : isAnglePanelOpen ? "#E8F5E9" : "#FFFFFF",
                    borderColor: isAngleDrawMode ? "#DC2626" : isAnglePanelOpen ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: isAngleDrawMode ? "#991B1B" : "#1E2A24",
                    fontWeight: "bold",
                  }}
                >
                  <span>📐 {getLabel("tools.GANN_ANGLES", "Gann Angles (8*1 – 1*8)")}</span>
                  <span style={{ fontSize: "9.5px", opacity: 0.85 }}>
                    {isAngleDrawMode ? "ARMED" : customAnglesCount > 0 ? `${customAnglesCount} drawn` : isAnglePanelOpen ? "Open" : "Off"}
                  </span>
                </button>

                <button
                  onClick={() => MenuBarController.openPanel("SEEDS")}
                  onContextMenu={onRenameContext("tools.MANUAL_SEEDS", "Manual Seeds (Time + Price)", "Manual Seeds Tool")}
                  title="Right-click to rename"
                  style={{
                    ...buttonStyle,
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 8px",
                    backgroundColor: activeSeedTool !== "NONE" || activeCustomSeedPick ? "#FFF8E1" : lockedSeedCount > 0 ? "#E8F5E9" : "#FFFFFF",
                    borderColor: activeSeedTool !== "NONE" || activeCustomSeedPick ? "#FFA000" : lockedSeedCount > 0 ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                    color: activeSeedTool !== "NONE" || activeCustomSeedPick ? "#B78103" : "#1E2A24",
                    fontWeight: "bold",
                  }}
                >
                  <span>🌱 {getLabel("tools.MANUAL_SEEDS", "Manual Seeds (Time + Price)")}</span>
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
                  onContextMenu={onRenameContext("tools.CROSSHAIR", "Precision Crosshair", "Precision Crosshair Tool")}
                  title="Right-click to rename"
                  style={{
                    ...buttonStyle,
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 8px",
                    backgroundColor: showCrosshair ? "#E0F2F1" : "#FFFFFF",
                    borderColor: showCrosshair ? "#00796B" : "rgba(74, 120, 102, 0.35)",
                    color: showCrosshair ? "#004D40" : "#555",
                    fontWeight: showCrosshair ? "bold" : "normal",
                  }}
                >
                  <span>🎯 {getLabel("tools.CROSSHAIR", "Precision Crosshair")}</span>
                  <span style={{ fontSize: "9.5px" }}>{showCrosshair ? "ON" : "OFF"}</span>
                </button>
              </div>

              {/* Sub-Shelf (b): SutraScale */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                  borderTop: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingTop: "6px",
                }}
              >
                <div
                  onContextMenu={onRenameContext("tools.sub.SUTRASCALE", "(b) SutraScale", "Tools Sub-Shelf (b) Header")}
                  title="Right-click to rename"
                  style={{ fontSize: "8.5px", fontWeight: "bold", color: "#00695C", letterSpacing: "0.4px", textTransform: "uppercase" }}
                >
                  {getLabel("tools.sub.SUTRASCALE", "(b) SutraScale")}
                </div>
                <button
                  onClick={() => MenuBarController.openPanel("SUTRASCALE")}
                  onContextMenu={onRenameContext("tools.SUTRASCALE_VERIFIER", "SutraScale Verifier", "SutraScale Verifier Tool")}
                  title="Right-click to rename"
                  style={{
                    ...buttonStyle,
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 8px",
                    backgroundColor: scaleLockMode === "VIBRATION_LOCKED" ? "#E0F2F1" : "#E8F5E9",
                    borderColor: scaleLockMode === "VIBRATION_LOCKED" ? "#00796B" : "#2E7D32",
                    color: scaleLockMode === "VIBRATION_LOCKED" ? "#004D40" : "#1B5E20",
                    fontWeight: "bold",
                  }}
                >
                  <span>⚡ {getLabel("tools.SUTRASCALE_VERIFIER", "SutraScale Verifier")}</span>
                  <span style={{ fontSize: "9.5px" }}>
                    {scaleLockMode === "VIBRATION_LOCKED" ? "LOCKED" : "Open"}
                  </span>
                </button>
                <div style={{ fontSize: "8.5px", color: "#546E7A", lineHeight: 1.35, padding: "2px 2px" }}>
                  Active Scale: <strong>₹{Number(pricePerUnit.toFixed(4))}/sq</strong> ({scaleLockMode}). Indian markets only (gold/silver/bullion excluded).
                </div>
              </div>

              {/* Sub-Shelf (c): Analysis Tools */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                  borderTop: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingTop: "6px",
                }}
              >
                <div
                  onContextMenu={onRenameContext("tools.sub.ANALYSIS", "(c) Analysis Tools", "Tools Sub-Shelf (c) Header")}
                  title="Right-click to rename"
                  style={{ fontSize: "8.5px", fontWeight: "bold", color: "#37474F", letterSpacing: "0.4px", textTransform: "uppercase" }}
                >
                  {getLabel("tools.sub.ANALYSIS", "(c) Analysis Tools")}
                </div>
                {actionModuleTools.length > 0 ? (
                  actionModuleTools.map((tool) => {
                    const isActive = tool.isActive ? tool.isActive(GridBridge) : false;
                    const toolKey = `tools.module.${tool.id}`;
                    return (
                      <button
                        key={`${tool.moduleId}-${tool.id}`}
                        onClick={() => {
                          tool.onClick(GridBridge);
                          MenuBarController.closeAll();
                        }}
                        onContextMenu={onRenameContext(toolKey, tool.label, `Analysis Tool: ${tool.label}`)}
                        style={{
                          ...buttonStyle,
                          display: "flex",
                          alignItems: "center",
                          width: "100%",
                          justifyContent: "space-between",
                          padding: "6px 8px",
                          backgroundColor: isActive ? "#E8F5E9" : "#FFFFFF",
                          borderColor: isActive ? "#2E7D32" : "rgba(74, 120, 102, 0.35)",
                          color: isActive ? "#1B5E20" : "#2C3E35",
                          fontWeight: isActive ? "bold" : "normal",
                        }}
                        title={`${tool.title || tool.label} (Right-click to rename)`}
                      >
                        <span>
                          {tool.icon && <span style={{ marginRight: 5 }}>{tool.icon}</span>}
                          {getLabel(toolKey, tool.label)}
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
            </div>
          )}
        </div>

        {/* 1b. DEDICATED FRONTLINE LINE TOOLS MENU (Driven by MenuBarController + LineToolsEngine) */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              MenuBarController.toggleFrontline("LINES");
            }}
            onContextMenu={onRenameContext("frontline.LINES", "Lines", "Frontline Lines Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "LINES" || lineDrawings.length > 0,
              armed: activeLineTool !== "NONE",
              accentColor: "#0F766E",
              activeBg: "#CCFBF1",
            })}
            title="Independent Line Tools: Standard Trendline, Horizontal Line & Vertical Line (Right-click to rename)"
          >
            <span>╱</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.LINES", "Lines")}</span>}
            {lineDrawings.length > 0 && (
              <span style={MenuBarUISupport.getBadgeStyle("#0F766E", "#FFFFFF")}>
                {lineDrawings.length}
              </span>
            )}
            {activeLineTool !== "NONE" ? " ●" : ""}
          </button>

          {openMenu === "LINES" && (
            <div
              style={{
                position: "absolute",
                top: "100%",
                left: 0,
                marginTop: "6px",
                width: "242px",
                backgroundColor: "#FAF9F5",
                border: "1.5px solid #0F766E",
                borderRadius: "6px",
                padding: "8px",
                boxShadow: "0 8px 24px rgba(30, 42, 36, 0.22)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                gap: "5px",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              <div
                onContextMenu={onRenameContext("lines.HEADER", "LINE TOOLS", "Lines Shelf Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9px",
                  fontWeight: "bold",
                  color: "#0F766E",
                  borderBottom: "1px solid rgba(15, 118, 110, 0.25)",
                  paddingBottom: "3px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span>{getLabel("lines.HEADER", "LINE TOOLS")}</span>
                <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                  {activeLineTool !== "NONE"
                    ? "ARMED"
                    : lineDrawings.length > 0
                    ? `${lineDrawings.length} drawn`
                    : "OFF"}
                </span>
              </div>

              {LINE_TOOL_MENU_ITEMS.map((lt) => {
                const isArmed = activeLineTool === lt.id;
                const ltKey = `lines.${lt.id}`;
                return (
                  <button
                    key={`menu-${lt.id}`}
                    onClick={() => MenuBarController.toggleLineTool(lt.id)}
                    onContextMenu={onRenameContext(ltKey, lt.label, `Line Tool: ${lt.label}`)}
                    title={`${lt.desc} (Right-click to rename)`}
                    style={{
                      ...buttonStyle,
                      display: "flex",
                      alignItems: "center",
                      width: "100%",
                      justifyContent: "space-between",
                      padding: "6px 9px",
                      fontSize: "10px",
                      backgroundColor: isArmed ? lt.activeBg : "#FFFFFF",
                      borderColor: isArmed ? lt.color : "rgba(15, 118, 110, 0.35)",
                      color: isArmed ? lt.color : "#1E2A24",
                      fontWeight: isArmed ? "bold" : "normal",
                    }}
                  >
                    <span>
                      <span style={{ marginRight: "6px", fontWeight: "bold", color: lt.color }}>
                        {lt.icon}
                      </span>
                      {getLabel(ltKey, lt.label)}
                    </span>
                    <span style={{ fontSize: "9px", opacity: isArmed ? 1 : 0.72 }}>
                      {isArmed ? "● ARMED" : "Draw"}
                    </span>
                  </button>
                );
              })}

              {(selectedLineId || lineDrawings.length > 0) && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                    paddingTop: "4px",
                    borderTop: "1px solid rgba(15, 118, 110, 0.20)",
                  }}
                >
                  {lineDrawings.length > 0 && (
                    <div
                      style={{
                        maxHeight: "96px",
                        overflowY: "auto",
                        display: "flex",
                        flexDirection: "column",
                        gap: "2px",
                      }}
                    >
                      {lineDrawings.map((ln, idx) => {
                        const isSel = ln.id === selectedLineId;
                        const icon = ln.type === "HORIZONTAL" ? "─" : ln.type === "VERTICAL" ? "│" : "╱";
                        const name = ln.type === "HORIZONTAL" ? "Horizontal" : ln.type === "VERTICAL" ? "Vertical" : "Trendline";
                        return (
                          <div
                            key={ln.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "2px 5px",
                              borderRadius: "3px",
                              fontSize: "8.5px",
                              backgroundColor: isSel ? "#EEF2FF" : "#FFFFFF",
                              border: `1px solid ${isSel ? ln.color : "rgba(15, 118, 110, 0.22)"}`,
                            }}
                          >
                            <span style={{ color: "#1E2A24", fontWeight: isSel ? "bold" : "normal" }}>
                              <span style={{ color: ln.color, fontWeight: "bold", marginRight: "4px" }}>{icon}</span>
                              {name} #{idx + 1}
                            </span>
                            <button
                              onClick={() => useGridState.getState().deleteLineDrawing(ln.id)}
                              title={`Delete ${name} #${idx + 1} (undoable with Ctrl+Z)`}
                              style={{
                                border: "none",
                                background: "transparent",
                                color: "#DC2626",
                                cursor: "pointer",
                                fontWeight: "bold",
                                fontSize: "9.5px",
                                padding: "0 4px",
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: "4px" }}>
                    {selectedLineId && (
                      <button
                        onClick={() => MenuBarController.removeSelectedLine()}
                        title="Delete the currently selected line (or press Delete)"
                        style={{
                          ...buttonStyle,
                          flex: 1,
                          justifyContent: "center",
                          padding: "4px 6px",
                          fontSize: "8.5px",
                          backgroundColor: "#FEF2F2",
                          borderColor: "#DC2626",
                          color: "#B91C1C",
                          fontWeight: "bold",
                        }}
                      >
                        🗑 Delete Selected
                      </button>
                    )}
                    {lineDrawings.length > 0 && (
                      <button
                        onClick={() => MenuBarController.clearAllLines()}
                        title="Delete all independent lines (undoable with Ctrl+Z)"
                        style={{
                          ...buttonStyle,
                          flex: 1,
                          justifyContent: "center",
                          padding: "4px 6px",
                          fontSize: "8.5px",
                          backgroundColor: "#FFFFFF",
                          borderColor: "rgba(185, 28, 28, 0.45)",
                          color: "#991B1B",
                        }}
                      >
                        Delete All ({lineDrawings.length})
                      </button>
                    )}
                  </div>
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
          onContextMenu={onRenameContext("frontline.SEEDS", "Seeds", "Frontline Seeds Menu")}
          style={MenuBarUISupport.getFrontlinePillStyle({
            active: isSeedModalOpen || lockedSeedCount > 0,
            armed: activeSeedTool !== "NONE" || Boolean(activeCustomSeedPick),
            accentColor: "#1B5E20",
            activeBg: "#E8F5E9",
          })}
          title="Manual Seeds (Primary Lowest/Highest + Custom Seeds) (Right-click to rename)"
        >
          <span>📍</span>
          {!barLayout.isCompactViewport && <span>{getLabel("frontline.SEEDS", "Seeds")}</span>}
          {lockedSeedCount > 0 && (
            <span style={MenuBarUISupport.getBadgeStyle("#1B5E20", "#FFFFFF")}>
              {lockedSeedCount}
            </span>
          )}
        </button>

        {/* Fixed-Width Transactional Undo (Ctrl+Z) & Redo (Ctrl+Y / Ctrl+Shift+Z) — zero bar resize */}
        <button
          disabled={undoStack.length === 0}
          onClick={() => MenuBarController.executeUndo()}
          style={MenuBarUISupport.getHistoryPillStyle({
            active: undoStack.length > 0,
            accentColor: "#92400E",
            activeBg: "#FFFBEB",
          })}
          title={
            undoStack.length > 0
              ? `Undo: ${undoStack[undoStack.length - 1].label} (Ctrl+Z)`
              : "Nothing to undo (Ctrl+Z)"
          }
        >
          <span>↩</span>
          <span style={MenuBarUISupport.getHistoryCountBadgeStyle(undoStack.length > 0, "#D97706")}>
            {undoStack.length}
          </span>
        </button>

        <button
          disabled={redoStack.length === 0}
          onClick={() => MenuBarController.executeRedo()}
          style={MenuBarUISupport.getHistoryPillStyle({
            active: redoStack.length > 0,
            accentColor: "#0F766E",
            activeBg: "#F0FDFA",
          })}
          title={
            redoStack.length > 0
              ? `Redo: ${redoStack[redoStack.length - 1].label} (Ctrl+Y / Ctrl+Shift+Z)`
              : "Nothing to redo (Ctrl+Y / Ctrl+Shift+Z)"
          }
        >
          <span>↪</span>
          <span style={MenuBarUISupport.getHistoryCountBadgeStyle(redoStack.length > 0, "#0F766E")}>
            {redoStack.length}
          </span>
        </button>

        {/* 2. DEDICATED OVERLAYS SECTION */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => {
              setIsSeedModalOpen(false);
              setOpenMenu((prev) => (prev === "OVERLAYS" ? "NONE" : "OVERLAYS"));
            }}
            onContextMenu={onRenameContext("frontline.OVERLAYS", "Overlays", "Frontline Overlays Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "OVERLAYS" || activeOverlayCount > 0,
            })}
            title="Overlays Shelf: Chart Mode, Patterns, Volume, 1x1 Ray, Genesis Nodes, 3-Day Swings, Octave Levels & Axis Rulers (Right-click to rename)"
          >
            <span>🗂</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.OVERLAYS", "Overlays")}</span>}
            {activeOverlayCount > 0 && (
              <span style={MenuBarUISupport.getBadgeStyle("#1B5E20", "#FFFFFF")}>
                {activeOverlayCount}
              </span>
            )}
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
                onContextMenu={onRenameContext("overlays.sec.CHART_MODE", "CHART DISPLAY MODE", "Chart Display Mode Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                }}
              >
                {getLabel("overlays.sec.CHART_MODE", "CHART DISPLAY MODE")}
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
                onContextMenu={onRenameContext("overlays.sec.GANN_OVERLAYS", "GANN & CHART OVERLAYS", "Gann & Chart Overlays Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "2px",
                }}
              >
                {getLabel("overlays.sec.GANN_OVERLAYS", "GANN & CHART OVERLAYS")}
              </div>

              <button
                onClick={() => setShowPatterns(!showPatterns)}
                onContextMenu={onRenameContext("overlays.PATTERNS", "Candlestick Patterns", "Candlestick Patterns Toggle")}
                title="Right-click to rename"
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
                <span>🕯️ {getLabel("overlays.PATTERNS", "Candlestick Patterns")}</span>
                <span>{showPatterns ? "✓ ON" : "OFF"}</span>
              </button>

              <button
                onClick={() => setShowVolumeBars(!showVolumeBars)}
                onContextMenu={onRenameContext("overlays.VOLUME", "Volume Histogram", "Volume Histogram Toggle")}
                title="Right-click to rename"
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
                <span>📊 {getLabel("overlays.VOLUME", "Volume Histogram")}</span>
                <span>{showVolumeBars ? "✓ ON" : "OFF"}</span>
              </button>

              <button
                onClick={() => setShowGannRay(!showGannRay)}
                onContextMenu={onRenameContext("overlays.GANN_RAY", "Origin 1×1 (45°) Ray", "Origin 1x1 Ray Toggle")}
                title="Right-click to rename"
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
                <span>📏 {getLabel("overlays.GANN_RAY", "Origin 1×1 (45°) Ray")}</span>
                <span>{showGannRay ? "✓ ON" : "OFF"}</span>
              </button>

              {/* Modular Gann Visual Overlays (Genesis Nodes, 3-Day Swings, Octave Levels) */}
              {overlayModuleTools.map((tool) => {
                const isActive = tool.isActive ? tool.isActive(GridBridge) : false;
                const ovKey = `overlays.module.${tool.id}`;
                return (
                  <button
                    key={`${tool.moduleId}-${tool.id}`}
                    onClick={() => tool.onClick(GridBridge)}
                    onContextMenu={onRenameContext(ovKey, tool.label, `Overlay: ${tool.label}`)}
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
                    title={`${tool.title || tool.label} (Right-click to rename)`}
                  >
                    <span>
                      {tool.icon && <span style={{ marginRight: 5 }}>{tool.icon}</span>}
                      {getLabel(ovKey, tool.label)}
                    </span>
                    <span>{isActive ? "✓ ON" : "OFF"}</span>
                  </button>
                );
              })}

              {(showPatterns || showVolumeBars || showGannRay || activeOverlayCount > 0) && (
                <button
                  onClick={() => {
                    if (showPatterns) setShowPatterns(false);
                    if (showVolumeBars) setShowVolumeBars(false);
                    if (showGannRay) setShowGannRay(false);
                    for (const tool of overlayModuleTools) {
                      if (tool.isActive && tool.isActive(GridBridge)) {
                        tool.onClick(GridBridge);
                      }
                    }
                  }}
                  title="Delete / clear all active Gann & chart overlays at once"
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "center",
                    padding: "5px 8px",
                    marginTop: "2px",
                    fontSize: "9.5px",
                    backgroundColor: "#FEF2F2",
                    borderColor: "#DC2626",
                    color: "#B91C1C",
                    fontWeight: "bold",
                  }}
                >
                  🗑 Delete All Overlays
                </button>
              )}

              {/* Sub-group C: Four-Sided Axis Rulers */}
              <div
                onContextMenu={onRenameContext("overlays.sec.AXIS_RULERS", "AXIS RULERS", "Axis Rulers Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "2px",
                }}
              >
                {getLabel("overlays.sec.AXIS_RULERS", "AXIS RULERS")}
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
            onContextMenu={onRenameContext("frontline.SHEETS", "Sheet", "Frontline Transparent Sheet Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "SHEETS" || transparentOverlay.enabled || master360Circle.enabled,
              accentColor: "#0F766E",
              activeBg: "#CCFBF1",
            })}
            title="Transparent Sheet Overlay: General (Sq 52/90/144/Circle 360), Permanent Charts (8–19), Master 360° Circle Chart (Right-click to rename)"
          >
            <span>🪟</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.SHEETS", "Sheet")}</span>}
            {(transparentOverlay.enabled || master360Circle.enabled) && (
              <span style={MenuBarUISupport.getBadgeStyle("#0F766E", "#FFFFFF")}>ON</span>
            )}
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
                onContextMenu={onRenameContext("sheets.sec.GENERAL", "GENERAL OVERLAY SHEETS", "General Overlay Sheets Header")}
                title="Right-click to rename"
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
                <span>{getLabel("sheets.sec.GENERAL", "GENERAL OVERLAY SHEETS")}</span>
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
                const stKey = `sheets.${st}`;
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
                    onContextMenu={onRenameContext(stKey, spec.label, `Overlay Sheet: ${spec.label}`)}
                    title={`${spec.desc} (Right-click to rename)`}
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
                    <span>{getLabel(stKey, spec.label)}</span>
                    <span style={{ fontSize: "9px", opacity: isActive ? 1 : 0.72 }}>
                      {isActive ? "✓ ON" : st === "CIRCLE360" ? "360°" : `${spec.units}×${spec.units}`}
                    </span>
                  </button>
                );
              })}

              {/* PERMANENT CHART (N×N): 8, 9, 10, 12, 16, 19 (361), Custom */}
              <div
                onContextMenu={onRenameContext("sheets.sec.PERMANENT", "PERMANENT CHART (N×N)", "Permanent Chart Header")}
                title="Right-click to rename"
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
                <span>{getLabel("sheets.sec.PERMANENT", "PERMANENT CHART (N×N)")}</span>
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
                <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                  {OVERLAY_PRICE_MULTIPLIERS.map((m) => {
                    const isActive = Math.abs(transparentOverlay.priceMultiplier - m) < 0.0001;
                    return (
                      <button
                        key={m}
                        onClick={() => updateTransparentOverlay({ priceMultiplier: m })}
                        style={{
                          ...buttonStyle,
                          padding: "3px 8px",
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
                    placeholder="Custom (e.g. 2)"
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
                    style={{
                      flex: 1,
                      minWidth: "60px",
                      padding: "3px 5px",
                      fontSize: "8.5px",
                      fontFamily: "'Courier New', Courier, monospace",
                      border: "1px solid rgba(15, 118, 110, 0.45)",
                      borderRadius: "3px",
                    }}
                    title="Enter custom Price-Unit Multiplier and press Set or Enter"
                  />
                  <button
                    onClick={() => {
                      const v = parseFloat(customOverlayMult);
                      if (Number.isFinite(v) && v > 0) {
                        updateTransparentOverlay({ priceMultiplier: v });
                        setCustomOverlayMult("");
                      }
                    }}
                    style={{
                      ...buttonStyle,
                      padding: "3px 7px",
                      fontSize: "8.5px",
                      backgroundColor: "#CCFBF1",
                      borderColor: "#0F766E",
                      color: "#0F766E",
                      fontWeight: "bold",
                    }}
                    title="Apply custom Price Multiplier"
                  >
                    Custom
                  </button>
                </div>
              </div>

              {/* Compact W.D. Gann Edge-to-Edge Tiling Controls: Time [1x 2x 3x +] | Price [1x 2x 3x +] */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  paddingTop: "4px",
                  borderTop: "1px solid rgba(15, 118, 110, 0.18)",
                  fontSize: "8.5px",
                  color: "#37474F",
                }}
              >
                {/* Time Repeat Row */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                  <span style={{ fontWeight: "bold", minWidth: "38px" }}>Time:</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "3px", flex: 1, justifyContent: "flex-end" }}>
                    {[1, 2, 3].map((r) => {
                      const active = (transparentOverlay.timeRepeat ?? 1) === r;
                      return (
                        <button
                          key={`t-${r}`}
                          onClick={() => updateTransparentOverlay({ timeRepeat: r })}
                          title={`Extend overlay ${r}x East in Time (edge-to-edge identical squares)`}
                          style={{
                            ...buttonStyle,
                            padding: "2px 6px",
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
                    {(transparentOverlay.timeRepeat ?? 1) > 3 && (
                      <span
                        style={{
                          padding: "2px 6px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          borderRadius: "3px",
                          backgroundColor: "#0F766E",
                          color: "#FFFFFF",
                          border: "1px solid #0F766E",
                        }}
                      >
                        {transparentOverlay.timeRepeat}x
                      </span>
                    )}
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          timeRepeat: Math.max(1, (transparentOverlay.timeRepeat ?? 1) - 1),
                        })
                      }
                      disabled={(transparentOverlay.timeRepeat ?? 1) <= 1}
                      title="Remove -1 Time layer (minimum 1x)"
                      style={{
                        ...buttonStyle,
                        padding: "2px 7px",
                        fontSize: "9.5px",
                        fontWeight: "bold",
                        backgroundColor: "#F0FDFA",
                        color: "#0F766E",
                        borderColor: "#0F766E",
                        opacity: (transparentOverlay.timeRepeat ?? 1) <= 1 ? 0.45 : 1,
                        cursor: (transparentOverlay.timeRepeat ?? 1) <= 1 ? "not-allowed" : "pointer",
                      }}
                    >
                      −
                    </button>
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          timeRepeat: Math.min(12, (transparentOverlay.timeRepeat ?? 1) + 1),
                        })
                      }
                      disabled={(transparentOverlay.timeRepeat ?? 1) >= 12}
                      title="Add +1 Time layer East (up to 12x, edge-to-edge)"
                      style={{
                        ...buttonStyle,
                        padding: "2px 7px",
                        fontSize: "9.5px",
                        fontWeight: "bold",
                        backgroundColor: "#CCFBF1",
                        color: "#0F766E",
                        borderColor: "#0F766E",
                        opacity: (transparentOverlay.timeRepeat ?? 1) >= 12 ? 0.45 : 1,
                        cursor: (transparentOverlay.timeRepeat ?? 1) >= 12 ? "not-allowed" : "pointer",
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Price Repeat Row */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                  <span style={{ fontWeight: "bold", minWidth: "38px" }}>Price:</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "3px", flex: 1, justifyContent: "flex-end" }}>
                    {[1, 2, 3].map((r) => {
                      const active = (transparentOverlay.priceRepeat ?? 1) === r;
                      return (
                        <button
                          key={`p-${r}`}
                          onClick={() => updateTransparentOverlay({ priceRepeat: r })}
                          title={`Extend overlay ${r}x North/South in Price (same ₹/sq, clamped >= ₹0)`}
                          style={{
                            ...buttonStyle,
                            padding: "2px 6px",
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
                    {(transparentOverlay.priceRepeat ?? 1) > 3 && (
                      <span
                        style={{
                          padding: "2px 6px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          borderRadius: "3px",
                          backgroundColor: "#1D4ED8",
                          color: "#FFFFFF",
                          border: "1px solid #1D4ED8",
                        }}
                      >
                        {transparentOverlay.priceRepeat}x
                      </span>
                    )}
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          priceRepeat: Math.max(1, (transparentOverlay.priceRepeat ?? 1) - 1),
                        })
                      }
                      disabled={(transparentOverlay.priceRepeat ?? 1) <= 1}
                      title="Remove -1 Price layer (minimum 1x)"
                      style={{
                        ...buttonStyle,
                        padding: "2px 7px",
                        fontSize: "9.5px",
                        fontWeight: "bold",
                        backgroundColor: "#EFF6FF",
                        color: "#1D4ED8",
                        borderColor: "#1D4ED8",
                        opacity: (transparentOverlay.priceRepeat ?? 1) <= 1 ? 0.45 : 1,
                        cursor: (transparentOverlay.priceRepeat ?? 1) <= 1 ? "not-allowed" : "pointer",
                      }}
                    >
                      −
                    </button>
                    <button
                      onClick={() =>
                        updateTransparentOverlay({
                          priceRepeat: Math.min(12, (transparentOverlay.priceRepeat ?? 1) + 1),
                        })
                      }
                      disabled={(transparentOverlay.priceRepeat ?? 1) >= 12}
                      title="Add +1 Price layer North/South (up to 12x, clamped >= ₹0)"
                      style={{
                        ...buttonStyle,
                        padding: "2px 7px",
                        fontSize: "9.5px",
                        fontWeight: "bold",
                        backgroundColor: "#DBEAFE",
                        color: "#1D4ED8",
                        borderColor: "#1D4ED8",
                        opacity: (transparentOverlay.priceRepeat ?? 1) >= 12 ? 0.45 : 1,
                        cursor: (transparentOverlay.priceRepeat ?? 1) >= 12 ? "not-allowed" : "pointer",
                      }}
                    >
                      +
                    </button>
                  </div>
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
                  onClick={() =>
                    updateTransparentOverlay({ enabled: false, timeRepeat: 1, priceRepeat: 1 })
                  }
                  title="Delete / remove the active Transparent Overlay Sheet and reset tiling"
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
                  🗑 Delete Overlay Sheet
                </button>
              )}

              {/* INTEGRATED MASTER SHEET: Master Chart 360 Circle */}
              <div
                style={{
                  marginTop: "2px",
                  paddingTop: "6px",
                  borderTop: "1.5px solid rgba(4, 120, 87, 0.30)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "5px",
                }}
              >
                <div
                  onContextMenu={onRenameContext("sheets.sec.MASTER360", "MASTER 360° CIRCLE CHART", "Master 360 Circle Header")}
                  title="Right-click to rename"
                  style={{
                    fontSize: "9.5px",
                    fontWeight: "bold",
                    color: "#047857",
                    borderBottom: "1px solid rgba(4, 120, 87, 0.22)",
                    paddingBottom: "3px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span>{getLabel("sheets.sec.MASTER360", "MASTER 360° CIRCLE CHART")}</span>
                  <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
                    {master360Circle.enabled
                      ? `${master360Circle.scaleFactor ?? 1}× • ${master360Circle.timeRepeat ?? 1}×${master360Circle.priceRepeat ?? 1}`
                      : "OFF"}
                  </span>
                </div>

                <button
                  onClick={() => toggleMaster360Circle()}
                  onContextMenu={onRenameContext("sheets.MASTER360", "Master Chart 360 Circle", "Master Chart 360 Circle Toggle")}
                  title="W.D. Gann Master 360° Circle Chart attached to Quadrant I and ₹/sq scale. (Right-click to rename)"
                  style={{
                    ...buttonStyle,
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                    justifyContent: "space-between",
                    padding: "6px 10px",
                    fontSize: "10px",
                    backgroundColor: master360Circle.enabled ? "#047857" : "#FFFFFF",
                    color: master360Circle.enabled ? "#FFFFFF" : "#1E2A24",
                    borderColor: master360Circle.enabled ? "#047857" : "rgba(4, 120, 87, 0.40)",
                    fontWeight: master360Circle.enabled ? "bold" : "normal",
                  }}
                >
                  <span>{getLabel("sheets.MASTER360", "Master Chart 360 Circle")}</span>
                  <span style={{ fontSize: "9px", opacity: master360Circle.enabled ? 1 : 0.72 }}>
                    {master360Circle.enabled ? "✓ ON" : "360°"}
                  </span>
                </button>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "8.5px",
                    color: "#312E81",
                  }}
                >
                  <span style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>360 Opacity:</span>
                  <input
                    type="range"
                    min={15}
                    max={60}
                    step={5}
                    value={Math.round(master360Circle.opacity * 100)}
                    onChange={(e) =>
                      updateMaster360Circle({ opacity: Number(e.target.value) / 100 })
                    }
                    style={{ flex: 1, accentColor: "#312E81", cursor: "pointer" }}
                  />
                  <span style={{ width: "28px", textAlign: "right", fontWeight: "bold", color: "#312E81" }}>
                    {Math.round(master360Circle.opacity * 100)}%
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "4px",
                    fontSize: "8.5px",
                    color: "#312E81",
                  }}
                >
                  <span style={{ whiteSpace: "nowrap", fontWeight: "bold" }}>360 Size:</span>
                  {([1, 2, 4, 5] as const).map((sf) => {
                    const isSf = (master360Circle.scaleFactor ?? 1) === sf;
                    return (
                      <button
                        key={sf}
                        onClick={() => updateMaster360Circle({ scaleFactor: sf })}
                        title={`Isotropic 1:1 grid scale (${sf}× = ${72 * sf}×${72 * sf} squares per 360° cycle)`}
                        style={{
                          ...buttonStyle,
                          flex: 1,
                          justifyContent: "center",
                          padding: "2px 4px",
                          fontSize: "8.5px",
                          backgroundColor: isSf ? "#312E81" : "#FFFFFF",
                          color: isSf ? "#FFFFFF" : "#312E81",
                          borderColor: isSf ? "#312E81" : "rgba(67, 56, 202, 0.35)",
                          fontWeight: isSf ? "bold" : "normal",
                        }}
                      >
                        {sf}×
                      </button>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "3px",
                    fontSize: "7.8px",
                    padding: "3px 5px",
                    borderRadius: "3px",
                    backgroundColor: "#F8FAFC",
                    border: "1px solid rgba(30, 41, 59, 0.16)",
                    fontWeight: "bold",
                  }}
                  title="Color code for Master Chart 360 Circle lines"
                >
                  <span style={{ color: "#047857" }}>□ 360 Box</span>
                  <span style={{ color: "#78350F" }}>━ H</span>
                  <span style={{ color: "#1D4ED8" }}>┃ V</span>
                  <span style={{ color: "#0E7490" }}>╋ 1/3,2/3</span>
                  <span style={{ color: "#EA580C" }}>╳ 45°</span>
                  <span style={{ color: "#DC2626" }}>━ 180°</span>
                </div>

                {/* Edge-to-Edge Cycle Repeat Controls (+ / −) for Master 360 Circle: Price (Y after 360°) & Time (X) */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "3px",
                    paddingTop: "3px",
                    borderTop: "1px solid rgba(67, 56, 202, 0.18)",
                    fontSize: "8.5px",
                    color: "#312E81",
                  }}
                >
                  {/* Price (Y-Axis) 360° Cycle Repeat */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                    <span style={{ fontWeight: "bold", minWidth: "44px" }}>Y-Cycle:</span>
                    <div style={{ display: "flex", alignItems: "center", gap: "3px", flex: 1, justifyContent: "flex-end" }}>
                      {[1, 2, 3].map((r) => {
                        const active = (master360Circle.priceRepeat ?? 1) === r;
                        return (
                          <button
                            key={`m360-p-${r}`}
                            onClick={() => updateMaster360Circle({ priceRepeat: r })}
                            title={`Stack ${r}× vertical 360° cycles along Y-axis (repeats after 360°)`}
                            style={{
                              ...buttonStyle,
                              padding: "2px 5px",
                              fontSize: "8.5px",
                              backgroundColor: active ? "#312E81" : "#FFFFFF",
                              color: active ? "#FFFFFF" : "#1E2A24",
                              borderColor: active ? "#312E81" : "rgba(67, 56, 202, 0.35)",
                              fontWeight: active ? "bold" : "normal",
                            }}
                          >
                            {r}x
                          </button>
                        );
                      })}
                      {(master360Circle.priceRepeat ?? 1) > 3 && (
                        <span
                          style={{
                            padding: "2px 5px",
                            fontSize: "8.5px",
                            fontWeight: "bold",
                            borderRadius: "3px",
                            backgroundColor: "#312E81",
                            color: "#FFFFFF",
                            border: "1px solid #312E81",
                          }}
                        >
                          {master360Circle.priceRepeat}x
                        </span>
                      )}
                      <button
                        onClick={() =>
                          updateMaster360Circle({
                            priceRepeat: Math.max(1, (master360Circle.priceRepeat ?? 1) - 1),
                          })
                        }
                        disabled={(master360Circle.priceRepeat ?? 1) <= 1}
                        title="Subtract −1 vertical 360° cycle on Y-axis (min 1x)"
                        style={{
                          ...buttonStyle,
                          padding: "2px 7px",
                          fontSize: "9.5px",
                          fontWeight: "bold",
                          backgroundColor: "#EEF2FF",
                          color: "#312E81",
                          borderColor: "#312E81",
                          opacity: (master360Circle.priceRepeat ?? 1) <= 1 ? 0.45 : 1,
                          cursor: (master360Circle.priceRepeat ?? 1) <= 1 ? "not-allowed" : "pointer",
                        }}
                      >
                        −
                      </button>
                      <button
                        onClick={() =>
                          updateMaster360Circle({
                            priceRepeat: Math.min(12, (master360Circle.priceRepeat ?? 1) + 1),
                          })
                        }
                        disabled={(master360Circle.priceRepeat ?? 1) >= 12}
                        title="Add +1 vertical 360° cycle above 360° on Y-axis (up to 12x)"
                        style={{
                          ...buttonStyle,
                          padding: "2px 7px",
                          fontSize: "9.5px",
                          fontWeight: "bold",
                          backgroundColor: "#E0E7FF",
                          color: "#312E81",
                          borderColor: "#312E81",
                          opacity: (master360Circle.priceRepeat ?? 1) >= 12 ? 0.45 : 1,
                          cursor: (master360Circle.priceRepeat ?? 1) >= 12 ? "not-allowed" : "pointer",
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Time (X-Axis) Sheet Repeat */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "3px" }}>
                    <span style={{ fontWeight: "bold", minWidth: "44px" }}>X-Cycle:</span>
                    <div style={{ display: "flex", alignItems: "center", gap: "3px", flex: 1, justifyContent: "flex-end" }}>
                      {[1, 2, 3].map((r) => {
                        const active = (master360Circle.timeRepeat ?? 1) === r;
                        return (
                          <button
                            key={`m360-t-${r}`}
                            onClick={() => updateMaster360Circle({ timeRepeat: r })}
                            title={`Lay ${r}× sheets edge-to-edge East along X-axis`}
                            style={{
                              ...buttonStyle,
                              padding: "2px 5px",
                              fontSize: "8.5px",
                              backgroundColor: active ? "#312E81" : "#FFFFFF",
                              color: active ? "#FFFFFF" : "#1E2A24",
                              borderColor: active ? "#312E81" : "rgba(67, 56, 202, 0.35)",
                              fontWeight: active ? "bold" : "normal",
                            }}
                          >
                            {r}x
                          </button>
                        );
                      })}
                      {(master360Circle.timeRepeat ?? 1) > 3 && (
                        <span
                          style={{
                            padding: "2px 5px",
                            fontSize: "8.5px",
                            fontWeight: "bold",
                            borderRadius: "3px",
                            backgroundColor: "#312E81",
                            color: "#FFFFFF",
                            border: "1px solid #312E81",
                          }}
                        >
                          {master360Circle.timeRepeat}x
                        </span>
                      )}
                      <button
                        onClick={() =>
                          updateMaster360Circle({
                            timeRepeat: Math.max(1, (master360Circle.timeRepeat ?? 1) - 1),
                          })
                        }
                        disabled={(master360Circle.timeRepeat ?? 1) <= 1}
                        title="Subtract −1 horizontal sheet on X-axis (min 1x)"
                        style={{
                          ...buttonStyle,
                          padding: "2px 7px",
                          fontSize: "9.5px",
                          fontWeight: "bold",
                          backgroundColor: "#EEF2FF",
                          color: "#312E81",
                          borderColor: "#312E81",
                          opacity: (master360Circle.timeRepeat ?? 1) <= 1 ? 0.45 : 1,
                          cursor: (master360Circle.timeRepeat ?? 1) <= 1 ? "not-allowed" : "pointer",
                        }}
                      >
                        −
                      </button>
                      <button
                        onClick={() =>
                          updateMaster360Circle({
                            timeRepeat: Math.min(12, (master360Circle.timeRepeat ?? 1) + 1),
                          })
                        }
                        disabled={(master360Circle.timeRepeat ?? 1) >= 12}
                        title="Add +1 horizontal sheet East along X-axis (up to 12x)"
                        style={{
                          ...buttonStyle,
                          padding: "2px 7px",
                          fontSize: "9.5px",
                          fontWeight: "bold",
                          backgroundColor: "#E0E7FF",
                          color: "#312E81",
                          borderColor: "#312E81",
                          opacity: (master360Circle.timeRepeat ?? 1) >= 12 ? 0.45 : 1,
                          cursor: (master360Circle.timeRepeat ?? 1) >= 12 ? "not-allowed" : "pointer",
                        }}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {master360Circle.enabled && (
                  <button
                    onClick={() =>
                      updateMaster360Circle({ enabled: false, timeRepeat: 1, priceRepeat: 1 })
                    }
                    title="Delete / remove the active Master Chart 360 Circle overlay and reset cycles"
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
                    🗑 Delete Master 360 Circle
                  </button>
                )}
              </div>

              {transparentOverlay.enabled && master360Circle.enabled && (
                <button
                  onClick={() => {
                    updateTransparentOverlay({ enabled: false, timeRepeat: 1, priceRepeat: 1 });
                    updateMaster360Circle({ enabled: false, timeRepeat: 1, priceRepeat: 1 });
                  }}
                  title="Delete / remove all active Transparent Sheets at once"
                  style={{
                    ...buttonStyle,
                    width: "100%",
                    justifyContent: "center",
                    padding: "5px 6px",
                    fontSize: "9px",
                    backgroundColor: "#B91C1C",
                    borderColor: "#991B1B",
                    color: "#FFFFFF",
                    fontWeight: "bold",
                  }}
                >
                  🗑 Delete All Overlay Sheets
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
            onContextMenu={onRenameContext("frontline.TIME_CYCLES", "Cycles", "Frontline Time Cycles Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "TIME_CYCLES" || activeTimeCyclesCount > 0,
              accentColor: "#6D28D9",
              activeBg: "#F3E8FF",
            })}
            title="Time Period & Seasonal Cycles: X-Axis Time Mode, Solar/Seasonal, Short-Term Day-Range Shading & Custom Dates (Right-click to rename)"
          >
            <span>🗓</span>
            {!barLayout.isCompactViewport && <span>{getLabel("frontline.TIME_CYCLES", "Cycles")}</span>}
            {activeTimeCyclesCount > 0 && (
              <span style={MenuBarUISupport.getBadgeStyle("#6D28D9", "#FFFFFF")}>
                {activeTimeCyclesCount}
              </span>
            )}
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
                onContextMenu={onRenameContext("cycles.sec.XAXIS_MODE", "X-AXIS TIME DISPLAY", "X-Axis Time Display Header")}
                title="Right-click to rename"
                style={{
                  fontSize: "9.5px",
                  fontWeight: "bold",
                  color: "#4A7866",
                  borderBottom: "1px solid rgba(74, 120, 102, 0.22)",
                  paddingBottom: "3px",
                  marginTop: "3px",
                }}
              >
                {getLabel("cycles.sec.XAXIS_MODE", "X-AXIS TIME DISPLAY")}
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
                  onContextMenu={onRenameContext("cycles.sec.SHORT_TERM", "SHORT-TERM DAY-RANGE SHADING", "Short-Term Shading Header")}
                  title="Right-click to rename"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "8.5px",
                    fontWeight: "bold",
                    color: "#B45309",
                  }}
                >
                  <span>{getLabel("cycles.sec.SHORT_TERM", "SHORT-TERM DAY-RANGE SHADING")}</span>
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
                  onContextMenu={onRenameContext("cycles.sec.CUSTOM_DATES", "CUSTOM PINNED DATES", "Custom Pinned Dates Header")}
                  title="Right-click to rename"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: "8.5px",
                    fontWeight: "bold",
                    color: "#BE185D",
                  }}
                >
                  <span>{getLabel("cycles.sec.CUSTOM_DATES", "CUSTOM PINNED DATES")} ({customPinnedDates.length})</span>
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
            onContextMenu={onRenameContext("frontline.SCALING", "Scale", "Frontline Scaling Menu")}
            style={MenuBarUISupport.getFrontlinePillStyle({
              active: openMenu === "SCALING" || customScaleLocked || scaleLockMode === "VIBRATION_LOCKED",
              accentColor:
                scaleLockMode === "VIBRATION_LOCKED"
                  ? "#00695C"
                  : customScaleLocked
                  ? "#B45309"
                  : "#1B5E20",
              activeBg:
                scaleLockMode === "VIBRATION_LOCKED"
                  ? "#E0F2F1"
                  : customScaleLocked
                  ? "#FEF3C7"
                  : "#E8F5E9",
            })}
            title="Scaling Menu: Custom ₹/sq Lock, Gann Harmonic Presets, Auto-Fit Y, Zoom (+/-/1:1) & Origin Reset (Right-click to rename)"
          >
            <span>⚖️</span>
            {hasCustomLabel("frontline.SCALING") && !barLayout.isCompactViewport && (
              <span>{getLabel("frontline.SCALING", "Scale")}</span>
            )}
            <span>₹{pricePerUnit ? Number(pricePerUnit.toFixed(2)) : 25}</span>
            {customScaleLocked && <span style={{ fontSize: "9px" }}>🔒</span>}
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
                onContextMenu={onRenameContext("scaling.sec.HARMONIC", "GANN HARMONIC SCALES (₹ / 1/8\" SQ)", "Harmonic Scales Header")}
                title="Right-click to rename"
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
                <span>{getLabel("scaling.sec.HARMONIC", "GANN HARMONIC SCALES (₹ / 1/8\" SQ)")}</span>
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
                <div
                  onContextMenu={onRenameContext("scaling.sec.AUTOFIT", "AUTO-FIT & DISPLAY", "Auto-Fit & Display Header")}
                  title="Right-click to rename"
                  style={{ fontSize: "9px", fontWeight: "bold", color: "#4A7866" }}
                >
                  {getLabel("scaling.sec.AUTOFIT", "AUTO-FIT & DISPLAY")}
                </div>

                <button
                  onClick={toggleAutoFitY}
                  onContextMenu={onRenameContext("scaling.AUTO_FIT_Y", "Auto-Fit Y (Centered)", "Auto-Fit Y Toggle")}
                  title="Right-click to rename"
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
                  <span>✓ {getLabel("scaling.AUTO_FIT_Y", "Auto-Fit Y (Centered)")}</span>
                  <span>{autoFitY ? "ON" : "OFF"}</span>
                </button>

                <button
                  onClick={() => {
                    fitViewportToActiveCandles();
                    setOpenMenu("NONE");
                  }}
                  onContextMenu={onRenameContext("scaling.CENTER_NOW", "Center Visible Candles Now", "Center Visible Candles Button")}
                  title="Right-click to rename"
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
                  <span>🎯 {getLabel("scaling.CENTER_NOW", "Center Visible Candles Now")}</span>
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
                <div
                  onContextMenu={onRenameContext("scaling.sec.ZOOM", "ISOTROPIC ZOOM & ORIGIN", "Isotropic Zoom Header")}
                  title="Right-click to rename"
                  style={{ fontSize: "9px", fontWeight: "bold", color: "#4A7866" }}
                >
                  {getLabel("scaling.sec.ZOOM", "ISOTROPIC ZOOM & ORIGIN")}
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
              <strong
                onContextMenu={onRenameContext("seeds.HEADER", "MANUAL SEEDS (TIME + PRICE)", "Seeds Modal Header")}
                title="Right-click to rename"
                style={{ fontSize: "12px", color: "#1B5E20" }}
              >
                🌱 {getLabel("seeds.HEADER", "MANUAL SEEDS (TIME + PRICE)")}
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
                <span
                  onContextMenu={onRenameContext("seeds.LOWEST", "LOWEST SEED (BULL ANCHOR)", "Lowest Seed Header")}
                  title="Right-click to rename"
                  style={{ fontWeight: "bold", fontSize: "11px", color: "#B78103" }}
                >
                  ★ {getLabel("seeds.LOWEST", "LOWEST SEED (BULL ANCHOR)")}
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
                <span
                  onContextMenu={onRenameContext("seeds.HIGHEST", "HIGHEST SEED (BEAR ANCHOR)", "Highest Seed Header")}
                  title="Right-click to rename"
                  style={{ fontWeight: "bold", fontSize: "11px", color: "#00838F" }}
                >
                  ★ {getLabel("seeds.HIGHEST", "HIGHEST SEED (BEAR ANCHOR)")}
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

      <div style={MenuBarUISupport.getHairlineDividerStyle()} />

      {/* Ultra-Compact Right Utility Cluster: ▶ Latest | ⛶ Zen | ⋯ Workspace More */}
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
        <button
          onClick={() => jumpToLatest(window.innerWidth, window.innerHeight)}
          style={MenuBarUISupport.getFrontlinePillStyle({
            active: true,
            iconOnly: true,
          })}
          title="Jump to Latest Bar (Auto-Center with Future Space Buffer)"
        >
          ▶
        </button>

        {onToggleZenMode && (
          <button
            onClick={onToggleZenMode}
            style={MenuBarUISupport.getFrontlinePillStyle({
              iconOnly: true,
            })}
            title="Zen / Full-Canvas Focus Mode: hides toolbar & secondary strips (Esc to exit)"
          >
            ⛶
          </button>
        )}

        <button
          onClick={() => {
            MenuBarController.closeAll();
            setIsMoreMenuOpen((prev) => !prev);
          }}
          style={MenuBarUISupport.getFrontlinePillStyle({
            active: isMoreMenuOpen,
            iconOnly: true,
          })}
          title="Workspace & Vault Actions (Vault Backup, Reload Vault, Reset Scale, Clear Data)"
        >
          ⋯
        </button>

        {isMoreMenuOpen && (
          <div style={MenuBarUISupport.getPopoverStyle({ width: "240px", alignRight: true })}>
            <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#546E7A", letterSpacing: "0.4px", textTransform: "uppercase" }}>
              Workspace &amp; Vault
            </div>

            <button
              onClick={() => {
                setIsMoreMenuOpen(false);
                closeAllToolbarPanels();
                setIsRenameManagerOpen(true);
              }}
              style={{
                ...buttonStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 8px",
                backgroundColor: "#ECFDF5",
                borderColor: "#047857",
                color: "#047857",
                fontWeight: "bold",
              }}
              title="Rename frontline menu buttons and any shelf component (asks for confirmation before saving)"
            >
              <span>✏️ Rename Menus &amp; Items</span>
              <span style={{ fontSize: "9px", opacity: 0.8 }}>
                {customLabelCount > 0 ? `${customLabelCount} custom` : "Edit"}
              </span>
            </button>

            {onOpenVaultBackup && (
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  closeAllToolbarPanels();
                  onOpenVaultBackup();
                }}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: "100%",
                  padding: "6px 8px",
                  backgroundColor: "#E8F5E9",
                  borderColor: "#2E7D32",
                  color: "#1B5E20",
                  fontWeight: "bold",
                }}
              >
                <span>🛡️ Vault Backup</span>
                <span style={{ fontSize: "9px", opacity: 0.75 }}>Open</span>
              </button>
            )}

            <button
              onClick={async () => {
                setIsMoreMenuOpen(false);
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
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 8px",
                backgroundColor: isVaultLoading ? "#EEE" : "#E8F0FE",
                borderColor: "#1967D2",
                color: "#1967D2",
                fontWeight: "bold",
              }}
            >
              <span>🏛️ {isVaultLoading ? "Loading..." : "Reload Vault"}</span>
              <span style={{ fontSize: "9px", opacity: 0.75 }}>Sync</span>
            </button>

            <button
              onClick={() => {
                setIsMoreMenuOpen(false);
                MenuBarController.resetActiveScriptToPureBarGraph(coordinatorState.activeSymbol);
              }}
              style={{
                ...buttonStyle,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 8px",
                backgroundColor: "#FFFBEB",
                borderColor: "#D97706",
                color: "#92400E",
                fontWeight: "bold",
              }}
              title={`Reset only ${coordinatorState.activeSymbol} back to a pure bar graph (all tools/overlays/seeds OFF) without affecting other scripts`}
            >
              <span>🧼 Reset Script to Pure Bar</span>
              <span style={{ fontSize: "9px", opacity: 0.75 }}>Fresh</span>
            </button>

            <button
              onClick={() => {
                setIsMoreMenuOpen(false);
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
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                width: "100%",
                padding: "6px 8px",
                backgroundColor: "#FFF5F5",
                borderColor: "#E57373",
                color: "#C62828",
                fontWeight: "bold",
              }}
            >
              <span>🧹 Reset Scale</span>
              <span style={{ fontSize: "9px", opacity: 0.75 }}>Reset</span>
            </button>

            {hasCandles && (
              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  clearAllData();
                  useGridState.getState().setCandles([]);
                  useGridState.getState().setSwingPoints([]);
                }}
                style={{
                  ...buttonStyle,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  width: "100%",
                  padding: "6px 8px",
                  backgroundColor: "#FFFFFF",
                  borderColor: "rgba(198, 40, 40, 0.40)",
                  color: "#C62828",
                }}
              >
                <span>🗑 Clear Chart Data</span>
                <span style={{ fontSize: "9px", opacity: 0.75 }}>Clear</span>
              </button>
            )}
          </div>
        )}
      </div>
      </>
      )}

      {/* SutraScale Algorithmic Vibration Verification Modal */}
      <SutraScaleModal
        isOpen={isSutraScaleModalOpen}
        onClose={() => setIsSutraScaleModalOpen(false)}
        onOpenSeedModal={() => setIsSeedModalOpen(true)}
      />

      {/* Quick Rename Dialog (Right-Click any frontline menu or shelf component) */}
      <QuickRenameDialog
        target={quickRenameTarget}
        onClose={() => setQuickRenameTarget(null)}
        onConfirmed={(msg) => MenuBarController.showToast(msg)}
      />

      {/* Full Rename Menus & Components Manager Modal */}
      <RenameMenuManagerModal
        isOpen={isRenameManagerOpen}
        onClose={() => setIsRenameManagerOpen(false)}
        extraItems={[
          ...actionModuleTools.map(
            (t): MenuLabelDefinition => ({
              key: `tools.module.${t.id}`,
              group: "TOOLS",
              defaultLabel: t.label,
              description: `Analysis Tool (${t.moduleId})`,
            })
          ),
          ...overlayModuleTools.map(
            (t): MenuLabelDefinition => ({
              key: `overlays.module.${t.id}`,
              group: "OVERLAYS",
              defaultLabel: t.label,
              description: `Overlay Plugin (${t.moduleId})`,
            })
          ),
        ]}
        onConfirmed={(msg) => MenuBarController.showToast(msg)}
      />
    </div>

    {/* External Non-Blocking Action Toast (Undo/Redo/Vault Sync) — NEVER resizes or shifts #gann-drafting-toolbar */}
    {vaultSyncBadge.visible && (
      <div style={MenuBarUISupport.getFloatingToastStyle()} title={vaultSyncBadge.text}>
        <span>⚡</span>
        <span>{vaultSyncBadge.text}</span>
      </div>
    )}
    </>
  );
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
