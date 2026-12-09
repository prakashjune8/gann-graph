import React, { useState, useEffect } from "react";
import { GannCanvas } from "./components/GannCanvas";
import { DraftingToolbar } from "./components/DraftingToolbar";
import { CoordinateOverlay } from "./components/CoordinateOverlay";
import { BaseUnitCornerReadout } from "./components/BaseUnitCornerReadout";
import { WaterFlowViewport } from "./components/WaterFlowViewport";
import { VaultBackupModal } from "./components/VaultBackupModal";
import { MissingVaultModal } from "./components/MissingVaultModal";
import { CustomAnglePanel } from "./modules/custom-angles";
import { getVaultStatus, VaultStatus } from "./utils/vaultBridge";
import { DataDisplayCoordinator } from "./modules/data-display";
import { useGridState } from "./store/useGridState";

export const App: React.FC = () => {
  const showGannRay = useGridState((s) => s.showGannRay);
  const setShowGannRay = useGridState((s) => s.setShowGannRay);
  const [isVaultModalOpen, setIsVaultModalOpen] = useState(false);
  const [missingVaultStatus, setMissingVaultStatus] = useState<VaultStatus | null>(null);
  const [isZenMode, setIsZenMode] = useState(false);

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
    const checkStartupVaultHealth = async () => {
      try {
        const status = await getVaultStatus();
        if (!isMounted) return;
        if (status.status === "MISSING_VAULT" || status.status === "MISSING_DB") {
          setMissingVaultStatus(status);
        } else {
          // Master Vault is healthy: Wire real vault data into graph immediately
          await DataDisplayCoordinator.initializeStartupData();
        }
      } catch (err) {
        console.warn("[App] Initial vault status probe:", err);
        // Fallback startup attempt
        await DataDisplayCoordinator.initializeStartupData();
      }
    };

    const handlePyWebViewReady = () => {
      if (isMounted) {
        console.info("[App] pywebviewready fired! Re-synchronizing native master vault series.");
        checkStartupVaultHealth();
      }
    };

    const handleBeforeUnload = () => {
      // Save active script's workspace snapshot cleanly on app close so it resumes where left off
      try {
        const coord = DataDisplayCoordinator.getState();
        if (coord.activeSymbol) {
          useGridState
            .getState()
            .saveCurrentScriptWorkspace(coord.activeSymbol, coord.activeTimeframe);
        }
      } catch {
        // Ignore shutdown save errors
      }
      // 3/3: App Closing / Shutdown Hook
      if (typeof window !== "undefined" && window.pywebview?.api?.process_drop_inbox) {
        window.pywebview.api.process_drop_inbox().catch(() => {});
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("pywebviewready", handlePyWebViewReady);
      window.addEventListener("beforeunload", handleBeforeUnload);
      window.addEventListener("pagehide", handleBeforeUnload);
    }

    checkStartupVaultHealth();
    return () => {
      isMounted = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("pywebviewready", handlePyWebViewReady);
        window.removeEventListener("beforeunload", handleBeforeUnload);
        window.removeEventListener("pagehide", handleBeforeUnload);
      }
    };
  }, []);

  const handleVaultRestored = () => {
    // When a vault is restored, automatically coordinate display of the active vault series
    DataDisplayCoordinator.initializeStartupData();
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
          showGannRay={showGannRay}
          setShowGannRay={setShowGannRay}
          onOpenVaultBackup={() => setIsVaultModalOpen(true)}
          onToggleZenMode={() => setIsZenMode(true)}
        />
      )}

      {/* Minimal Floating Exit Zen Pill when Full-Canvas Focus Mode is Active */}
      {isZenMode && (
        <button
          onClick={() => setIsZenMode(false)}
          style={{
            position: "fixed",
            top: "36px",
            left: "92px",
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
      <GannCanvas
        showGannRay45={showGannRay}
      />

      {/* Water-Flow Viewport Stream Indicator (hidden in Zen Focus Mode) */}
      {!isZenMode && <WaterFlowViewport />}

      {/* Bottom Floating Live Coordinate HUD (hidden in Zen Focus Mode) */}
      {!isZenMode && <CoordinateOverlay />}

      {/* Top-Right Live 1/8-Inch Square Base-Unit (x, y) Corner Readout */}
      <BaseUnitCornerReadout />

      {/* Individual Custom Gann Angle Drawing Drawer (1*1 to 1*8) */}
      <CustomAnglePanel />

      {/* Vault Backup, Export & Recovery Modal */}
      <VaultBackupModal
        isOpen={isVaultModalOpen}
        onClose={() => setIsVaultModalOpen(false)}
        onVaultRestored={handleVaultRestored}
      />

      {/* Missing / Formatted Vault Startup Recovery Dialog */}
      {missingVaultStatus && (
        <MissingVaultModal
          status={missingVaultStatus}
          onResolved={() => {
            setMissingVaultStatus(null);
            handleVaultRestored();
          }}
          onDismiss={() => setMissingVaultStatus(null)}
        />
      )}
    </div>
  );
};

export default App;
