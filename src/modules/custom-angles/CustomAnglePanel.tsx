import React, { useState, useEffect, useRef } from "react";
import { useGridState } from "../../store/useGridState";
import { MenuBarController } from "../menu-bar/MenuBarController";
import { useMenuLabels } from "../menu-bar/MenuLabelRegistry";
import {
  STEEP_ANGLE_KEYS,
  BALANCE_ANGLE_KEYS,
  SLOW_ANGLE_KEYS,
  GANN_ANGLE_COLOR_MAP,
  MIN_RATIO_MULT,
  MAX_RATIO_MULT,
  PresetAngleKey,
  AngleSnapMode,
  CustomGannAngle,
  makeRatioKey,
  resolveAngleDisplayCol,
  isAngleVisibleOnTimeframe,
} from "./CustomAngleEngine";

export const CustomAnglePanel: React.FC = () => {
  const isAnglePanelOpen = useGridState((s) => s.isAnglePanelOpen);
  const setAnglePanelOpen = useGridState((s) => s.setAnglePanelOpen);
  const isAngleDrawMode = useGridState((s) => s.isAngleDrawMode);
  const setAngleDrawMode = useGridState((s) => s.setAngleDrawMode);
  const selectedAngleKey = useGridState((s) => s.selectedAngleKey);
  const setSelectedAngleKey = useGridState((s) => s.setSelectedAngleKey);
  const selectedAngleTrend = useGridState((s) => s.selectedAngleTrend);
  const setSelectedAngleTrend = useGridState((s) => s.setSelectedAngleTrend);
  const angleSnapMode = useGridState((s) => s.angleSnapMode);
  const setAngleSnapMode = useGridState((s) => s.setAngleSnapMode);
  const customAngles = useGridState((s) => s.customAngles);
  const selectedAngleId = useGridState((s) => s.selectedAngleId);
  const hoveredAngleId = useGridState((s) => s.hoveredAngleId);
  const editingAngleId = useGridState((s) => s.editingAngleId);
  const setSelectedAngleId = useGridState((s) => s.setSelectedAngleId);
  const setHoveredAngleId = useGridState((s) => s.setHoveredAngleId);
  const setEditingAngleId = useGridState((s) => s.setEditingAngleId);
  const addCustomAngle = useGridState((s) => s.addCustomAngle);
  const toggleCustomAngleVisibility = useGridState((s) => s.toggleCustomAngleVisibility);
  const updateCustomAngleAnchor = useGridState((s) => s.updateCustomAngleAnchor);
  const deleteCustomAngle = useGridState((s) => s.deleteCustomAngle);
  const clearAllCustomAngles = useGridState((s) => s.clearAllCustomAngles);
  const lowestSeed = useGridState((s) => s.lowestSeed);
  const highestSeed = useGridState((s) => s.highestSeed);
  const candles = useGridState((s) => s.candles);
  const timePerUnit = useGridState((s) => s.timePerUnit);
  const showLeftAxis = useGridState((s) => s.showLeftAxis);
  const showRightAxis = useGridState((s) => s.showRightAxis);
  const { getLabel } = useMenuLabels();

  const [editCol, setEditCol] = useState<string>("");
  const [editPrice, setEditPrice] = useState<string>("");
  const [editError, setEditError] = useState<string | null>(null);

  const [customP, setCustomP] = useState<string>("");
  const [customT, setCustomT] = useState<string>("");
  const [ratioError, setRatioError] = useState<string | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  // Reset custom drag offset whenever the panel is closed so reopening always docks cleanly below toolbar
  useEffect(() => {
    if (!isAnglePanelOpen) {
      setDragPos(null);
      setIsDragging(false);
    }
  }, [isAnglePanelOpen]);

  // Smooth viewport-clamped dragging from the header bar (respects axes & resizes — P1-7)
  useEffect(() => {
    const clampDragPos = (x: number, y: number) => {
      const toolbarEl = document.getElementById("gann-drafting-toolbar");
      const minY = toolbarEl ? Math.ceil(toolbarEl.getBoundingClientRect().bottom + 8) : 96;
      const minX = showLeftAxis ? 90 : 10;
      const rightReserve = showRightAxis ? 96 : 12;
      const panelW = panelRef.current?.offsetWidth ?? 286;
      const maxX = Math.max(minX, window.innerWidth - panelW - rightReserve);
      const maxY = Math.max(minY, window.innerHeight - 120);
      return {
        x: Math.round(Math.min(maxX, Math.max(minX, x))),
        y: Math.round(Math.min(maxY, Math.max(minY, y))),
      };
    };

    const handleResize = () => {
      setDragPos((prev) => (prev ? clampDragPos(prev.x, prev.y) : null));
    };
    window.addEventListener("resize", handleResize);

    if (!isDragging) {
      return () => window.removeEventListener("resize", handleResize);
    }
    const handleMove = (e: MouseEvent) => {
      setDragPos(clampDragPos(e.clientX - dragOffsetRef.current.dx, e.clientY - dragOffsetRef.current.dy));
    };
    const handleUp = () => setIsDragging(false);
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mouseup", handleUp);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mouseup", handleUp);
    };
  }, [isDragging, showLeftAxis, showRightAxis]);

  // Scroll matching row into view whenever an angle is selected on the canvas
  useEffect(() => {
    if (isAnglePanelOpen && selectedAngleId && rowRefs.current[selectedAngleId]) {
      rowRefs.current[selectedAngleId]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [isAnglePanelOpen, selectedAngleId]);

  // Populate inline editor fields only when editingAngleId changes (never resets active typing on unrelated mutations)
  useEffect(() => {
    if (editingAngleId) {
      const target = useGridState.getState().customAngles.find((a) => a.id === editingAngleId);
      if (target) {
        setEditCol(String(target.anchorCol));
        setEditPrice(String(target.anchorPrice));
      }
    }
  }, [editingAngleId]);

  if (!isAnglePanelOpen) return null;

  const activeTf = timePerUnit || "1D";
  const laneAngles = customAngles.filter((a) => isAngleVisibleOnTimeframe(a, activeTf));
  const panelTitle = getLabel("tools.GANN_ANGLES", "Gann Angles (8*1 – 1*8)");

  const startEditing = (angle: CustomGannAngle) => {
    setSelectedAngleId(angle.id);
    setEditingAngleId(angle.id);
    setEditCol(String(angle.anchorCol));
    setEditPrice(String(angle.anchorPrice));
    setEditError(null);
  };

  const commitEdit = (angle: CustomGannAngle) => {
    const colStr = editCol.trim();
    const priceStr = editPrice.trim();
    const parsedCol = colStr === "" ? NaN : Number(colStr);
    const parsedPrice = priceStr === "" ? NaN : Number(priceStr);
    if (!Number.isFinite(parsedCol) || parsedCol < 0 || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setEditError("Enter valid non-negative Col (≥ 0) and Price (₹ ≥ 0)");
      return;
    }
    // Preserve calendar anchorDate when only anchorPrice changed (P1-5)
    const colChanged = Math.abs(parsedCol - angle.anchorCol) > 1e-4;
    updateCustomAngleAnchor(
      angle.id,
      parsedCol,
      parsedPrice,
      colChanged ? undefined : angle.anchorDate
    );
    setEditError(null);
    setEditingAngleId(null);
  };

  const handleSelectPreset = (key: PresetAngleKey) => {
    setSelectedAngleKey(key);
    setRatioError(null);
    if (!isAngleDrawMode) {
      setAngleDrawMode(true);
    }
  };

  const handleApplyCustomRatio = () => {
    const pStr = customP.trim();
    const tStr = customT.trim();
    const p = pStr === "" ? NaN : Number(pStr);
    const t = tStr === "" ? NaN : Number(tStr);
    if (
      !Number.isFinite(p) ||
      p < MIN_RATIO_MULT ||
      p > MAX_RATIO_MULT ||
      !Number.isFinite(t) ||
      t < MIN_RATIO_MULT ||
      t > MAX_RATIO_MULT
    ) {
      setRatioError(`Enter P & T between ${MIN_RATIO_MULT} and ${MAX_RATIO_MULT}`);
      return;
    }
    const key = makeRatioKey(p, t);
    setSelectedAngleKey(key);
    setRatioError(null);
    if (!isAngleDrawMode) {
      setAngleDrawMode(true);
    }
    setCustomP("");
    setCustomT("");
  };

  const renderPresetButton = (key: PresetAngleKey) => {
    const info = GANN_ANGLE_COLOR_MAP[key];
    const isSelected = selectedAngleKey === key;
    return (
      <button
        type="button"
        aria-pressed={isSelected}
        key={key}
        onClick={() => handleSelectPreset(key)}
        title={`${key} — ${info.name} (${info.color})`}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "3px",
          padding: "4px 2px",
          borderRadius: "4px",
          cursor: "pointer",
          fontSize: "10px",
          fontWeight: "bold",
          fontFamily: "'Courier New', Courier, monospace",
          border: isSelected ? `2px solid ${info.color}` : "1px solid rgba(74, 120, 102, 0.3)",
          backgroundColor: isSelected ? `${info.color}18` : "#FFFFFF",
          color: isSelected ? info.color : "#333",
        }}
      >
        <span
          style={{
            width: "7px",
            height: "7px",
            borderRadius: "50%",
            backgroundColor: info.color,
            display: "inline-block",
            flexShrink: 0,
          }}
        />
        {key}
      </button>
    );
  };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={panelTitle}
      data-angle-panel="true"
      style={{
        position: "fixed",
        top: dragPos ? `${dragPos.y}px` : "var(--gann-toolbar-bottom, 146px)",
        left: dragPos ? `${dragPos.x}px` : "var(--gann-toolbar-left, 90px)",
        width: "286px",
        maxHeight: dragPos
          ? `calc(100vh - ${dragPos.y + 44}px)`
          : "calc(100vh - var(--gann-toolbar-bottom, 146px) - 44px)",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "rgba(247, 246, 240, 0.96)",
        border: "1px solid rgba(74, 120, 102, 0.45)",
        borderRadius: "6px",
        boxShadow: "0 4px 16px rgba(30, 42, 36, 0.14)",
        fontFamily: "'Courier New', Courier, monospace",
        color: "#2C2C2C",
        zIndex: dragPos ? 255 : 115,
        overflow: "hidden",
      }}
    >
      {/* Draggable Header (double-click to snap back under toolbar) */}
      <div
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          const rect = panelRef.current?.getBoundingClientRect();
          if (!rect) return;
          dragOffsetRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
          setIsDragging(true);
        }}
        onDoubleClick={() => setDragPos(null)}
        title="Drag to move panel · Double-click to reset position"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "7px 10px",
          backgroundColor: "rgba(74, 120, 102, 0.12)",
          borderBottom: "1px solid rgba(74, 120, 102, 0.25)",
          cursor: isDragging ? "grabbing" : "grab",
          userSelect: "none",
        }}
      >
        <span style={{ fontSize: "11px", fontWeight: "bold", color: "#1E2A24" }}>
          📐 {panelTitle}
        </span>
        <button
          type="button"
          aria-label="Close Gann Angles Panel"
          onClick={() => setAnglePanelOpen(false)}
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: "bold",
            color: "#555",
            padding: "0 4px",
          }}
          title="Close Angles Panel"
        >
          ✕
        </button>
      </div>

      {/* Scrollable Body */}
      <div style={{ padding: "8px 10px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "8px" }}>
        {/* Draw Mode Toggle */}
        <button
          onClick={() => setAngleDrawMode(!isAngleDrawMode)}
          style={{
            width: "100%",
            padding: "6px 8px",
            borderRadius: "4px",
            border: isAngleDrawMode ? "1.5px solid #1B5E20" : "1px solid rgba(74, 120, 102, 0.45)",
            backgroundColor: isAngleDrawMode ? "#E8F5E9" : "#FFFFFF",
            color: isAngleDrawMode ? "#1B5E20" : "#2C2C2C",
            fontFamily: "'Courier New', Courier, monospace",
            fontSize: "10.5px",
            fontWeight: "bold",
            cursor: "pointer",
          }}
        >
          {isAngleDrawMode
            ? `● Armed (${selectedAngleTrend === "BUY" ? "▲" : "▼"} ${selectedAngleKey}) — Click 1 Point`
            : "○ Arm 1-Click Angle Draw"}
        </button>
        {isAngleDrawMode && (
          <div style={{ fontSize: "9px", color: "#1B5E20", textAlign: "center", marginTop: "-4px" }}>
            Auto-disarms after 1 ray · Press Esc to cancel
          </div>
        )}

        {/* Trend Mode */}
        <div style={{ display: "flex", gap: "4px" }}>
          <button
            onClick={() => setSelectedAngleTrend("BUY")}
            style={{
              flex: 1,
              padding: "5px 6px",
              fontSize: "10px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              cursor: "pointer",
              border: selectedAngleTrend === "BUY" ? "1.5px solid #15803D" : "1px solid rgba(74,120,102,0.3)",
              backgroundColor: selectedAngleTrend === "BUY" ? "#DCFCE7" : "#FFFFFF",
              color: selectedAngleTrend === "BUY" ? "#166534" : "#444",
            }}
          >
            ▲ Buy Trend
          </button>
          <button
            onClick={() => setSelectedAngleTrend("SELL")}
            style={{
              flex: 1,
              padding: "5px 6px",
              fontSize: "10px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "4px",
              cursor: "pointer",
              border: selectedAngleTrend === "SELL" ? "1.5px solid #B91C1C" : "1px solid rgba(74,120,102,0.3)",
              backgroundColor: selectedAngleTrend === "SELL" ? "#FEE2E2" : "#FFFFFF",
              color: selectedAngleTrend === "SELL" ? "#991B1B" : "#444",
            }}
          >
            ▼ Sell Trend
          </button>
        </div>

        {/* Group 1: STEEP Angles (8*1 to 2*1) */}
        <div>
          <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#9F1239", marginBottom: "3px" }}>
            STEEP ANGLES (ABOVE 1*1):
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px" }}>
            {STEEP_ANGLE_KEYS.map(renderPresetButton)}
          </div>
        </div>

        {/* Group 2: BALANCE Angle (1*1) */}
        <div>
          <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#DC2626", marginBottom: "3px" }}>
            BALANCE LINE (45°):
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "4px" }}>
            {BALANCE_ANGLE_KEYS.map(renderPresetButton)}
          </div>
        </div>

        {/* Group 3: SLOW Angles (1*2 to 1*8) */}
        <div>
          <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#2563EB", marginBottom: "3px" }}>
            SLOW ANGLES (BELOW 1*1):
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "4px" }}>
            {SLOW_ANGLE_KEYS.map(renderPresetButton)}
          </div>
        </div>

        {/* Optional Custom P*T Ratio Input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "4px",
            padding: "4px 6px",
            backgroundColor: "rgba(74, 120, 102, 0.07)",
            borderRadius: "4px",
            border: "1px solid rgba(74, 120, 102, 0.22)",
          }}
        >
          <span style={{ fontSize: "8.5px", fontWeight: "bold", color: "#4A7866", whiteSpace: "nowrap" }}>
            P*T:
          </span>
          <input
            aria-label="Custom angle price multiplier P"
            type="number"
            step="any"
            min={MIN_RATIO_MULT}
            max={MAX_RATIO_MULT}
            placeholder="P"
            value={customP}
            onChange={(e) => {
              setCustomP(e.target.value);
              if (ratioError) setRatioError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleApplyCustomRatio();
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setCustomP("");
                setRatioError(null);
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            style={{
              width: "48px",
              fontSize: "9.5px",
              padding: "2px 4px",
              fontFamily: "'Courier New', Courier, monospace",
              border: "1px solid rgba(74,120,102,0.45)",
              borderRadius: "3px",
            }}
          />
          <span style={{ fontSize: "10px", fontWeight: "bold", color: "#4A7866" }}>*</span>
          <input
            aria-label="Custom angle time multiplier T"
            type="number"
            step="any"
            min={MIN_RATIO_MULT}
            max={MAX_RATIO_MULT}
            placeholder="T"
            value={customT}
            onChange={(e) => {
              setCustomT(e.target.value);
              if (ratioError) setRatioError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleApplyCustomRatio();
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setCustomT("");
                setRatioError(null);
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            style={{
              width: "48px",
              fontSize: "9.5px",
              padding: "2px 4px",
              fontFamily: "'Courier New', Courier, monospace",
              border: "1px solid rgba(74,120,102,0.45)",
              borderRadius: "3px",
            }}
          />
          <button
            type="button"
            onClick={handleApplyCustomRatio}
            style={{
              marginLeft: "auto",
              padding: "2px 7px",
              fontSize: "9px",
              fontWeight: "bold",
              fontFamily: "'Courier New', Courier, monospace",
              borderRadius: "3px",
              border: "1px solid #4A7866",
              backgroundColor: "#FFFFFF",
              color: "#1E2A24",
              cursor: "pointer",
            }}
            title="Apply custom Price*Time ratio (0.01–1000, e.g., 3*2 or 2*3)"
          >
            Set
          </button>
        </div>
        {ratioError && (
          <div role="alert" style={{ fontSize: "8.5px", color: "#B91C1C", fontWeight: "bold" }}>
            {ratioError}
          </div>
        )}

        {/* Anchor Snap Mode */}
        <div>
          <div style={{ fontSize: "8.5px", fontWeight: "bold", color: "#4A7866", marginBottom: "3px" }}>
            ANCHOR SNAP MODE:
          </div>
          <div style={{ display: "flex", gap: "4px" }}>
            {(
              [
                { id: "CANDLE_MAGNET", label: "🧲 Magnet", tip: "Weak Magnet (~20px): latches nearest candle HIGH/LOW; moves cleanly to Free outside 20px" },
                { id: "GRID_1_8", label: "⊞ 1/8\" Grid", tip: "Snap to 1/8-inch K&E grid intersections" },
                { id: "FREE", label: "✦ Free", tip: "Magnet Off: exact cursor (time, price) in Quadrant I" },
              ] as { id: AngleSnapMode; label: string; tip: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => setAngleSnapMode(opt.id)}
                title={opt.tip}
                style={{
                  flex: 1,
                  padding: "4px 3px",
                  fontSize: "9px",
                  fontWeight: angleSnapMode === opt.id ? "bold" : "normal",
                  fontFamily: "'Courier New', Courier, monospace",
                  borderRadius: "4px",
                  cursor: "pointer",
                  border: angleSnapMode === opt.id ? "1.5px solid #2E7D32" : "1px solid rgba(74,120,102,0.3)",
                  backgroundColor: angleSnapMode === opt.id ? "#E8F5E9" : "#FFFFFF",
                  color: angleSnapMode === opt.id ? "#1B5E20" : "#444",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div style={{ fontSize: "8.5px", color: "#5A6B62", marginTop: "3px" }}>
            Hold <b>Ctrl</b> to bypass Magnet • <b>Esc</b> to exit Draw Mode
          </div>
        </div>

        {/* Optional Quick-Place at Active Manual Seeds (Without Modifying Seeds) */}
        {(lowestSeed || highestSeed) && (
          <div style={{ display: "flex", gap: "4px" }}>
            {lowestSeed && (
              <button
                onClick={() => {
                  const resolvedCol = resolveAngleDisplayCol(
                    lowestSeed.date,
                    lowestSeed.gridCol,
                    candles,
                    timePerUnit || "1D"
                  );
                  addCustomAngle({
                    anchorCol: resolvedCol,
                    anchorPrice: lowestSeed.price,
                    anchorDate: lowestSeed.date,
                    latchType: "SEED_LOW",
                  });
                }}
                style={{
                  flex: 1,
                  padding: "4px 5px",
                  fontSize: "9px",
                  fontWeight: "bold",
                  fontFamily: "'Courier New', Courier, monospace",
                  borderRadius: "4px",
                  border: "1px solid rgba(46, 125, 50, 0.45)",
                  backgroundColor: "#F1F8E9",
                  color: "#1B5E20",
                  cursor: "pointer",
                }}
                title="Place selected angle at active Manual Lowest Seed (seed remains untouched)"
              >
                + At Low Seed
              </button>
            )}
            {highestSeed && (
              <button
                onClick={() => {
                  const resolvedCol = resolveAngleDisplayCol(
                    highestSeed.date,
                    highestSeed.gridCol,
                    candles,
                    timePerUnit || "1D"
                  );
                  addCustomAngle({
                    anchorCol: resolvedCol,
                    anchorPrice: highestSeed.price,
                    anchorDate: highestSeed.date,
                    latchType: "SEED_HIGH",
                  });
                }}
                style={{
                  flex: 1,
                  padding: "4px 5px",
                  fontSize: "9px",
                  fontWeight: "bold",
                  fontFamily: "'Courier New', Courier, monospace",
                  borderRadius: "4px",
                  border: "1px solid rgba(198, 40, 40, 0.45)",
                  backgroundColor: "#FFEBEE",
                  color: "#B71C1C",
                  cursor: "pointer",
                }}
                title="Place selected angle at active Manual Highest Seed (seed remains untouched)"
              >
                + At High Seed
              </button>
            )}
          </div>
        )}

        {/* Drawn Angles Individual Management List */}
        <div style={{ borderTop: "1px solid rgba(74, 120, 102, 0.25)", paddingTop: "6px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "5px",
            }}
          >
            <span style={{ fontSize: "9.5px", fontWeight: "bold", color: "#1E2A24" }}>
              DRAWN ANGLES ({laneAngles.length})
            </span>
            {customAngles.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const count = customAngles.length;
                  clearAllCustomAngles();
                  if (count > 0) {
                    MenuBarController.showToast(
                      `🧹 Cleared ${count} Gann angle${count > 1 ? "s" : ""} (Ctrl+Z to undo)`
                    );
                  }
                }}
                title="Clear all drawn Gann angles on this script (undoable with Ctrl+Z)"
                style={{
                  background: "none",
                  border: "none",
                  fontSize: "9px",
                  color: "#B91C1C",
                  cursor: "pointer",
                  fontFamily: "'Courier New', Courier, monospace",
                  textDecoration: "underline",
                }}
              >
                Clear All
              </button>
            )}
          </div>

          {laneAngles.length === 0 ? (
            <div style={{ fontSize: "9.5px", color: "#6B7C73", fontStyle: "italic", padding: "4px 0" }}>
              No custom angles drawn in this lane yet. Pick any angle (8*1–1*8) and click any candle or open chart point.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
              {laneAngles.map((angle) => {
                const isEditing = editingAngleId === angle.id;
                const isSelected = selectedAngleId === angle.id;
                const isHovered = hoveredAngleId === angle.id;
                return (
                  <div
                    key={angle.id}
                    ref={(el) => {
                      rowRefs.current[angle.id] = el;
                    }}
                    onMouseEnter={() => setHoveredAngleId(angle.id)}
                    onMouseLeave={() => setHoveredAngleId(null)}
                    onClick={() => setSelectedAngleId(angle.id)}
                    style={{
                      padding: "5px 6px",
                      borderRadius: "4px",
                      border: isSelected
                        ? `1.5px solid ${angle.color}`
                        : isHovered
                        ? `1px solid ${angle.color}AA`
                        : `1px solid ${angle.visible ? `${angle.color}44` : "rgba(0,0,0,0.12)"}`,
                      borderLeft: `${isSelected ? "4.5px" : "3.5px"} solid ${angle.color}`,
                      backgroundColor: isSelected
                        ? `${angle.color}16`
                        : isHovered
                        ? `${angle.color}0B`
                        : angle.visible
                        ? "#FFFFFF"
                        : "rgba(230,230,225,0.6)",
                      boxShadow: isSelected ? `0 0 0 1px ${angle.color}44` : "none",
                      opacity: angle.visible ? 1 : 0.65,
                      cursor: "pointer",
                      transition: "background-color 0.12s ease, border-color 0.12s ease",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "4px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
                        <span style={{ fontSize: "10.5px", fontWeight: "bold", color: angle.color }}>
                          {angle.label}
                        </span>
                        <span
                          style={{
                            fontSize: "8px",
                            padding: "1px 4px",
                            borderRadius: "3px",
                            backgroundColor: "rgba(74, 120, 102, 0.12)",
                            color: "#2A4B3E",
                            fontWeight: "bold",
                          }}
                        >
                          {angle.latchType}
                        </span>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: "3px" }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCustomAngleVisibility(angle.id);
                          }}
                          title={angle.visible ? "Hide Angle" : "Show Angle"}
                          style={{
                            background: "none",
                            border: "1px solid rgba(0,0,0,0.15)",
                            borderRadius: "3px",
                            padding: "1px 4px",
                            fontSize: "9px",
                            cursor: "pointer",
                          }}
                        >
                          {angle.visible ? "👁" : "◌"}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isEditing) setEditingAngleId(null);
                            else startEditing(angle);
                          }}
                          title="Edit Exact (Time, Price) Anchor"
                          style={{
                            background: "none",
                            border: "1px solid rgba(0,0,0,0.15)",
                            borderRadius: "3px",
                            padding: "1px 4px",
                            fontSize: "9px",
                            cursor: "pointer",
                          }}
                        >
                          ✎
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteCustomAngle(angle.id);
                          }}
                          title="Delete Angle"
                          style={{
                            background: "none",
                            border: "1px solid rgba(185,28,28,0.25)",
                            borderRadius: "3px",
                            padding: "1px 4px",
                            fontSize: "9px",
                            color: "#B91C1C",
                            cursor: "pointer",
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {!isEditing ? (
                      <div style={{ fontSize: "9px", color: "#4A5A52", marginTop: "2px" }}>
                        {angle.anchorDate} (Col {angle.anchorCol}) • ₹{angle.anchorPrice.toLocaleString("en-IN")}
                      </div>
                    ) : (
                      <div style={{ marginTop: "5px", display: "flex", flexDirection: "column", gap: "4px" }}>
                        <div style={{ display: "flex", gap: "4px" }}>
                          <label style={{ flex: 1, fontSize: "8.5px", color: "#444" }}>
                            Col (Time ≥0):
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={editCol}
                              onChange={(e) => {
                                setEditCol(e.target.value);
                                if (editError) setEditError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commitEdit(angle);
                                if (e.key === "Escape") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setEditError(null);
                                  setEditingAngleId(null);
                                }
                              }}
                              style={{
                                width: "100%",
                                fontSize: "9.5px",
                                padding: "2px 4px",
                                fontFamily: "'Courier New', Courier, monospace",
                                border: "1px solid rgba(74,120,102,0.5)",
                                borderRadius: "3px",
                                boxSizing: "border-box",
                              }}
                            />
                          </label>
                          <label style={{ flex: 1, fontSize: "8.5px", color: "#444" }}>
                            Price (₹ ≥0):
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={editPrice}
                              onChange={(e) => {
                                setEditPrice(e.target.value);
                                if (editError) setEditError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commitEdit(angle);
                                if (e.key === "Escape") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setEditError(null);
                                  setEditingAngleId(null);
                                }
                              }}
                              style={{
                                width: "100%",
                                fontSize: "9.5px",
                                padding: "2px 4px",
                                fontFamily: "'Courier New', Courier, monospace",
                                border: "1px solid rgba(74,120,102,0.5)",
                                borderRadius: "3px",
                                boxSizing: "border-box",
                              }}
                            />
                          </label>
                        </div>
                        {editError && (
                          <div role="alert" style={{ fontSize: "8px", color: "#B91C1C", fontWeight: "bold" }}>
                            {editError}
                          </div>
                        )}
                        <div style={{ display: "flex", gap: "4px", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditError(null);
                              setEditingAngleId(null);
                            }}
                            style={{
                              fontSize: "8.5px",
                              padding: "2px 6px",
                              borderRadius: "3px",
                              border: "1px solid #ccc",
                              backgroundColor: "#fff",
                              cursor: "pointer",
                            }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitEdit(angle);
                            }}
                            style={{
                              fontSize: "8.5px",
                              padding: "2px 7px",
                              borderRadius: "3px",
                              border: "1px solid #1B5E20",
                              backgroundColor: "#E8F5E9",
                              color: "#1B5E20",
                              fontWeight: "bold",
                              cursor: "pointer",
                            }}
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
