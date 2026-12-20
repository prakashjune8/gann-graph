import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  MENU_LABEL_DEFINITIONS,
  MENU_LABEL_GROUP_TITLES,
  MenuLabelDefinition,
  MenuLabelGroup,
  MenuLabelRegistry,
  useMenuLabels,
  sanitizeMenuLabel,
  getMaxLabelLengthForKey,
} from "./MenuLabelRegistry";

export interface QuickRenameTarget {
  key: string;
  defaultLabel: string;
  currentLabel: string;
  contextTitle?: string;
}

interface QuickRenameDialogProps {
  target: QuickRenameTarget | null;
  onClose: () => void;
  onConfirmed: (message: string) => void;
}

/**
 * Compact Quick-Rename Dialog with mandatory 2-step confirmation:
 * Step 1: Edit name -> Step 2: Explicit Confirmation ("Confirm Rename: 'Old' -> 'New'?")
 */
export const QuickRenameDialog: React.FC<QuickRenameDialogProps> = ({
  target,
  onClose,
  onConfirmed,
}) => {
  const [draft, setDraft] = useState("");
  const [confirmMode, setConfirmMode] = useState<"NONE" | "RENAME" | "RESET">("NONE");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!target) return;
    setDraft(target.currentLabel);
    setConfirmMode("NONE");
    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => clearTimeout(timer);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (confirmMode !== "NONE") {
          setConfirmMode("NONE");
        } else {
          onClose();
        }
      } else if (e.key === "Enter" && confirmMode !== "NONE") {
        e.preventDefault();
        e.stopPropagation();
        if (confirmMode === "RENAME") {
          const clean = sanitizeMenuLabel(target.key, draft);
          if (clean.length > 0 && clean !== target.currentLabel) {
            const ok = MenuLabelRegistry.setLabel(target.key, clean, target.defaultLabel);
            if (ok) onConfirmed(`✏️ Renamed "${target.currentLabel}" → "${clean}"`);
          }
          onClose();
        } else if (confirmMode === "RESET") {
          const ok = MenuLabelRegistry.resetLabel(target.key);
          if (ok) onConfirmed(`↩ Restored default name "${target.defaultLabel}"`);
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [target, confirmMode, draft, onClose, onConfirmed]);

  if (!target) return null;

  const trimmed = sanitizeMenuLabel(target.key, draft);
  const maxLen = getMaxLabelLengthForKey(target.key);
  const isChanged = trimmed.length > 0 && trimmed !== target.currentLabel;
  const isCustom = target.currentLabel !== target.defaultLabel;

  const handleRequestRename = () => {
    if (!isChanged) return;
    setConfirmMode("RENAME");
  };

  const handleConfirmRename = () => {
    const ok = MenuLabelRegistry.setLabel(target.key, trimmed, target.defaultLabel);
    if (ok) {
      onConfirmed(`✏️ Renamed "${target.currentLabel}" → "${trimmed}"`);
    }
    onClose();
  };

  const handleConfirmReset = () => {
    const ok = MenuLabelRegistry.resetLabel(target.key);
    if (ok) {
      onConfirmed(`↩ Restored default name "${target.defaultLabel}"`);
    }
    onClose();
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Rename Menu Component"
      data-rename-dialog="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(20, 32, 26, 0.36)",
        zIndex: 10050,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "'Courier New', Courier, monospace",
      }}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          width: "360px",
          maxWidth: "92vw",
          backgroundColor: "#FAF9F5",
          border: "2px solid #047857",
          borderRadius: "8px",
          padding: "14px",
          boxShadow: "0 14px 36px rgba(15, 30, 22, 0.32)",
          color: "#1E2A24",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "1px solid rgba(4, 120, 87, 0.25)",
            paddingBottom: "6px",
          }}
        >
          <strong style={{ fontSize: "11.5px", color: "#047857" }}>
            {confirmMode === "NONE" ? "✏️ RENAME MENU COMPONENT" : "⚠️ CONFIRM RENAME"}
          </strong>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: "13px",
              fontWeight: "bold",
              color: "#64748B",
            }}
            title="Cancel (Esc)"
          >
            ✕
          </button>
        </div>

        {confirmMode === "NONE" ? (
          <>
            <div style={{ fontSize: "10px", color: "#475569", lineHeight: 1.4 }}>
              <div>
                Item: <strong style={{ color: "#1E2A24" }}>{target.contextTitle || target.defaultLabel}</strong>
              </div>
              <div style={{ fontSize: "9px", color: "#64748B" }}>
                Default: <code>{target.defaultLabel}</code>
              </div>
            </div>

            <input
              ref={inputRef}
              type="text"
              maxLength={maxLen}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isChanged) {
                  e.preventDefault();
                  handleRequestRename();
                }
              }}
              placeholder="Enter new label..."
              style={{
                width: "100%",
                boxSizing: "border-box",
                padding: "7px 9px",
                fontSize: "12px",
                fontWeight: "bold",
                fontFamily: "'Courier New', Courier, monospace",
                backgroundColor: "#FFFFFF",
                border: "1.5px solid #047857",
                borderRadius: "4px",
                color: "#0F172A",
                outline: "none",
              }}
            />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "6px", marginTop: "2px" }}>
              <div>
                {isCustom && (
                  <button
                    onClick={() => setConfirmMode("RESET")}
                    style={{
                      padding: "5px 8px",
                      fontSize: "9.5px",
                      fontFamily: "'Courier New', Courier, monospace",
                      backgroundColor: "#FFFBEB",
                      border: "1px solid #D97706",
                      color: "#92400E",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontWeight: "bold",
                    }}
                  >
                    ↩ Reset Default
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  onClick={onClose}
                  style={{
                    padding: "5px 10px",
                    fontSize: "10px",
                    fontFamily: "'Courier New', Courier, monospace",
                    backgroundColor: "#FFFFFF",
                    border: "1px solid rgba(74, 120, 102, 0.4)",
                    color: "#334155",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  disabled={!isChanged}
                  onClick={handleRequestRename}
                  style={{
                    padding: "5px 12px",
                    fontSize: "10px",
                    fontFamily: "'Courier New', Courier, monospace",
                    backgroundColor: isChanged ? "#047857" : "#CBD5E1",
                    border: `1px solid ${isChanged ? "#047857" : "#94A3B8"}`,
                    color: isChanged ? "#FFFFFF" : "#64748B",
                    borderRadius: "4px",
                    cursor: isChanged ? "pointer" : "not-allowed",
                    fontWeight: "bold",
                  }}
                >
                  Apply Change →
                </button>
              </div>
            </div>
          </>
        ) : confirmMode === "RENAME" ? (
          <>
            <div
              style={{
                backgroundColor: "#FFFBEB",
                border: "1px solid #F59E0B",
                borderRadius: "6px",
                padding: "10px",
                fontSize: "10.5px",
                lineHeight: 1.5,
                color: "#78350F",
              }}
            >
              <div>Are you sure you want to save this name change?</div>
              <div style={{ marginTop: "6px", display: "flex", flexDirection: "column", gap: "3px" }}>
                <div>
                  From: <strong style={{ color: "#991B1B", textDecoration: "line-through" }}>{target.currentLabel}</strong>
                </div>
                <div>
                  To: <strong style={{ color: "#047857" }}>{trimmed}</strong>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>
              <button
                onClick={() => setConfirmMode("NONE")}
                style={{
                  padding: "5px 10px",
                  fontSize: "10px",
                  fontFamily: "'Courier New', Courier, monospace",
                  backgroundColor: "#FFFFFF",
                  border: "1px solid rgba(74, 120, 102, 0.45)",
                  color: "#334155",
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                ← Edit
              </button>
              <button
                onClick={onClose}
                style={{
                  padding: "5px 10px",
                  fontSize: "10px",
                  fontFamily: "'Courier New', Courier, monospace",
                  backgroundColor: "#FEF2F2",
                  border: "1px solid #DC2626",
                  color: "#B91C1C",
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmRename}
                style={{
                  padding: "5px 12px",
                  fontSize: "10px",
                  fontFamily: "'Courier New', Courier, monospace",
                  backgroundColor: "#047857",
                  border: "1px solid #047857",
                  color: "#FFFFFF",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                ✓ Confirm &amp; Save
              </button>
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                backgroundColor: "#FEF2F2",
                border: "1px solid #DC2626",
                borderRadius: "6px",
                padding: "10px",
                fontSize: "10.5px",
                lineHeight: 1.5,
                color: "#7F1D1D",
              }}
            >
              Restore default name for this item?
              <div style={{ marginTop: "6px" }}>
                <strong>{target.currentLabel}</strong> → <strong style={{ color: "#047857" }}>{target.defaultLabel}</strong>
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>
              <button
                onClick={() => setConfirmMode("NONE")}
                style={{
                  padding: "5px 10px",
                  fontSize: "10px",
                  fontFamily: "'Courier New', Courier, monospace",
                  backgroundColor: "#FFFFFF",
                  border: "1px solid rgba(74, 120, 102, 0.45)",
                  color: "#334155",
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReset}
                style={{
                  padding: "5px 12px",
                  fontSize: "10px",
                  fontFamily: "'Courier New', Courier, monospace",
                  backgroundColor: "#D97706",
                  border: "1px solid #B45309",
                  color: "#FFFFFF",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                ✓ Confirm Reset
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};

interface RenameManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  extraItems?: MenuLabelDefinition[];
  onConfirmed: (message: string) => void;
}

const GROUP_ORDER: MenuLabelGroup[] = [
  "FRONTLINE",
  "TIMEFRAME",
  "TOOLS",
  "LINES",
  "SEEDS",
  "OVERLAYS",
  "SHEETS",
  "TIME_CYCLES",
  "TIME_BY_DEGREES",
  "SCALING",
];

/**
 * Full "Rename Menus & Components" Manager Modal (opened from Workspace '...' menu).
 * Every edit requires explicit user confirmation before being saved.
 */
export const RenameMenuManagerModal: React.FC<RenameManagerModalProps> = ({
  isOpen,
  onClose,
  extraItems = [],
  onConfirmed,
}) => {
  const { getLabel, hasCustomLabel, customCount } = useMenuLabels();
  const [activeGroup, setActiveGroup] = useState<MenuLabelGroup>("FRONTLINE");
  const [quickTarget, setQuickTarget] = useState<QuickRenameTarget | null>(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setConfirmResetAll(false);
      setQuickTarget(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || quickTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (confirmResetAll) {
          setConfirmResetAll(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isOpen, quickTarget, confirmResetAll, onClose]);

  if (!isOpen) return null;

  const allItems = [...MENU_LABEL_DEFINITIONS, ...extraItems];
  const groupItems = allItems.filter((item) => item.group === activeGroup);

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Rename Frontline Menus and Components"
        data-rename-dialog="true"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        style={{
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(20, 32, 26, 0.42)",
          zIndex: 10040,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "'Courier New', Courier, monospace",
        }}
      >
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            width: "560px",
            maxWidth: "94vw",
            maxHeight: "84vh",
            backgroundColor: "#FAF9F5",
            border: "2px solid #047857",
            borderRadius: "8px",
            padding: "14px",
            boxShadow: "0 16px 40px rgba(15, 30, 22, 0.34)",
            color: "#1E2A24",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              borderBottom: "1px solid rgba(4, 120, 87, 0.25)",
              paddingBottom: "7px",
            }}
          >
            <div>
              <strong style={{ fontSize: "12px", color: "#047857" }}>
                ✏️ RENAME FRONTLINE MENUS &amp; COMPONENTS
              </strong>
              <div style={{ fontSize: "9px", color: "#546E7A", marginTop: "2px" }}>
                Tip: You can also <strong>Right-Click</strong> any frontline menu or shelf item directly to rename it.
              </div>
            </div>
            <button
              onClick={onClose}
              style={{
                background: "none",
                border: "none",
                cursor: "pointer",
                fontSize: "14px",
                fontWeight: "bold",
                color: "#64748B",
              }}
              title="Close (Esc)"
            >
              ✕
            </button>
          </div>

          {/* Group Tabs */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
            {GROUP_ORDER.map((g) => {
              const isAct = activeGroup === g;
              const labelShort =
                g === "FRONTLINE"
                  ? "Frontline Bar"
                  : g === "TIMEFRAME"
                  ? "Timeframe"
                  : g === "TIME_CYCLES"
                  ? "Cycles"
                  : g === "TIME_BY_DEGREES"
                  ? "☉ TBD"
                  : g === "SHEETS"
                  ? "Sheet"
                  : g.charAt(0) + g.slice(1).toLowerCase();
              return (
                <button
                  key={g}
                  onClick={() => setActiveGroup(g)}
                  style={{
                    padding: "4px 8px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    borderRadius: "4px",
                    border: `1px solid ${isAct ? "#047857" : "rgba(74, 120, 102, 0.35)"}`,
                    backgroundColor: isAct ? "#047857" : "#FFFFFF",
                    color: isAct ? "#FFFFFF" : "#1E2A24",
                    fontWeight: isAct ? "bold" : "normal",
                    cursor: "pointer",
                  }}
                >
                  {labelShort}
                </button>
              );
            })}
          </div>

          {/* Active Group Title */}
          <div style={{ fontSize: "10px", fontWeight: "bold", color: "#0F766E" }}>
            {MENU_LABEL_GROUP_TITLES[activeGroup]}
          </div>

          {/* Item Rows */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "5px",
              paddingRight: "2px",
            }}
          >
            {groupItems.map((item) => {
              const current = getLabel(item.key, item.defaultLabel);
              const customized = hasCustomLabel(item.key);
              return (
                <div
                  key={item.key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    padding: "6px 9px",
                    backgroundColor: customized ? "#ECFDF5" : "#FFFFFF",
                    border: `1px solid ${customized ? "#047857" : "rgba(74, 120, 102, 0.28)"}`,
                    borderRadius: "5px",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: "10.5px",
                        fontWeight: "bold",
                        color: customized ? "#047857" : "#1E2A24",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {current}
                      {customized && (
                        <span
                          style={{
                            marginLeft: "6px",
                            fontSize: "8.5px",
                            fontWeight: "normal",
                            color: "#0F766E",
                          }}
                        >
                          (default: {item.defaultLabel})
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "8.5px", color: "#64748B" }}>{item.description}</div>
                  </div>
                  <button
                    onClick={() =>
                      setQuickTarget({
                        key: item.key,
                        defaultLabel: item.defaultLabel,
                        currentLabel: current,
                        contextTitle: item.description,
                      })
                    }
                    style={{
                      padding: "4px 9px",
                      fontSize: "9.5px",
                      fontFamily: "'Courier New', Courier, monospace",
                      backgroundColor: "#E8F5E9",
                      border: "1px solid #047857",
                      color: "#047857",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontWeight: "bold",
                      flexShrink: 0,
                    }}
                  >
                    ✏️ Rename
                  </button>
                </div>
              );
            })}
          </div>

          {/* Footer / Reset All Confirmation */}
          {confirmResetAll ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                padding: "8px 10px",
                backgroundColor: "#FEF2F2",
                border: "1px solid #DC2626",
                borderRadius: "5px",
                fontSize: "10px",
                color: "#7F1D1D",
              }}
            >
              <span>Reset all {customCount} custom menu names back to default?</span>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  onClick={() => setConfirmResetAll(false)}
                  style={{
                    padding: "4px 8px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    backgroundColor: "#FFFFFF",
                    border: "1px solid #94A3B8",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    MenuLabelRegistry.resetAll();
                    setConfirmResetAll(false);
                    onConfirmed("↩ Restored all menu labels to default");
                  }}
                  style={{
                    padding: "4px 9px",
                    fontSize: "9.5px",
                    fontFamily: "'Courier New', Courier, monospace",
                    backgroundColor: "#DC2626",
                    border: "1px solid #B91C1C",
                    color: "#FFFFFF",
                    fontWeight: "bold",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  ✓ Confirm Reset All
                </button>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderTop: "1px solid rgba(4, 120, 87, 0.22)",
                paddingTop: "8px",
              }}
            >
              <div>
                {customCount > 0 ? (
                  <button
                    onClick={() => setConfirmResetAll(true)}
                    style={{
                      padding: "4px 9px",
                      fontSize: "9.5px",
                      fontFamily: "'Courier New', Courier, monospace",
                      backgroundColor: "#FEF2F2",
                      border: "1px solid #DC2626",
                      color: "#B91C1C",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontWeight: "bold",
                    }}
                  >
                    ↩ Reset All ({customCount})
                  </button>
                ) : (
                  <span style={{ fontSize: "9px", color: "#64748B" }}>All menu names are currently default.</span>
                )}
              </div>
              <button
                onClick={onClose}
                style={{
                  padding: "5px 14px",
                  fontSize: "10px",
                  fontFamily: "'Courier New', Courier, monospace",
                  backgroundColor: "#047857",
                  border: "1px solid #047857",
                  color: "#FFFFFF",
                  borderRadius: "4px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation-Gated Quick Rename Dialog */}
      <QuickRenameDialog
        target={quickTarget}
        onClose={() => setQuickTarget(null)}
        onConfirmed={onConfirmed}
      />
    </>,
    document.body
  );
};
