import React, { useState, useEffect, Suspense, lazy } from "react";
import { GannCanvas } from "./components/GannCanvas";
import { DraftingToolbar } from "./components/DraftingToolbar";
import { CoordinateOverlay } from "./components/CoordinateOverlay";
import { BaseUnitCornerReadout } from "./components/BaseUnitCornerReadout";
import { WaterFlowViewport } from "./components/WaterFlowViewport";
import { getVaultStatus, VaultStatus } from "./utils/vaultBridge";
import {
  flushWorkspacesNow,
  getWorkspacesExportPayload,
  hasWorkspacesHydratedFromDisk,
  rehydrateWorkspacesFromDesktopDisk,
} from "./utils/scriptWorkspacePersistence";
import { DataDisplayCoordinator } from "./modules/data-display";
import { MenuBarController, MenuBarUISupport } from "./modules/menu-bar";
import { useGridState } from "./store/useGridState";

// Lazy-load non-startup modals & drawers so initial pure bar graph paint stays fast (Phase C)
const VaultBackupModal = lazy(() =>
  import("./components/VaultBackupModal").then((m) => ({ default: m.VaultBackupModal }))
);
const MissingVaultModal = lazy(() =>
  import("./components/MissingVaultModal").then((m) => ({ default: m.MissingVaultModal }))
);
const CustomAnglePanel = lazy(() =>
  import("./modules/custom-angles").then((m) => ({ default: m.CustomAnglePanel }))
);

export const App: React.FC = () => {
  const [isVaultModalOpen, setIsVaultModalOpen] = useState(false);
  const [missingVaultStatus, setMissingVaultStatus] = useState<VaultStatus | null>(null);
  const [isZenMode, setIsZenMode] = useState(false);
  const [isBarCollapsed, setIsBarCollapsed] = useState(false);
  const showTopAxis = useGridState((s) => s.showTopAxis);
  const showLeftAxis = useGridState((s) => s.showLeftAxis);
  const vaultSyncBadge = useGridState((s) => s.vaultSyncBadge);

  // Exit Zen / Full-Canvas Focus Mode cleanly on Escape (only if not already consumed by a popover/tool)
  useEffect(() => {
    if (!isZenMode) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setIsZenMode(false);
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isZenMode]);

  // Startup Check & Initial Vault Market Series Ingestion
  useEffect(() => {
    let isMounted = true;
    let startupInFlight = false;
    let startupCompletedNative = false;
    let pendingPyWebViewReady = false;

    const checkStartupVaultHealth = async (fromPyWebViewReady = false) => {
      // Queue pywebviewready if initial mount probe is still in-flight so it is never silently dropped (P1-2)
      if (fromPyWebViewReady && startupInFlight) {
        pendingPyWebViewReady = true;
        return;
      }
      if (startupInFlight || (fromPyWebViewReady && startupCompletedNative)) return;
      startupInFlight = true;
      try {
        const status = await getVaultStatus(true);
        if (!isMounted) return;
        if (typeof window !== "undefined" && typeof window.pywebview?.api?.query_vault_candles === "function") {
          startupCompletedNative = true;
        }
        if (
          status.status === "MISSING_VAULT" ||
          status.status === "MISSING_DB" ||
          status.status === "CORRUPTED_OR_LOCKED" ||
          status.status === "ERROR"
        ) {
          setMissingVaultStatus(status);
        } else {
          await DataDisplayCoordinator.initializeStartupData();
        }
      } catch (err) {
        console.warn("[App] Initial vault status probe:", err);
        await DataDisplayCoordinator.initializeStartupData();
      } finally {
        startupInFlight = false;
        if (pendingPyWebViewReady && !startupCompletedNative && isMounted) {
          pendingPyWebViewReady = false;
          checkStartupVaultHealth(true);
        }
      }
    };

    const handlePyWebViewReady = () => {
      if (isMounted) {
        console.info("[App] pywebviewready fired! Re-synchronizing native master vault series.");
        checkStartupVaultHealth(true);
      }
    };

    const handleBeforeUnload = () => {
      // Save active script's workspace snapshot ONLY when fully loaded & hydrated so 0-record/in-flight states never wipe disk (P0-1, P1-3)
      try {
        DataDisplayCoordinator.saveActiveWorkspaceIfLoaded();
        flushWorkspacesNow();
      } catch {
        // Ignore shutdown save errors
      }
    };

    if (typeof window !== "undefined") {
      // Synchronous shutdown capture hook invoked by desktop_app.py on_window_closing() (Beta P1-4)
      (window as any).__gannCaptureWorkspaceOnClose = () => {
        try {
          DataDisplayCoordinator.saveActiveWorkspaceIfLoaded();
          if (hasWorkspacesHydratedFromDisk()) {
            return getWorkspacesExportPayload();
          }
        } catch {
          // Non-fatal
        }
        return null;
      };
      window.addEventListener("pywebviewready", handlePyWebViewReady);
      window.addEventListener("beforeunload", handleBeforeUnload);
      window.addEventListener("pagehide", handleBeforeUnload);
    }

    checkStartupVaultHealth(false);
    return () => {
      isMounted = false;
      DataDisplayCoordinator.stopScheduledSync();
      if (typeof window !== "undefined") {
        delete (window as any).__gannCaptureWorkspaceOnClose;
        window.removeEventListener("pywebviewready", handlePyWebViewReady);
        window.removeEventListener("beforeunload", handleBeforeUnload);
        window.removeEventListener("pagehide", handleBeforeUnload);
      }
    };
  }, []);

  const handleVaultRestored = async () => {
    // Rehydrate workspace cache from newly restored disk JSONs before reloading chart series (Beta P1-3)
    try {
      await rehydrateWorkspacesFromDesktopDisk();
    } catch {
      // Non-fatal
    }
    await DataDisplayCoordinator.initializeStartupData();
  };

  return (
    <div
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        overflow: "hidden",
        backgroundColor: "#F7F6F0",
      }}
    >
      {/* Top Floating Drafting Toolbar (hidden in Zen Focus Mode for maximum chart space) */}
      {!isZenMode && (
        <DraftingToolbar
          onOpenVaultBackup={() => setIsVaultModalOpen(true)}
          onToggleZenMode={() => {
            MenuBarController.closeAll();
            useGridState.setState({
              activeLineTool: "NONE",
              selectedLineId: null,
              hoveredLineId: null,
              isAngleDrawMode: false,
              selectedAngleId: null,
              hoveredAngleId: null,
            });
            setIsZenMode(true);
          }}
          isBarCollapsed={isBarCollapsed}
          onSetBarCollapsed={setIsBarCollapsed}
        />
      )}

      {/* Minimal Floating Exit Zen Pill when Full-Canvas Focus Mode is Active */}
      {isZenMode && (
        <button
          type="button"
          onClick={() => setIsZenMode(false)}
          style={{
            position: "fixed",
            top: showTopAxis ? "36px" : "10px",
            left: showLeftAxis ? "92px" : "12px",
            zIndex: 90,
            padding: "4px 10px",
            fontSize: "10px",
            fontWeight: "bold",
            fontFamily: "'Courier New', Courier, monospace",
            backgroundColor: "rgba(247, 246, 240, 0.94)",
            border: "1px solid #2E7D32",
            borderRadius: "14px",
            color: "#1B5E20",
            cursor: "pointer",
            boxShadow: "0 2px 8px rgba(30, 42, 36, 0.16)",
          }}
          title="Exit Zen Focus Mode (Esc)"
        >
          ⛶ Exit Zen (Esc)
        </button>
      )}

      {/* Primary High-Performance 1:1 Canvas Engine */}
      <GannCanvas />

      {/* Water-Flow Viewport Stream Indicator (hidden in Zen Focus Mode) */}
      {!isZenMode && <WaterFlowViewport />}

      {/* Bottom Floating Live Coordinate HUD (hidden in Zen Focus Mode) */}
      {!isZenMode && <CoordinateOverlay />}

      {/* Top-Right Live 1/8-Inch Square Base-Unit (x, y) Corner Readout */}
      <BaseUnitCornerReadout />

      {/* External Non-Blocking Action Toast (Undo/Redo/Vault Sync) — visible even in Zen Mode (Phase B) */}
      {vaultSyncBadge.visible && (
        <div
          role="status"
          aria-live="polite"
          style={MenuBarUISupport.getFloatingToastStyle()}
          title={vaultSyncBadge.text}
        >
          <span>⚡</span>
          <span>{vaultSyncBadge.text}</span>
        </div>
      )}

      {/* Individual Custom Gann Angle Drawing Drawer (1*1 to 1*8) — hidden in Zen Focus Mode (P1-6) */}
      {!isZenMode && (
        <Suspense fallback={null}>
          <CustomAnglePanel />
        </Suspense>
      )}

      {/* Vault Backup, Export & Recovery Modal */}
      {isVaultModalOpen && (
        <Suspense fallback={null}>
          <VaultBackupModal
            isOpen={isVaultModalOpen}
            onClose={() => setIsVaultModalOpen(false)}
            onVaultRestored={handleVaultRestored}
          />
        </Suspense>
      )}

      {/* Missing / Formatted Vault Startup Recovery Dialog */}
      {missingVaultStatus && (
        <Suspense fallback={null}>
          <MissingVaultModal
            status={missingVaultStatus}
            onResolved={() => {
              setMissingVaultStatus(null);
              handleVaultRestored();
            }}
            onDismiss={() => setMissingVaultStatus(null)}
          />
        </Suspense>
      )}
    </div>
  );
};

export default App;
