import React, { useEffect, useMemo, useRef, useState } from "react";
import { useGridState } from "../../store/useGridState";
import { DataDisplayCoordinator } from "../data-display/DataDisplayCoordinator";
import { MenuBarController } from "../menu-bar";
import {
  SEED_COLOR_HIGH,
  SEED_COLOR_LOW,
  SEED_SYMBOL_OPTIONS,
  SeedPolarity,
  SeedSymbol,
  SeedTier,
  TieredSeed,
} from "./SeedTypes";
import {
  formatSeedDateLabel,
  getDefaultSeedSymbol,
  isHTFTimeframe,
  isSeedVisibleOnTimeframe,
  normalizeTimeframeKey,
  sanitizeSeedName,
} from "./SeedEngine";
import { SeedDiskBridge } from "./SeedDiskBridge";
import { inspectSeedOnTargetTimeframe } from "./SeedInspectHelper";

export interface SeedPopoverProps {
  onClose: () => void;
  activeSymbol: string;
  currentTimeframe: string;
  getLabel: (key: string, fallback?: string) => string;
  onRenameContext: (
    key: string,
    fallbackDefault?: string,
    contextTitle?: string
  ) => (e: React.MouseEvent) => void;
}

export const SeedPopover: React.FC<SeedPopoverProps> = ({
  onClose,
  activeSymbol,
  currentTimeframe,
  getLabel,
  onRenameContext,
}) => {
  const tieredSeeds = useGridState((s) => s.tieredSeeds);
  const addTieredSeed = useGridState((s) => s.addTieredSeed);
  const updateTieredSeed = useGridState((s) => s.updateTieredSeed);
  const toggleTieredSeedActive = useGridState((s) => s.toggleTieredSeedActive);
  const setTieredSeedTimeframeVisibility = useGridState((s) => s.setTieredSeedTimeframeVisibility);
  const setTieredSeedAllTimeframes = useGridState((s) => s.setTieredSeedAllTimeframes);
  const resetTieredSeedTimeframeVisibility = useGridState((s) => s.resetTieredSeedTimeframeVisibility);
  const removeTieredSeed = useGridState((s) => s.removeTieredSeed);
  const clearIntradaySeeds = useGridState((s) => s.clearIntradaySeeds);
  const clearAllTieredSeeds = useGridState((s) => s.clearAllTieredSeeds);
  const setActiveTieredSeedPick = useGridState((s) => s.setActiveTieredSeedPick);

  const normTf = normalizeTimeframeKey(currentTimeframe);
  const [activeTab, setActiveTab] = useState<SeedTier>(() =>
    isHTFTimeframe(normTf) ? (normTf === "1W" ? "INTERMEDIATE" : "HISTORIC") : "INTRADAY"
  );
  const [optionalNameDraft, setOptionalNameDraft] = useState("");
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState("");
  const cancelInlineEditRef = useRef(false);
  const [openSymbolPickerId, setOpenSymbolPickerId] = useState<string | null>(null);
  const [showCrossSector, setShowCrossSector] = useState(false);

  const historicSeeds = useMemo(
    () => tieredSeeds.filter((s) => s.tier === "HISTORIC"),
    [tieredSeeds]
  );
  const intermediateSeeds = useMemo(
    () => tieredSeeds.filter((s) => s.tier === "INTERMEDIATE"),
    [tieredSeeds]
  );
  const intradaySeeds = useMemo(
    () => tieredSeeds.filter((s) => s.tier === "INTRADAY"),
    [tieredSeeds]
  );
  const [crossSectorRev, setCrossSectorRev] = useState(0);

  useEffect(() => {
    return SeedDiskBridge.onHydrated(() => {
      setCrossSectorRev((v) => v + 1);
    });
  }, []);

  const crossSectorRefs = useMemo(
    () => (showCrossSector ? SeedDiskBridge.getCrossSectorHistoricReferences(activeSymbol) : []),
    [showCrossSector, activeSymbol, tieredSeeds, crossSectorRev]
  );

  const currentList =
    activeTab === "HISTORIC"
      ? historicSeeds
      : activeTab === "INTERMEDIATE"
      ? intermediateSeeds
      : intradaySeeds;

  const armChartPick = async (tier: SeedTier, polarity: SeedPolarity) => {
    const cleanDraft = sanitizeSeedName(optionalNameDraft);
    setOptionalNameDraft("");
    onClose();
    // Await timeframe switch before arming chart pick so fast clicks never snap onto stale-TF candles (P0-3)
    if (tier === "HISTORIC" && normTf !== "1M") {
      await DataDisplayCoordinator.setTimeframe("1M");
    } else if (tier === "INTERMEDIATE" && normTf !== "1W") {
      await DataDisplayCoordinator.setTimeframe("1W");
    } else if (tier === "INTRADAY" && isHTFTimeframe(normTf)) {
      await DataDisplayCoordinator.setTimeframe("60m");
    }
    setActiveTieredSeedPick({
      tier,
      polarity,
      name: cleanDraft || undefined,
      symbol: getDefaultSeedSymbol(tier, polarity),
    });
  };

  const inspectSeed = (seed: TieredSeed) => {
    inspectSeedOnTargetTimeframe(seed.date, seed.price, seed.resolvedTimeframe);
    onClose();
  };

  const commitInlineName = (seed: TieredSeed) => {
    if (cancelInlineEditRef.current) {
      cancelInlineEditRef.current = false;
      setEditingNameId(null);
      return;
    }
    const trimmed = sanitizeSeedName(editingNameValue);
    if (trimmed !== seed.name) {
      updateTieredSeed(seed.id, { name: trimmed });
    }
    setEditingNameId(null);
  };

  return (
    <div
      role="dialog"
      aria-label="3-Tier Manual Seeds"
      style={{
        position: "absolute",
        top: "100%",
        left: 0,
        marginTop: "6px",
        width: "404px",
        maxWidth: "calc(100vw - 24px)",
        maxHeight: "calc(100vh - var(--gann-toolbar-bottom, 96px) - 44px)",
        backgroundColor: "#FAF9F5",
        border: "1.5px solid #2E7D32",
        borderRadius: "8px",
        boxShadow: "0 10px 28px rgba(15, 30, 22, 0.24)",
        zIndex: 1000,
        fontFamily: "'Courier New', Courier, monospace",
        color: "#1E2A24",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {/* Sticky Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "9px 12px 7px",
          borderBottom: "1px solid rgba(74, 120, 102, 0.28)",
          backgroundColor: "#FAF9F5",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <strong
            onContextMenu={onRenameContext("seeds.HEADER", "3-TIER MANUAL SEEDS", "Seeds Modal Header")}
            title="Right-click to rename"
            style={{ fontSize: "11px", color: "#1B5E20" }}
          >
            📍 {getLabel("seeds.HEADER", "3-TIER MANUAL SEEDS")}
          </strong>
          <span
            style={{
              fontSize: "8.5px",
              padding: "1px 5px",
              borderRadius: "4px",
              backgroundColor: "#E8F5E9",
              color: "#1B5E20",
              fontWeight: "bold",
            }}
          >
            TF: {normTf}
          </span>
        </div>
        <button
          onClick={onClose}
          title="Close (Esc)"
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: "bold",
            color: "#64748B",
          }}
        >
          ✕
        </button>
      </div>

      {/* 3-Tier Tabs (Sticky) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: "4px",
          padding: "7px 12px 6px",
          borderBottom: "1px solid rgba(74, 120, 102, 0.20)",
          backgroundColor: "#F3F2EC",
          flexShrink: 0,
        }}
      >
        {(
          [
            { id: "HISTORIC", label: "Historic", sub: "1M→1D", count: historicSeeds.length },
            { id: "INTERMEDIATE", label: "Interm.", sub: "1W→1D", count: intermediateSeeds.length },
            { id: "INTRADAY", label: "Intraday", sub: "→1m", count: intradaySeeds.length },
          ] as const
        ).map((tab) => {
          const isSel = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: "4px 5px",
                borderRadius: "5px",
                border: `1px solid ${isSel ? "#1B5E20" : "rgba(74, 120, 102, 0.32)"}`,
                backgroundColor: isSel ? "#1B5E20" : "#FFFFFF",
                color: isSel ? "#FFFFFF" : "#1E2A24",
                fontFamily: "'Courier New', Courier, monospace",
                fontSize: "9.5px",
                fontWeight: "bold",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                lineHeight: 1.25,
              }}
            >
              <span>
                {tab.label} ({tab.count})
              </span>
              <span style={{ fontSize: "8px", opacity: isSel ? 0.88 : 0.65 }}>{tab.sub}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "9px 12px",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        {/* Optional Event/Location Name + Magnetic Chart Pick Buttons */}
        <div
          style={{
            padding: "8px",
            backgroundColor: "#FFFFFF",
            border: "1px solid rgba(74, 120, 102, 0.30)",
            borderRadius: "6px",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <input
            type="text"
            maxLength={48}
            placeholder="Optional event/location name (e.g. COVID Low, Election Peak)"
            value={optionalNameDraft}
            onChange={(e) => setOptionalNameDraft(e.target.value)}
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "4px 7px",
              fontSize: "9.5px",
              fontFamily: "'Courier New', Courier, monospace",
              border: "1px solid rgba(74, 120, 102, 0.38)",
              borderRadius: "4px",
            }}
          />

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
            <button
              onClick={() => armChartPick(activeTab, "HIGH")}
              style={{
                padding: "6px 7px",
                borderRadius: "4px",
                border: `1.5px solid ${SEED_COLOR_HIGH}`,
                backgroundColor: "#F0FDF4",
                color: SEED_COLOR_HIGH,
                fontFamily: "'Courier New', Courier, monospace",
                fontSize: "9.5px",
                fontWeight: "bold",
                cursor: "pointer",
              }}
              title={
                activeTab === "HISTORIC"
                  ? "Pick High on 1M chart — magnetically locks exact 1D turning high and stays on 1M"
                  : activeTab === "INTERMEDIATE"
                  ? "Pick High on 1W chart — magnetically locks exact 1D turning high and stays on 1W"
                  : "Pick High on Intraday chart — magnetically locks exact 1m turning high and stays on chart"
              }
            >
              {getDefaultSeedSymbol(activeTab, "HIGH")} Pick HIGH{" "}
              {activeTab === "HISTORIC" ? "(1M)" : activeTab === "INTERMEDIATE" ? "(1W)" : `(${isHTFTimeframe(normTf) ? "1H" : normTf})`}
            </button>
            <button
              onClick={() => armChartPick(activeTab, "LOW")}
              style={{
                padding: "6px 7px",
                borderRadius: "4px",
                border: `1.5px solid ${SEED_COLOR_LOW}`,
                backgroundColor: "#FEF2F2",
                color: SEED_COLOR_LOW,
                fontFamily: "'Courier New', Courier, monospace",
                fontSize: "9.5px",
                fontWeight: "bold",
                cursor: "pointer",
              }}
              title={
                activeTab === "HISTORIC"
                  ? "Pick Low on 1M chart — magnetically locks exact 1D turning low and stays on 1M"
                  : activeTab === "INTERMEDIATE"
                  ? "Pick Low on 1W chart — magnetically locks exact 1D turning low and stays on 1W"
                  : "Pick Low on Intraday chart — magnetically locks exact 1m turning low and stays on chart"
              }
            >
              {getDefaultSeedSymbol(activeTab, "LOW")} Pick LOW{" "}
              {activeTab === "HISTORIC" ? "(1M)" : activeTab === "INTERMEDIATE" ? "(1W)" : `(${isHTFTimeframe(normTf) ? "1H" : normTf})`}
            </button>
          </div>
          <div style={{ fontSize: "8.5px", color: "#546E7A", lineHeight: 1.35 }}>
            {activeTab === "HISTORIC"
              ? "HTF Lane: Click any 1M bar → locks exact 1D turning date & price while staying on 1M."
              : activeTab === "INTERMEDIATE"
              ? "HTF Lane: Click any 1W bar → locks exact 1D turning date & price while staying on 1W."
              : "INTRADAY Lane: Click any intraday bar → locks exact 1m turning time & price while staying on chart."}
          </div>
        </div>

        {/* Seed List for Active Tier */}
        {currentList.length === 0 ? (
          <div
            style={{
              padding: "12px",
              textAlign: "center",
              fontSize: "9.5px",
              color: "#64748B",
              backgroundColor: "#FFFFFF",
              border: "1px dashed rgba(74, 120, 102, 0.35)",
              borderRadius: "6px",
            }}
          >
            No {activeTab.toLowerCase()} seeds added yet. Click Pick HIGH or Pick LOW above to accumulate unlimited seeds.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {currentList.map((seed) => {
              const isVisibleNow = isSeedVisibleOnTimeframe(seed, normTf);
              const isEditing = editingNameId === seed.id;
              return (
                <div
                  key={seed.id}
                  style={{
                    padding: "7px 8px",
                    backgroundColor: seed.active ? "#FFFFFF" : "#F8FAFC",
                    border: `1.2px ${seed.active ? "solid" : "dashed"} ${seed.color}${seed.active ? "88" : "55"}`,
                    borderRadius: "6px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                  }}
                >
                  {/* Row 1: Symbol Picker + Name + Active/Inactive + Inspect + Delete */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "5px", minWidth: 0, flex: 1 }}>
                      <button
                        onClick={() =>
                          setOpenSymbolPickerId((prev) => (prev === seed.id ? null : seed.id))
                        }
                        title="Change seed symbol (High stays Green, Low stays Red)"
                        style={{
                          width: "22px",
                          height: "20px",
                          padding: 0,
                          borderRadius: "4px",
                          border: `1px solid ${seed.color}`,
                          backgroundColor: "#FFFFFF",
                          color: seed.color,
                          fontSize: "11px",
                          fontWeight: "bold",
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        {seed.symbol}
                      </button>

                      {isEditing ? (
                        <input
                          autoFocus
                          type="text"
                          maxLength={48}
                          value={editingNameValue}
                          onChange={(e) => setEditingNameValue(e.target.value)}
                          onBlur={() => commitInlineName(seed)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.stopPropagation();
                              commitInlineName(seed);
                            }
                            if (e.key === "Escape") {
                              e.preventDefault();
                              e.stopPropagation();
                              e.nativeEvent.stopImmediatePropagation();
                              cancelInlineEditRef.current = true;
                              setEditingNameId(null);
                            }
                          }}
                          placeholder="Event/location name"
                          style={{
                            flex: 1,
                            minWidth: 0,
                            padding: "2px 5px",
                            fontSize: "9.5px",
                            fontFamily: "'Courier New', Courier, monospace",
                            border: `1px solid ${seed.color}`,
                            borderRadius: "3px",
                          }}
                        />
                      ) : (
                        <button
                          onClick={() => {
                            setEditingNameId(seed.id);
                            setEditingNameValue(seed.name);
                          }}
                          title="Click to edit event/location name"
                          style={{
                            background: "none",
                            border: "none",
                            padding: 0,
                            textAlign: "left",
                            cursor: "pointer",
                            fontFamily: "'Courier New', Courier, monospace",
                            fontSize: "9.5px",
                            fontWeight: "bold",
                            color: seed.name ? "#0F172A" : "#64748B",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            flex: 1,
                          }}
                        >
                          {seed.name || "+ Add Name"}
                        </button>
                      )}
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
                      <button
                        onClick={() => toggleTieredSeedActive(seed.id)}
                        title={
                          seed.active
                            ? "Active: feeds Gann angles, time cycles, overlays & confluence (click to deactivate)"
                            : "Inactive: reference only (click to activate)"
                        }
                        style={{
                          padding: "2px 5px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          fontFamily: "'Courier New', Courier, monospace",
                          borderRadius: "3px",
                          cursor: "pointer",
                          border: `1px solid ${seed.active ? "#16A34A" : "#94A3B8"}`,
                          backgroundColor: seed.active ? "#DCFCE7" : "#F1F5F9",
                          color: seed.active ? "#166534" : "#64748B",
                        }}
                      >
                        {seed.active ? "⚡ Active" : "Inactive"}
                      </button>
                      <button
                        onClick={() => inspectSeed(seed)}
                        title={`Inspect exact ${seed.resolvedTimeframe} turning bar`}
                        style={{
                          padding: "2px 5px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          fontFamily: "'Courier New', Courier, monospace",
                          borderRadius: "3px",
                          cursor: "pointer",
                          border: "1px solid #0F766E",
                          backgroundColor: "#F0FDFA",
                          color: "#0F766E",
                        }}
                      >
                        🔍 {seed.resolvedTimeframe}
                      </button>
                      <button
                        onClick={() => removeTieredSeed(seed.id)}
                        title="Delete seed (undoable with Ctrl+Z)"
                        style={{
                          background: "none",
                          border: "none",
                          color: "#DC2626",
                          cursor: "pointer",
                          fontSize: "11px",
                          fontWeight: "bold",
                          padding: "0 3px",
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Inline Symbol Picker Strip */}
                  {openSymbolPickerId === seed.id && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "4px 6px",
                        backgroundColor: "#F8FAFC",
                        border: "1px solid rgba(74, 120, 102, 0.28)",
                        borderRadius: "4px",
                      }}
                    >
                      <span style={{ fontSize: "8.5px", color: "#546E7A" }}>Symbol:</span>
                      {SEED_SYMBOL_OPTIONS.map((sym: SeedSymbol) => (
                        <button
                          key={sym}
                          onClick={() => {
                            updateTieredSeed(seed.id, { symbol: sym });
                            setOpenSymbolPickerId(null);
                          }}
                          style={{
                            width: "22px",
                            height: "20px",
                            padding: 0,
                            borderRadius: "3px",
                            border: `1px solid ${seed.symbol === sym ? seed.color : "#CBD5E1"}`,
                            backgroundColor: seed.symbol === sym ? "#FFFFFF" : "transparent",
                            color: seed.color,
                            fontWeight: "bold",
                            fontSize: "11px",
                            cursor: "pointer",
                          }}
                        >
                          {sym}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Row 2: Mandatory Date/Time + Price */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: "9.5px",
                      color: "#1E2A24",
                    }}
                  >
                    <span>
                      <strong style={{ color: seed.color }}>{seed.polarity}</strong> ·{" "}
                      <strong>{seed.date ? formatSeedDateLabel(seed.date) : `Col ${seed.gridCol}`}</strong>
                    </span>
                    <strong style={{ color: seed.color }}>
                      ₹{seed.price.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                    </strong>
                  </div>

                  {/* Row 3: Per-Seed Timeframe Visibility Controls */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "4px",
                      paddingTop: "4px",
                      borderTop: "1px solid rgba(74, 120, 102, 0.16)",
                      fontSize: "8.5px",
                    }}
                  >
                    {seed.tier === "HISTORIC" ? (
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        {(["1M", "1W", "1D"] as const).map((tf) => {
                          const checked = isSeedVisibleOnTimeframe(seed, tf);
                          return (
                            <label
                              key={tf}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px",
                                cursor: "pointer",
                                fontWeight: checked ? "bold" : "normal",
                                color: checked ? "#1B5E20" : "#64748B",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setTieredSeedTimeframeVisibility(seed.id, tf, e.target.checked)
                                }
                                style={{ margin: 0, cursor: "pointer" }}
                              />
                              {tf}
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      /* Lane-Scoped Current-TF Toggle for Intermediate (HTF) & Intraday Seeds (P0-1) */
                      (seed.lane === "HTF") === isHTFTimeframe(normTf) ? (
                        <button
                          type="button"
                          aria-pressed={isVisibleNow}
                          onClick={() =>
                            setTieredSeedTimeframeVisibility(seed.id, normTf, !isVisibleNow)
                          }
                          title={`Toggle visibility of this ${seed.lane} seed on ${normTf}`}
                          style={{
                            padding: "2px 6px",
                            fontSize: "8.5px",
                            fontFamily: "'Courier New', Courier, monospace",
                            borderRadius: "3px",
                            border: `1px solid ${isVisibleNow ? "#1B5E20" : "#94A3B8"}`,
                            backgroundColor: isVisibleNow ? "#E8F5E9" : "#FFFFFF",
                            color: isVisibleNow ? "#1B5E20" : "#475569",
                            fontWeight: isVisibleNow ? "bold" : "normal",
                            cursor: "pointer",
                          }}
                        >
                          {isVisibleNow ? "✓ " : ""}Show on [{normTf}]
                        </button>
                      ) : (
                        <span style={{ fontSize: "8px", color: "#94A3B8", fontStyle: "italic" }}>
                          {seed.lane === "HTF" ? "HTF charts only" : "Intraday charts only"}
                        </span>
                      )
                    )}

                    <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                      <button
                        type="button"
                        aria-pressed={Boolean(seed.showOnAllTimeframes)}
                        onClick={() =>
                          setTieredSeedAllTimeframes(seed.id, !seed.showOnAllTimeframes)
                        }
                        title={`Show this seed across ALL ${seed.lane} timeframes (strict lane isolation)`}
                        style={{
                          padding: "1px 5px",
                          fontSize: "8px",
                          fontFamily: "'Courier New', Courier, monospace",
                          borderRadius: "3px",
                          border: `1px solid ${seed.showOnAllTimeframes ? "#0F766E" : "#CBD5E1"}`,
                          backgroundColor: seed.showOnAllTimeframes ? "#CCFBF1" : "#FFFFFF",
                          color: seed.showOnAllTimeframes ? "#0F766E" : "#475569",
                          fontWeight: seed.showOnAllTimeframes ? "bold" : "normal",
                          cursor: "pointer",
                        }}
                      >
                        {seed.lane === "HTF" ? "All HTF" : "All Intra"}
                      </button>
                      {(() => {
                        const isDefaultTf =
                          !seed.showOnAllTimeframes &&
                          Object.keys(seed.visibilityByTimeframe || {}).length === 0;
                        return (
                          <button
                            type="button"
                            disabled={isDefaultTf}
                            onClick={() => resetTieredSeedTimeframeVisibility(seed.id)}
                            title="Revert timeframe visibility to tier default"
                            style={{
                              padding: "1px 5px",
                              fontSize: "8px",
                              fontFamily: "'Courier New', Courier, monospace",
                              borderRadius: "3px",
                              border: "1px solid #CBD5E1",
                              backgroundColor: "#FFFFFF",
                              color: isDefaultTf ? "#CBD5E1" : "#64748B",
                              cursor: isDefaultTf ? "not-allowed" : "pointer",
                              opacity: isDefaultTf ? 0.6 : 1,
                            }}
                          >
                            Reset TF
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Cross-Sector Historic Reference Picker (Historic Tab Only — Allowed Indian Instruments Only) */}
        {activeTab === "HISTORIC" && (
          <div
            style={{
              marginTop: "2px",
              paddingTop: "6px",
              borderTop: "1px dashed rgba(74, 120, 102, 0.30)",
            }}
          >
            <button
              onClick={() => setShowCrossSector((prev) => !prev)}
              style={{
                width: "100%",
                padding: "4px 7px",
                fontSize: "9px",
                fontWeight: "bold",
                fontFamily: "'Courier New', Courier, monospace",
                backgroundColor: "#F8FAFC",
                border: "1px solid rgba(74, 120, 102, 0.35)",
                borderRadius: "4px",
                color: "#334155",
                cursor: "pointer",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span>🌐 Cross-Sector Historic References (NSE / MCX)</span>
              <span>{showCrossSector ? "▴" : "▾"}</span>
            </button>

            {showCrossSector && (
              <div style={{ marginTop: "5px", display: "flex", flexDirection: "column", gap: "4px" }}>
                {crossSectorRefs.length === 0 ? (
                  <div style={{ fontSize: "8.5px", color: "#64748B", padding: "4px 2px" }}>
                    No Historic seeds saved on other Indian instruments yet. (Gold/silver/bullion excluded.)
                  </div>
                ) : (
                  crossSectorRefs.map((ref) => (
                    <div
                      key={`${ref.originSymbol}-${ref.id}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "6px",
                        padding: "4px 6px",
                        backgroundColor: "#FFFFFF",
                        border: "1px solid rgba(74, 120, 102, 0.25)",
                        borderRadius: "4px",
                        fontSize: "8.5px",
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <strong style={{ color: ref.color }}>{ref.symbol}</strong>{" "}
                        <strong>[{ref.originSymbol}]</strong> {ref.name || ref.polarity} ·{" "}
                        {formatSeedDateLabel(ref.date)} @ ₹{ref.price.toLocaleString("en-IN")}
                      </span>
                      {(() => {
                        const alreadyImported = tieredSeeds.some(
                          (ts) =>
                            ts.tier === "HISTORIC" &&
                            ts.originSymbol === ref.originSymbol &&
                            ts.date === ref.date &&
                            ts.polarity === ref.polarity &&
                            Math.abs(ts.price - ref.price) < 0.01
                        );
                        return (
                          <button
                            type="button"
                            disabled={alreadyImported}
                            onClick={() => {
                              if (alreadyImported) return;
                              addTieredSeed({
                                ...ref,
                                id: undefined,
                                name: sanitizeSeedName(
                                  ref.name
                                    ? `${ref.originSymbol}: ${ref.name}`
                                    : `${ref.originSymbol} ${ref.polarity}`
                                ),
                                active: false, // Explicit user Active/Inactive authority!
                              });
                            }}
                            style={{
                              padding: "2px 6px",
                              fontSize: "8px",
                              fontWeight: "bold",
                              fontFamily: "'Courier New', Courier, monospace",
                              backgroundColor: alreadyImported ? "#F1F5F9" : "#E8F5E9",
                              border: `1px solid ${alreadyImported ? "#CBD5E1" : "#2E7D32"}`,
                              color: alreadyImported ? "#64748B" : "#1B5E20",
                              borderRadius: "3px",
                              cursor: alreadyImported ? "not-allowed" : "pointer",
                              flexShrink: 0,
                            }}
                          >
                            {alreadyImported ? "✓ Imported" : "+ Import"}
                          </button>
                        );
                      })()}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Sticky Footer — Always Visible */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "6px",
          borderTop: "1px solid rgba(74, 120, 102, 0.25)",
          padding: "7px 12px",
          backgroundColor: "#FAF9F5",
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            type="button"
            disabled={intradaySeeds.length === 0}
            onClick={() => {
              const count = intradaySeeds.length;
              clearIntradaySeeds();
              if (count > 0) {
                MenuBarController.showToast(`🧹 Cleared ${count} Intraday seed${count > 1 ? "s" : ""} (Ctrl+Z to undo)`);
              }
            }}
            style={{
              fontSize: "9px",
              color: intradaySeeds.length > 0 ? "#B45309" : "#94A3B8",
              background: "none",
              border: "none",
              cursor: intradaySeeds.length > 0 ? "pointer" : "not-allowed",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              padding: 0,
            }}
            title="Clear only Intraday Seeds (undoable with Ctrl+Z)"
          >
            🧹 Clear Intraday{intradaySeeds.length > 0 ? ` (${intradaySeeds.length})` : ""}
          </button>
          <button
            type="button"
            disabled={tieredSeeds.length === 0}
            onClick={() => {
              const count = tieredSeeds.length;
              clearAllTieredSeeds();
              if (count > 0) {
                MenuBarController.showToast(`🗑 Cleared ${count} seed${count > 1 ? "s" : ""} (Ctrl+Z to undo)`);
              }
            }}
            style={{
              fontSize: "9px",
              color: tieredSeeds.length > 0 ? "#DC2626" : "#94A3B8",
              background: "none",
              border: "none",
              cursor: tieredSeeds.length > 0 ? "pointer" : "not-allowed",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              padding: 0,
            }}
            title="Clear all 3-Tier Seeds (undoable with Ctrl+Z)"
          >
            🗑 Clear All{tieredSeeds.length > 0 ? ` (${tieredSeeds.length})` : ""}
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            padding: "4px 12px",
            backgroundColor: "#2E7D32",
            color: "#FFFFFF",
            border: "none",
            borderRadius: "4px",
            fontSize: "9.5px",
            fontWeight: "bold",
            fontFamily: "'Courier New', Courier, monospace",
            cursor: "pointer",
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
};
