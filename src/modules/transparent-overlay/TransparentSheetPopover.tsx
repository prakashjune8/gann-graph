import React, { useEffect, useState } from "react";
import { useGridState } from "../../store/useGridState";
import { MenuBarUISupport } from "../menu-bar";
import { OverlaySheetRegistry } from "./OverlaySheetRegistry";
import {
  OVERLAY_PRICE_MULTIPLIERS,
  resolveGeneralSheetSpec,
} from "./TransparentOverlayEngine";
import {
  MASTER_360_SCALE_OPTIONS,
  MAX_MASTER_360_REPEAT,
  Master360AnchorSource,
  Master360Direction,
} from "../master-360-circle";

interface TransparentSheetPopoverProps {
  buttonStyle: React.CSSProperties;
  getLabel: (key: string, fallback: string) => string;
  onRenameContext: (
    key: string,
    defaultLabel: string,
    description?: string
  ) => (e: React.MouseEvent) => void;
}

export const TransparentSheetPopover: React.FC<TransparentSheetPopoverProps> = ({
  buttonStyle,
  getLabel,
  onRenameContext,
}) => {
  const transparentOverlay = useGridState((s) => s.transparentOverlay);
  const updateTransparentOverlay = useGridState((s) => s.updateTransparentOverlay);
  const isMaster360Enabled = useGridState((s) => s.master360Circle.enabled);
  const updateMaster360Circle = useGridState((s) => s.updateMaster360Circle);
  const pricePerUnit = useGridState((s) => s.pricePerUnit);

  const [sheetRegistryState, setSheetRegistryState] = useState(() => OverlaySheetRegistry.getState());
  const [customGenInput, setCustomGenInput] = useState("");
  const [customGenError, setCustomGenError] = useState<string | null>(null);
  const [customPermN, setCustomPermN] = useState("");
  const [customPermError, setCustomPermError] = useState<string | null>(null);
  const [customOverlayMult, setCustomOverlayMult] = useState("");
  const [customMultError, setCustomMultError] = useState<string | null>(null);

  useEffect(() => {
    return OverlaySheetRegistry.subscribe(() => {
      setSheetRegistryState(OverlaySheetRegistry.getState());
    });
  }, []);

  const handleAddPermanent = () => {
    const res = OverlaySheetRegistry.addPermanentSize(customPermN);
    if (res.ok && res.size) {
      // Preserve user's active priceMultiplier when adding a custom Permanent N×N (P1-1)
      updateTransparentOverlay({
        enabled: true,
        mode: "PERMANENT",
        permanentSize: res.size,
      });
      setCustomPermN("");
      setCustomPermError(null);
    } else {
      setCustomPermError(res.error || "Enter a whole integer N between 4 and 500");
    }
  };

  const handleApplyCustomMult = () => {
    const trimmed = customOverlayMult.trim();
    const v = Number(trimmed);
    if (!trimmed || !Number.isFinite(v) || v < 0.01 || v > 100) {
      setCustomMultError("Enter a multiplier between 0.01 and 100 (e.g. 0.5, 2)");
      return;
    }
    updateTransparentOverlay({ priceMultiplier: v });
    setCustomOverlayMult("");
    setCustomMultError(null);
  };

  const isSixteenthsIncompatible =
    transparentOverlay.mode === "PERMANENT" &&
    transparentOverlay.permanentSize <= 24 &&
    transparentOverlay.permanentSize !== 8;

  return (
    <div
      style={{
        ...MenuBarUISupport.getPopoverStyle({
          width: "276px",
          borderColor: "#0F766E",
        }),
        fontFamily: "'Courier New', Courier, monospace",
      }}
    >
      {/* GENERAL OVERLAY SHEETS */}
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
          gap: "4px",
        }}
      >
        <span>{getLabel("sheets.sec.GENERAL", "GENERAL OVERLAY SHEETS")}</span>
        <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
          {OverlaySheetRegistry.isGeneralCustomized() && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                OverlaySheetRegistry.resetGeneralSheets();
                if (
                  transparentOverlay.enabled &&
                  transparentOverlay.mode === "GENERAL" &&
                  !OverlaySheetRegistry.getGeneralSheetById(transparentOverlay.generalType)
                ) {
                  updateTransparentOverlay({ enabled: false });
                }
                setCustomGenError(null);
              }}
              title="Restore default General Overlay Sheets (Sq 52, 90, 144, Circle 360)"
              style={{
                border: "1px solid rgba(15, 118, 110, 0.35)",
                backgroundColor: "#F0FDFA",
                color: "#0F766E",
                borderRadius: "3px",
                padding: "1px 4px",
                fontSize: "8px",
                cursor: "pointer",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              ↺ Reset
            </button>
          )}
          <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
            {transparentOverlay.enabled && transparentOverlay.mode === "GENERAL"
              ? resolveGeneralSheetSpec(transparentOverlay.generalType).shortLabel
              : "OFF"}
          </span>
        </div>
      </div>

      {sheetRegistryState.generalSheets.length === 0 ? (
        <div style={{ fontSize: "9px", color: "#64748B", fontStyle: "italic", padding: "3px 2px" }}>
          No general sheets — add a custom size below or click Reset.
        </div>
      ) : (
        sheetRegistryState.generalSheets.map((spec) => {
          const st = spec.id;
          const stKey = `sheets.${st}`;
          const isActive =
            transparentOverlay.enabled &&
            transparentOverlay.mode === "GENERAL" &&
            transparentOverlay.generalType === st;
          return (
            <div key={st} style={{ display: "flex", gap: "3px", alignItems: "stretch" }}>
              <button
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
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "6px 8px",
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
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  OverlaySheetRegistry.deleteGeneralSheet(st);
                  if (isActive) {
                    updateTransparentOverlay({ enabled: false });
                  }
                }}
                title={`Delete ${spec.label} button`}
                style={{
                  ...buttonStyle,
                  width: "24px",
                  padding: "0",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "11px",
                  fontWeight: "bold",
                  backgroundColor: "#FEF2F2",
                  color: "#B91C1C",
                  borderColor: "rgba(185, 28, 28, 0.35)",
                }}
              >
                ×
              </button>
            </div>
          );
        })
      )}

      {/* Add Custom General Overlay Sheet */}
      <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
        <input
          type="text"
          placeholder="Add Sq (e.g. 72, 120, 240)"
          value={customGenInput}
          aria-invalid={Boolean(customGenError)}
          onChange={(e) => {
            setCustomGenInput(e.target.value);
            if (customGenError) setCustomGenError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const res = OverlaySheetRegistry.addGeneralSheet(customGenInput);
              if (res.ok && res.item) {
                updateTransparentOverlay({
                  enabled: true,
                  mode: "GENERAL",
                  generalType: res.item.id,
                });
                setCustomGenInput("");
                setCustomGenError(null);
              } else {
                setCustomGenError(res.error || "Enter a square size (4–1000)");
              }
            }
          }}
          style={{
            flex: 1,
            padding: "3px 6px",
            fontSize: "9.5px",
            fontFamily: "'Courier New', Courier, monospace",
            border: customGenError ? "1px solid #DC2626" : "1px solid rgba(15, 118, 110, 0.45)",
            borderRadius: "3px",
          }}
        />
        <button
          onClick={() => {
            const res = OverlaySheetRegistry.addGeneralSheet(customGenInput);
            if (res.ok && res.item) {
              updateTransparentOverlay({
                enabled: true,
                mode: "GENERAL",
                generalType: res.item.id,
              });
              setCustomGenInput("");
              setCustomGenError(null);
            } else {
              setCustomGenError(res.error || "Enter a square size (4–1000)");
            }
          }}
          title="Add custom General Overlay Sheet button"
          style={{
            ...buttonStyle,
            padding: "3px 8px",
            fontSize: "9px",
            backgroundColor: "#F0FDFA",
            borderColor: "#0F766E",
            color: "#0F766E",
            fontWeight: "bold",
          }}
        >
          + Add
        </button>
      </div>
      {customGenError && (
        <div style={{ fontSize: "8.5px", color: "#B91C1C", marginTop: "-3px" }}>
          {customGenError}
        </div>
      )}

      {/* PERMANENT CHART (N×N): 8, 9, 10, 12, 16, 19 (361), User Custom */}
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
          gap: "4px",
        }}
      >
        <span>{getLabel("sheets.sec.PERMANENT", "PERMANENT CHART (N×N)")}</span>
        <div style={{ display: "flex", alignItems: "center", gap: "5px" }}>
          {OverlaySheetRegistry.isPermanentCustomized() && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                OverlaySheetRegistry.resetPermanentSizes();
                const nextPerms = OverlaySheetRegistry.getState().permanentSizes;
                if (!nextPerms.includes(transparentOverlay.permanentSize)) {
                  updateTransparentOverlay({
                    ...(transparentOverlay.enabled && transparentOverlay.mode === "PERMANENT"
                      ? { enabled: false }
                      : {}),
                    permanentSize: nextPerms[0] ?? 19,
                  });
                }
                setCustomPermError(null);
              }}
              title="Restore default Permanent Chart buttons (8, 9, 10, 12, 16, 19)"
              style={{
                border: "1px solid rgba(29, 78, 216, 0.35)",
                backgroundColor: "#EFF6FF",
                color: "#1D4ED8",
                borderRadius: "3px",
                padding: "1px 4px",
                fontSize: "8px",
                cursor: "pointer",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              ↺ Reset
            </button>
          )}
          <span style={{ fontSize: "8.5px", fontWeight: "normal", color: "#546E7A" }}>
            {transparentOverlay.enabled && transparentOverlay.mode === "PERMANENT"
              ? `${transparentOverlay.permanentSize}² = ${transparentOverlay.permanentSize * transparentOverlay.permanentSize}`
              : "N×N / Custom"}
          </span>
        </div>
      </div>

      {/* Direct Turn OFF pill if another symbol had a deleted custom Permanent N saved (P1-5) */}
      {transparentOverlay.enabled &&
        transparentOverlay.mode === "PERMANENT" &&
        !sheetRegistryState.permanentSizes.includes(transparentOverlay.permanentSize) && (
          <button
            onClick={() => updateTransparentOverlay({ enabled: false })}
            title="This symbol has a deleted custom Permanent size active. Click to turn it OFF."
            style={{
              ...buttonStyle,
              width: "100%",
              justifyContent: "center",
              padding: "4px 6px",
              fontSize: "8.5px",
              backgroundColor: "#FEF2F2",
              color: "#B91C1C",
              borderColor: "#FCA5A5",
              fontWeight: "bold",
            }}
          >
            Active Unlisted Perm {transparentOverlay.permanentSize}×{transparentOverlay.permanentSize} — Turn OFF
          </button>
        )}

      {sheetRegistryState.permanentSizes.length === 0 ? (
        <div style={{ fontSize: "9px", color: "#64748B", fontStyle: "italic", padding: "3px 2px" }}>
          No permanent sizes — add N below or click Reset.
        </div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: "4px",
            maxHeight: "144px",
            overflowY: "auto",
            paddingRight: "2px",
          }}
        >
          {sheetRegistryState.permanentSizes.map((n) => {
            const permKey = `sheets.PERM_${n}`;
            const isActive =
              transparentOverlay.enabled &&
              transparentOverlay.mode === "PERMANENT" &&
              transparentOverlay.permanentSize === n;
            return (
              <div key={n} style={{ display: "flex", alignItems: "stretch", minWidth: 0 }}>
                <button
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
                  onContextMenu={onRenameContext(permKey, String(n), `Permanent Chart ${n}×${n}`)}
                  title={`Permanent Chart ${n}×${n} = ${n * n} (Right-click to rename)`}
                  style={{
                    ...buttonStyle,
                    flex: 1,
                    minWidth: 0,
                    overflow: "hidden",
                    gap: "2px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "5px 4px",
                    fontSize: "9.5px",
                    borderTopRightRadius: 0,
                    borderBottomRightRadius: 0,
                    backgroundColor: isActive ? "#1D4ED8" : "#FFFFFF",
                    color: isActive ? "#FFFFFF" : "#1E2A24",
                    borderColor: isActive ? "#1D4ED8" : "rgba(29, 78, 216, 0.35)",
                    fontWeight: isActive ? "bold" : "normal",
                  }}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {getLabel(permKey, String(n))}
                  </span>
                  <span style={{ fontSize: "7.5px", opacity: isActive ? 1 : 0.72, flexShrink: 0 }}>
                    {n * n}
                  </span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    OverlaySheetRegistry.deletePermanentSize(n);
                    const nextPerms = OverlaySheetRegistry.getState().permanentSizes;
                    if (transparentOverlay.permanentSize === n) {
                      updateTransparentOverlay({
                        ...(isActive ? { enabled: false } : {}),
                        permanentSize: nextPerms[0] ?? 19,
                      });
                    }
                  }}
                  title={`Delete Permanent ${n}×${n} button`}
                  style={{
                    ...buttonStyle,
                    width: "17px",
                    flexShrink: 0,
                    padding: "0",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "10px",
                    fontWeight: "bold",
                    borderLeft: "none",
                    borderTopLeftRadius: 0,
                    borderBottomLeftRadius: 0,
                    backgroundColor: "#FEF2F2",
                    color: "#B91C1C",
                    borderColor: "rgba(185, 28, 28, 0.35)",
                  }}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Custom Permanent Chart N×N Button */}
      <div style={{ display: "flex", gap: "4px", alignItems: "center" }}>
        <input
          type="text"
          inputMode="numeric"
          placeholder="Add N (e.g. 24, 27, 36)"
          value={customPermN}
          aria-invalid={Boolean(customPermError)}
          onChange={(e) => {
            setCustomPermN(e.target.value);
            if (customPermError) setCustomPermError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAddPermanent();
            }
          }}
          style={{
            flex: 1,
            padding: "3px 6px",
            fontSize: "9.5px",
            fontFamily: "'Courier New', Courier, monospace",
            border: customPermError ? "1px solid #DC2626" : "1px solid rgba(29, 78, 216, 0.45)",
            borderRadius: "3px",
          }}
        />
        <button
          onClick={handleAddPermanent}
          title="Add custom Permanent Chart (N×N) button"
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
          + Add
        </button>
      </div>
      {customPermError && (
        <div style={{ fontSize: "8.5px", color: "#B91C1C", marginTop: "-3px" }}>
          {customPermError}
        </div>
      )}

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
                onClick={() => {
                  updateTransparentOverlay({ priceMultiplier: m });
                  setCustomMultError(null);
                }}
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
            max={100}
            placeholder="Custom (e.g. 2)"
            value={customOverlayMult}
            aria-invalid={Boolean(customMultError)}
            onChange={(e) => {
              setCustomOverlayMult(e.target.value);
              if (customMultError) setCustomMultError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleApplyCustomMult();
              }
            }}
            style={{
              flex: 1,
              minWidth: "60px",
              padding: "3px 5px",
              fontSize: "8.5px",
              fontFamily: "'Courier New', Courier, monospace",
              border: customMultError ? "1px solid #DC2626" : "1px solid rgba(15, 118, 110, 0.45)",
              borderRadius: "3px",
            }}
            title="Enter custom Price-Unit Multiplier (0.01–100) and press Custom or Enter"
          />
          <button
            onClick={handleApplyCustomMult}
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
        {customMultError && (
          <div style={{ fontSize: "8px", color: "#B91C1C" }}>{customMultError}</div>
        )}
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
          disabled={isSixteenthsIncompatible}
          onClick={() =>
            updateTransparentOverlay({ showSixteenths: !transparentOverlay.showSixteenths })
          }
          title={
            isSixteenthsIncompatible
              ? `1/16ths applies to 8-division grids (Permanent ${transparentOverlay.permanentSize}×${transparentOverlay.permanentSize} uses native ${transparentOverlay.permanentSize}-unit divisions)`
              : "Toggle 1/16th fine internal grid subdivisions"
          }
          style={{
            ...buttonStyle,
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "3px 6px",
            fontSize: "8.5px",
            backgroundColor: !isSixteenthsIncompatible && transparentOverlay.showSixteenths ? "#CCFBF1" : "#FFFFFF",
            borderColor: !isSixteenthsIncompatible && transparentOverlay.showSixteenths ? "#0F766E" : "rgba(74, 120, 102, 0.30)",
            color: !isSixteenthsIncompatible && transparentOverlay.showSixteenths ? "#0F766E" : "#555",
            fontWeight: !isSixteenthsIncompatible && transparentOverlay.showSixteenths ? "bold" : "normal",
            opacity: isSixteenthsIncompatible ? 0.45 : 1,
            cursor: isSixteenthsIncompatible ? "not-allowed" : "pointer",
          }}
        >
          <span>1/16ths</span>
          <span>{isSixteenthsIncompatible ? "N/A" : transparentOverlay.showSixteenths ? "ON" : "OFF"}</span>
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
          onContextMenu={onRenameContext("sheets.DELETE_OVERLAY", "Delete Overlay Sheet", "Delete Active Overlay Sheet Button")}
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
          🗑 {getLabel("sheets.DELETE_OVERLAY", "Delete Overlay Sheet")}
        </button>
      )}

      {/* ISOLATED MASTER CHART 360° CIRCLE SECTION (P2-6) */}
      <Master360CircleSection
        buttonStyle={buttonStyle}
        getLabel={getLabel}
        onRenameContext={onRenameContext}
      />

      {transparentOverlay.enabled && isMaster360Enabled && (
        <button
          type="button"
          onClick={() => {
            updateTransparentOverlay({ enabled: false, timeRepeat: 1, priceRepeat: 1 });
            updateMaster360Circle({ enabled: false, timeRepeat: 1, priceRepeat: 1 });
          }}
          onContextMenu={onRenameContext("sheets.DELETE_ALL", "Delete All Overlay Sheets", "Delete All Overlay Sheets Button")}
          title="Delete / remove all active Transparent Sheets at once (Right-click to rename)"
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
          🗑 {getLabel("sheets.DELETE_ALL", "Delete All Overlay Sheets")}
        </button>
      )}
    </div>
  );
};

const Master360CircleSection: React.FC<TransparentSheetPopoverProps> = React.memo(({
  buttonStyle,
  getLabel,
  onRenameContext,
}) => {
  const master360Circle = useGridState((s) => s.master360Circle);
  const toggleMaster360Circle = useGridState((s) => s.toggleMaster360Circle);
  const updateMaster360Circle = useGridState((s) => s.updateMaster360Circle);
  const pricePerUnit = useGridState((s) => s.pricePerUnit);

  const sfCur = master360Circle.scaleFactor ?? 1;
  const safePpu = Number.isFinite(pricePerUnit) && pricePerUnit > 0 ? pricePerUnit : 25;
  const cycleSpanInr = Math.round(72 * sfCur * safePpu);
  const anchorCur: Master360AnchorSource = master360Circle.anchorSource || "AUTO_SWING";
  const dirCur: Master360Direction = master360Circle.direction === "DOWN" ? "DOWN" : "UP";

  return (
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
            ? `${sfCur}× • ${master360Circle.timeRepeat ?? 1}×${master360Circle.priceRepeat ?? 1}`
            : "OFF"}
        </span>
      </div>

      <button
        type="button"
        aria-pressed={master360Circle.enabled}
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

      {/* Effective ₹/360° Cycle Height & Anchor/Direction Controls (P1-3) */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: "8px",
          color: "#047857",
          fontWeight: "bold",
          backgroundColor: "#ECFDF5",
          border: "1px solid rgba(4, 120, 87, 0.22)",
          borderRadius: "3px",
          padding: "2px 5px",
        }}
      >
        <span>1 Cycle ({72 * sfCur}×{72 * sfCur} sq)</span>
        <span>₹{cycleSpanInr.toLocaleString("en-IN")} / 360°</span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "3px", fontSize: "8.2px", color: "#047857" }}>
        <span style={{ fontWeight: "bold", minWidth: "38px" }}>Anchor:</span>
        {(
          [
            { id: "AUTO_SWING", label: "Auto" },
            { id: "LOWEST_SEED", label: "Low" },
            { id: "HIGHEST_SEED", label: "High" },
          ] as const
        ).map((opt) => {
          const active = anchorCur === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() =>
                updateMaster360Circle({
                  anchorSource: opt.id,
                  direction: opt.id === "HIGHEST_SEED" ? "DOWN" : opt.id === "LOWEST_SEED" ? "UP" : dirCur,
                })
              }
              style={{
                ...buttonStyle,
                flex: 1,
                justifyContent: "center",
                padding: "2px 3px",
                fontSize: "8px",
                backgroundColor: active ? "#047857" : "#FFFFFF",
                color: active ? "#FFFFFF" : "#047857",
                borderColor: active ? "#047857" : "rgba(4, 120, 87, 0.35)",
                fontWeight: active ? "bold" : "normal",
              }}
            >
              {opt.label}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={dirCur === "DOWN"}
          onClick={() => updateMaster360Circle({ direction: dirCur === "UP" ? "DOWN" : "UP" })}
          title="Toggle Master 360° projection direction (Upward from anchor vs Downward from anchor, clipped to ₹0)"
          style={{
            ...buttonStyle,
            padding: "2px 5px",
            fontSize: "8px",
            backgroundColor: dirCur === "DOWN" ? "#B91C1C" : "#047857",
            color: "#FFFFFF",
            borderColor: dirCur === "DOWN" ? "#B91C1C" : "#047857",
            fontWeight: "bold",
          }}
        >
          {dirCur === "DOWN" ? "↓ Dn" : "↑ Up"}
        </button>
      </div>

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
        {MASTER_360_SCALE_OPTIONS.map((sf) => {
          const isSf = sfCur === sf;
          return (
            <button
              key={sf}
              type="button"
              aria-pressed={isSf}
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
        <span style={{ color: "#DC2626" }}>╋ 180°</span>
      </div>

      {/* Edge-to-Edge Cycle Repeat Controls (+ / −) for Master 360 Circle */}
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
                  type="button"
                  aria-pressed={active}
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
              type="button"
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
              type="button"
              onClick={() =>
                updateMaster360Circle({
                  priceRepeat: Math.min(MAX_MASTER_360_REPEAT, (master360Circle.priceRepeat ?? 1) + 1),
                })
              }
              disabled={(master360Circle.priceRepeat ?? 1) >= MAX_MASTER_360_REPEAT}
              title={`Add +1 vertical 360° cycle on Y-axis (up to ${MAX_MASTER_360_REPEAT}x)`}
              style={{
                ...buttonStyle,
                padding: "2px 7px",
                fontSize: "9.5px",
                fontWeight: "bold",
                backgroundColor: "#E0E7FF",
                color: "#312E81",
                borderColor: "#312E81",
                opacity: (master360Circle.priceRepeat ?? 1) >= MAX_MASTER_360_REPEAT ? 0.45 : 1,
                cursor: (master360Circle.priceRepeat ?? 1) >= MAX_MASTER_360_REPEAT ? "not-allowed" : "pointer",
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
                  type="button"
                  aria-pressed={active}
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
              type="button"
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
              type="button"
              onClick={() =>
                updateMaster360Circle({
                  timeRepeat: Math.min(MAX_MASTER_360_REPEAT, (master360Circle.timeRepeat ?? 1) + 1),
                })
              }
              disabled={(master360Circle.timeRepeat ?? 1) >= MAX_MASTER_360_REPEAT}
              title={`Add +1 horizontal sheet East along X-axis (up to ${MAX_MASTER_360_REPEAT}x)`}
              style={{
                ...buttonStyle,
                padding: "2px 7px",
                fontSize: "9.5px",
                fontWeight: "bold",
                backgroundColor: "#E0E7FF",
                color: "#312E81",
                borderColor: "#312E81",
                opacity: (master360Circle.timeRepeat ?? 1) >= MAX_MASTER_360_REPEAT ? 0.45 : 1,
                cursor: (master360Circle.timeRepeat ?? 1) >= MAX_MASTER_360_REPEAT ? "not-allowed" : "pointer",
              }}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {master360Circle.enabled && (
        <button
          type="button"
          onClick={() =>
            updateMaster360Circle({ enabled: false, timeRepeat: 1, priceRepeat: 1 })
          }
          onContextMenu={onRenameContext("sheets.DELETE_MASTER360", "Delete Master 360 Circle", "Delete Master 360 Circle Button")}
          title="Delete / remove the active Master Chart 360 Circle overlay and reset cycles (Right-click to rename)"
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
          🗑 {getLabel("sheets.DELETE_MASTER360", "Delete Master 360 Circle")}
        </button>
      )}
    </div>
  );
});
