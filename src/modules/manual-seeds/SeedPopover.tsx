import React, { useState } from "react";
import { useGridState } from "../../store/useGridState";
import { CustomSeedSnapMode, CustomSeedType } from "../../types/gann";
import {
  countActiveSeeds,
  getDefaultSnapForType,
  getSeedTypeColor,
  resolveManualDateOrCol,
  validateManualPrice,
} from "./SeedEngine";

export interface SeedPopoverProps {
  onClose: () => void;
  getLabel: (key: string, fallback?: string) => string;
  onRenameContext: (
    key: string,
    fallbackDefault?: string,
    contextTitle?: string
  ) => (e: React.MouseEvent) => void;
}

/**
 * Fresh, self-contained Manual Seeds Popover (Primary LL/HH + Secondary HH/LL/Custom).
 * - Scrollable body with sticky header & sticky footer so Clear All / Done are always visible
 * - Explicit Quadrant I (x >= 0, price >= 0) validation with inline feedback (no silent origin fallback)
 * - Mutually exclusive 1M -> 1W -> 1D chart pick modes
 * - Preserves snapMode on Re-pick and never pollutes Undo/Redo on no-op clears
 */
export const SeedPopover: React.FC<SeedPopoverProps> = ({
  onClose,
  getLabel,
  onRenameContext,
}) => {
  const candles = useGridState((s) => s.candles);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const lowestSeed = useGridState((s) => s.lowestSeed);
  const highestSeed = useGridState((s) => s.highestSeed);
  const customSeeds = useGridState((s) => s.customSeeds);
  const setLowestSeed = useGridState((s) => s.setLowestSeed);
  const setHighestSeed = useGridState((s) => s.setHighestSeed);
  const setActiveSeedTool = useGridState((s) => s.setActiveSeedTool);
  const clearManualSeeds = useGridState((s) => s.clearManualSeeds);
  const addCustomSeed = useGridState((s) => s.addCustomSeed);
  const toggleCustomSeedLock = useGridState((s) => s.toggleCustomSeedLock);
  const removeCustomSeed = useGridState((s) => s.removeCustomSeed);
  const setActiveCustomSeedPick = useGridState((s) => s.setActiveCustomSeedPick);

  const [lowestDateInput, setLowestDateInput] = useState("");
  const [lowestPriceInput, setLowestPriceInput] = useState("");
  const [lowestError, setLowestError] = useState<string | null>(null);

  const [highestDateInput, setHighestDateInput] = useState("");
  const [highestPriceInput, setHighestPriceInput] = useState("");
  const [highestError, setHighestError] = useState<string | null>(null);

  const [newSeedType, setNewSeedType] = useState<CustomSeedType>("HIGHER_HIGH");
  const [newSeedLabel, setNewSeedLabel] = useState("");
  const [newSeedSnap, setNewSeedSnap] = useState<CustomSeedSnapMode>("CANDLE_HIGH");
  const [newSeedDate, setNewSeedDate] = useState("");
  const [newSeedPrice, setNewSeedPrice] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);

  const totalSeeds = countActiveSeeds(lowestSeed, highestSeed, customSeeds);

  const handleSetLowest = () => {
    const pCheck = validateManualPrice(lowestPriceInput);
    if (!pCheck.ok) {
      setLowestError(pCheck.error || "Invalid price.");
      return;
    }
    const dCheck = resolveManualDateOrCol(lowestDateInput, candles);
    if (!dCheck.ok) {
      setLowestError(dCheck.error || "Invalid date/column.");
      return;
    }
    setLowestError(null);
    setLowestSeed({
      date: dCheck.resolvedDate,
      gridCol: dCheck.gridCol,
      price: pCheck.price,
      exactTimeframe: timePerUnit || "1D",
    });
    setLowestDateInput("");
    setLowestPriceInput("");
  };

  const handleSetHighest = () => {
    const pCheck = validateManualPrice(highestPriceInput);
    if (!pCheck.ok) {
      setHighestError(pCheck.error || "Invalid price.");
      return;
    }
    const dCheck = resolveManualDateOrCol(highestDateInput, candles);
    if (!dCheck.ok) {
      setHighestError(dCheck.error || "Invalid date/column.");
      return;
    }
    setHighestError(null);
    setHighestSeed({
      date: dCheck.resolvedDate,
      gridCol: dCheck.gridCol,
      price: pCheck.price,
      exactTimeframe: timePerUnit || "1D",
    });
    setHighestDateInput("");
    setHighestPriceInput("");
  };

  const handleAddCustomSeed = () => {
    const pCheck = validateManualPrice(newSeedPrice);
    if (!pCheck.ok) {
      setCustomError(pCheck.error || "Invalid price.");
      return;
    }
    const dCheck = resolveManualDateOrCol(newSeedDate, candles);
    if (!dCheck.ok) {
      setCustomError(dCheck.error || "Invalid date/column.");
      return;
    }
    setCustomError(null);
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
      date: dCheck.resolvedDate,
      gridCol: dCheck.gridCol,
      price: pCheck.price,
      exactTimeframe: timePerUnit || "1D",
      locked: true,
      snapMode: newSeedSnap,
    });
    setNewSeedLabel("");
    setNewSeedDate("");
    setNewSeedPrice("");
  };

  const handleClearAll = () => {
    if (totalSeeds === 0) return;
    clearManualSeeds();
    setLowestDateInput("");
    setLowestPriceInput("");
    setLowestError(null);
    setHighestDateInput("");
    setHighestPriceInput("");
    setHighestError(null);
    setNewSeedLabel("");
    setNewSeedDate("");
    setNewSeedPrice("");
    setCustomError(null);
  };

  return (
    <div
      style={{
        position: "absolute",
        top: "100%",
        left: 0,
        marginTop: "6px",
        width: "376px",
        maxHeight: "calc(100vh - 110px)",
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
          padding: "10px 14px 8px",
          borderBottom: "1px solid rgba(74, 120, 102, 0.28)",
          backgroundColor: "#FAF9F5",
          flexShrink: 0,
        }}
      >
        <strong
          onContextMenu={onRenameContext("seeds.HEADER", "MANUAL SEEDS (TIME + PRICE)", "Seeds Modal Header")}
          title="Right-click to rename"
          style={{ fontSize: "11.5px", color: "#1B5E20" }}
        >
          🌱 {getLabel("seeds.HEADER", "MANUAL SEEDS (TIME + PRICE)")}
        </strong>
        <button
          onClick={onClose}
          title="Close (Esc)"
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            fontSize: "14px",
            fontWeight: "bold",
            color: "#64748B",
            padding: "0 2px",
          }}
        >
          ✕
        </button>
      </div>

      {/* Scrollable Body */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "10px 14px",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        {/* 1. PRIMARY LOWEST SEED (BULL ANCHOR) */}
        <div
          style={{
            padding: "8px 10px",
            backgroundColor: "#FFF8E1",
            borderRadius: "6px",
            border: "1px solid #FFE082",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
            <span
              onContextMenu={onRenameContext("seeds.LOWEST", "LOWEST SEED (BULL ANCHOR)", "Lowest Seed Header")}
              title="Right-click to rename"
              style={{ fontWeight: "bold", fontSize: "10.5px", color: "#B78103" }}
            >
              ★ {getLabel("seeds.LOWEST", "LOWEST SEED (BULL ANCHOR)")}
            </span>
            {lowestSeed && (
              <button
                onClick={() => setLowestSeed(null)}
                style={{
                  fontSize: "9.5px",
                  color: "#C62828",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  textDecoration: "underline",
                  fontFamily: "'Courier New', Courier, monospace",
                }}
              >
                Clear
              </button>
            )}
          </div>
          <div style={{ fontSize: "10px", marginBottom: "6px", color: "#475569" }}>
            Current:{" "}
            <strong style={{ color: "#1E2A24" }}>
              {lowestSeed
                ? `₹${lowestSeed.price.toLocaleString("en-IN")} | ${lowestSeed.date || `Col ${lowestSeed.gridCol}`}`
                : "(Not Set)"}
            </strong>
          </div>
          <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
            <input
              type="text"
              placeholder="YYYY-MM-DD or Col N"
              value={lowestDateInput}
              onChange={(e) => {
                setLowestDateInput(e.target.value);
                if (lowestError) setLowestError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSetLowest();
              }}
              style={{
                flex: 1,
                padding: "4px 6px",
                fontSize: "10px",
                fontFamily: "'Courier New', Courier, monospace",
                border: "1px solid #D4A017",
                borderRadius: "3px",
              }}
            />
            <input
              type="number"
              min={0}
              step="any"
              placeholder="Price (₹)"
              value={lowestPriceInput}
              onChange={(e) => {
                setLowestPriceInput(e.target.value);
                if (lowestError) setLowestError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSetLowest();
              }}
              style={{
                width: "95px",
                padding: "4px 6px",
                fontSize: "10px",
                fontFamily: "'Courier New', Courier, monospace",
                border: "1px solid #D4A017",
                borderRadius: "3px",
              }}
            />
          </div>
          {lowestError && (
            <div style={{ fontSize: "9px", color: "#B91C1C", marginBottom: "5px", fontWeight: "bold" }}>
              ⚠ {lowestError}
            </div>
          )}
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              onClick={handleSetLowest}
              style={{
                flex: 1,
                padding: "4px 8px",
                backgroundColor: "#FFD54F",
                border: "1px solid #FFA000",
                borderRadius: "3px",
                fontSize: "10px",
                fontWeight: "bold",
                fontFamily: "'Courier New', Courier, monospace",
                cursor: "pointer",
                color: "#5D4037",
              }}
            >
              Set Lowest
            </button>
            <button
              onClick={() => {
                setActiveSeedTool("PICK_LOWEST");
                onClose();
              }}
              style={{
                flex: 1,
                padding: "4px 8px",
                backgroundColor: "#FFFFFF",
                border: "1px solid #FFA000",
                borderRadius: "3px",
                fontSize: "10px",
                fontWeight: "bold",
                fontFamily: "'Courier New', Courier, monospace",
                cursor: "pointer",
                color: "#B78103",
              }}
            >
              🎯 Pick on Chart
            </button>
          </div>
        </div>

        {/* 2. PRIMARY HIGHEST SEED (BEAR ANCHOR) */}
        <div
          style={{
            padding: "8px 10px",
            backgroundColor: "#E0F7FA",
            borderRadius: "6px",
            border: "1px solid #80DEEA",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
            <span
              onContextMenu={onRenameContext("seeds.HIGHEST", "HIGHEST SEED (BEAR ANCHOR)", "Highest Seed Header")}
              title="Right-click to rename"
              style={{ fontWeight: "bold", fontSize: "10.5px", color: "#00838F" }}
            >
              ★ {getLabel("seeds.HIGHEST", "HIGHEST SEED (BEAR ANCHOR)")}
            </span>
            {highestSeed && (
              <button
                onClick={() => setHighestSeed(null)}
                style={{
                  fontSize: "9.5px",
                  color: "#C62828",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  textDecoration: "underline",
                  fontFamily: "'Courier New', Courier, monospace",
                }}
              >
                Clear
              </button>
            )}
          </div>
          <div style={{ fontSize: "10px", marginBottom: "6px", color: "#475569" }}>
            Current:{" "}
            <strong style={{ color: "#1E2A24" }}>
              {highestSeed
                ? `₹${highestSeed.price.toLocaleString("en-IN")} | ${highestSeed.date || `Col ${highestSeed.gridCol}`}`
                : "(Not Set)"}
            </strong>
          </div>
          <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
            <input
              type="text"
              placeholder="YYYY-MM-DD or Col N"
              value={highestDateInput}
              onChange={(e) => {
                setHighestDateInput(e.target.value);
                if (highestError) setHighestError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSetHighest();
              }}
              style={{
                flex: 1,
                padding: "4px 6px",
                fontSize: "10px",
                fontFamily: "'Courier New', Courier, monospace",
                border: "1px solid #26C6DA",
                borderRadius: "3px",
              }}
            />
            <input
              type="number"
              min={0}
              step="any"
              placeholder="Price (₹)"
              value={highestPriceInput}
              onChange={(e) => {
                setHighestPriceInput(e.target.value);
                if (highestError) setHighestError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSetHighest();
              }}
              style={{
                width: "95px",
                padding: "4px 6px",
                fontSize: "10px",
                fontFamily: "'Courier New', Courier, monospace",
                border: "1px solid #26C6DA",
                borderRadius: "3px",
              }}
            />
          </div>
          {highestError && (
            <div style={{ fontSize: "9px", color: "#B91C1C", marginBottom: "5px", fontWeight: "bold" }}>
              ⚠ {highestError}
            </div>
          )}
          <div style={{ display: "flex", gap: "6px" }}>
            <button
              onClick={handleSetHighest}
              style={{
                flex: 1,
                padding: "4px 8px",
                backgroundColor: "#80DEEA",
                border: "1px solid #00ACC1",
                borderRadius: "3px",
                fontSize: "10px",
                fontWeight: "bold",
                fontFamily: "'Courier New', Courier, monospace",
                cursor: "pointer",
                color: "#004D40",
              }}
            >
              Set Highest
            </button>
            <button
              onClick={() => {
                setActiveSeedTool("PICK_HIGHEST");
                onClose();
              }}
              style={{
                flex: 1,
                padding: "4px 8px",
                backgroundColor: "#FFFFFF",
                border: "1px solid #00ACC1",
                borderRadius: "3px",
                fontSize: "10px",
                fontWeight: "bold",
                fontFamily: "'Courier New', Courier, monospace",
                cursor: "pointer",
                color: "#00838F",
              }}
            >
              🎯 Pick on Chart
            </button>
          </div>
        </div>

        {/* 3. SECONDARY / CUSTOM SEEDS (HH / LL / CUSTOM) */}
        <div
          style={{
            padding: "8px 10px",
            backgroundColor: "rgba(194, 65, 12, 0.05)",
            border: "1px solid rgba(194, 65, 12, 0.28)",
            borderRadius: "6px",
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span
              onContextMenu={onRenameContext("seeds.CUSTOM_HEADER", "+ SECONDARY SEEDS (HH / LL / CUSTOM)", "Secondary Seeds Header")}
              title="Right-click to rename"
              style={{ fontSize: "10px", fontWeight: "bold", color: "#9A3412" }}
            >
              {getLabel("seeds.CUSTOM_HEADER", "+ SECONDARY SEEDS (HH / LL / CUSTOM)")}
            </span>
            <span style={{ fontSize: "9px", color: "#7C2D12", fontWeight: "bold" }}>
              {customSeeds.length} Added
            </span>
          </div>

          <div style={{ display: "flex", gap: "4px" }}>
            {(
              [
                { id: "HIGHER_HIGH", lbl: "Higher High" },
                { id: "LOWER_LOW", lbl: "Lower Low" },
                { id: "CUSTOM", lbl: "Custom" },
              ] as const
            ).map((t) => {
              const active = newSeedType === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    setNewSeedType(t.id);
                    setNewSeedSnap(getDefaultSnapForType(t.id));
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

          <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
            <input
              type="text"
              placeholder="Label (opt, e.g. HH2, HL1)"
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

          <div style={{ display: "flex", gap: "4px" }}>
            <input
              type="text"
              placeholder="YYYY-MM-DD / Col"
              value={newSeedDate}
              onChange={(e) => {
                setNewSeedDate(e.target.value);
                if (customError) setCustomError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddCustomSeed();
              }}
              style={{
                width: "110px",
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
              placeholder="Price (₹)"
              value={newSeedPrice}
              onChange={(e) => {
                setNewSeedPrice(e.target.value);
                if (customError) setCustomError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddCustomSeed();
              }}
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
              onClick={handleAddCustomSeed}
              style={{
                padding: "3px 9px",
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

          {customError && (
            <div style={{ fontSize: "9px", color: "#B91C1C", fontWeight: "bold" }}>
              ⚠ {customError}
            </div>
          )}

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
              onClose();
            }}
            style={{
              width: "100%",
              padding: "5px 8px",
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
            🎯 1M → 1W → 1D Graph Pick ({newSeedSnap.replace("_", " ")})
          </button>

          {customSeeds.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "2px" }}>
              {customSeeds.map((cs) => {
                const color = getSeedTypeColor(cs.type);
                const snapForRepick = cs.snapMode || getDefaultSnapForType(cs.type);
                return (
                  <div
                    key={cs.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "4px",
                      padding: "4px 6px",
                      backgroundColor: "#FFFFFF",
                      border: `1px solid ${color}55`,
                      borderRadius: "4px",
                      fontSize: "9px",
                    }}
                  >
                    <span
                      style={{
                        color,
                        fontWeight: "bold",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={`${cs.label}: ${cs.date || `Col ${cs.gridCol}`} @ ₹${cs.price}`}
                    >
                      {cs.label}: {cs.date || `T+${cs.gridCol}`} @ ₹{cs.price.toLocaleString("en-IN")}
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: "3px", flexShrink: 0 }}>
                      <button
                        onClick={() => toggleCustomSeedLock(cs.id)}
                        style={{
                          padding: "1px 5px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          fontFamily: "'Courier New', Courier, monospace",
                          borderRadius: "3px",
                          border: `1px solid ${cs.locked ? "#2E7D32" : "#94A3B8"}`,
                          backgroundColor: cs.locked ? "#E8F5E9" : "#F8FAFC",
                          color: cs.locked ? "#1B5E20" : "#475569",
                          cursor: "pointer",
                        }}
                        title={cs.locked ? "Locked (click to unlock for Re-pick)" : "Unlocked (click to lock)"}
                      >
                        {cs.locked ? "🔒 Lock" : "🔓 Open"}
                      </button>
                      <button
                        disabled={cs.locked}
                        onClick={() => {
                          if (cs.locked) return;
                          setActiveCustomSeedPick({
                            seedId: cs.id,
                            type: cs.type,
                            label: cs.label,
                            snapMode: snapForRepick,
                          });
                          onClose();
                        }}
                        style={{
                          padding: "1px 5px",
                          fontSize: "8.5px",
                          fontWeight: "bold",
                          fontFamily: "'Courier New', Courier, monospace",
                          borderRadius: "3px",
                          border: "1px solid #C2410C",
                          backgroundColor: cs.locked ? "#F1F5F9" : "#FFF7ED",
                          color: cs.locked ? "#94A3B8" : "#9A3412",
                          cursor: cs.locked ? "not-allowed" : "pointer",
                        }}
                        title={cs.locked ? "Unlock seed first to re-pick" : `Re-pick on chart (${snapForRepick.replace("_", " ")})`}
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
                          fontSize: "10px",
                          fontWeight: "bold",
                          padding: "0 3px",
                        }}
                        title="Remove secondary seed (undoable with Ctrl+Z)"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Footer — Always Visible */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderTop: "1px solid rgba(74, 120, 102, 0.25)",
          padding: "8px 14px",
          backgroundColor: "#FAF9F5",
          flexShrink: 0,
        }}
      >
        <button
          disabled={totalSeeds === 0}
          onClick={handleClearAll}
          style={{
            fontSize: "10px",
            color: totalSeeds > 0 ? "#C62828" : "#94A3B8",
            background: "none",
            border: "none",
            cursor: totalSeeds > 0 ? "pointer" : "not-allowed",
            fontWeight: "bold",
            fontFamily: "'Courier New', Courier, monospace",
          }}
        >
          🗑 Clear All Seeds{totalSeeds > 0 ? ` (${totalSeeds})` : ""}
        </button>
        <button
          onClick={onClose}
          style={{
            padding: "4px 14px",
            backgroundColor: "#2E7D32",
            color: "#FFFFFF",
            border: "none",
            borderRadius: "4px",
            fontSize: "10px",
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
