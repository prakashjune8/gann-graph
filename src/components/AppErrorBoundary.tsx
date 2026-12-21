import React from "react";
import { clearScriptWorkspace, flushWorkspacesNow } from "../utils/scriptWorkspacePersistence";
import { useGridState } from "../store/useGridState";

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Top-level React Error Boundary (Phase A Reliability Hardening).
 * Prevents any unexpected runtime exception inside GannCanvas, DraftingToolbar,
 * or any popover/modal from leaving the desktop window on a blank white screen.
 */
export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("[AppErrorBoundary] Uncaught UI error:", error, info.componentStack);
    try {
      const api = (window as unknown as { pywebview?: { api?: { log_frontend_error?: (p: Record<string, string>) => Promise<unknown> } } })?.pywebview?.api;
      if (api && typeof api.log_frontend_error === "function") {
        void api.log_frontend_error({
          message: String(error?.message || error),
          stack: String(error?.stack || "").slice(0, 4000),
          componentStack: String(info?.componentStack || "").slice(0, 4000),
        });
      }
    } catch {
      // Non-fatal in browser/dev mode
    }
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetAndReload = async (): Promise<void> => {
    try {
      const activeSym = useGridState.getState().activeSymbol || "NIFTY 50";
      clearScriptWorkspace(activeSym);
      useGridState.getState().resetWorkspaceToPureBarGraph();
      // Await immediate disk flush (bounded by 1200ms) so reload never resurrects the crashed workspace (Delta P0)
      await Promise.race([
        flushWorkspacesNow(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
      ]);
    } catch {
      // Proceed to reload even if store is unavailable
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div
        role="alert"
        style={{
          width: "100vw",
          height: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#F7F6F0",
          color: "#1E2A24",
          fontFamily: "'Courier New', Courier, monospace",
          padding: "24px",
        }}
      >
        <div
          style={{
            maxWidth: "520px",
            width: "100%",
            backgroundColor: "#FFFFFF",
            border: "2px solid #B91C1C",
            borderRadius: "8px",
            padding: "20px 24px",
            boxShadow: "0 12px 32px rgba(30, 42, 36, 0.16)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ fontSize: "14px", fontWeight: "bold", color: "#991B1B" }}>
            ⚠ W.D. Gann Drafting Desk — Display Recovery
          </div>
          <div style={{ fontSize: "12px", lineHeight: 1.5, color: "#37474F" }}>
            The drafting canvas encountered an unexpected display error. Your market vault and saved
            scripts are safe on disk.
          </div>
          <div
            style={{
              fontSize: "11px",
              padding: "8px 10px",
              backgroundColor: "#FEF2F2",
              border: "1px solid #FECACA",
              borderRadius: "4px",
              color: "#7F1D1D",
              wordBreak: "break-word",
            }}
          >
            {this.state.errorMessage}
          </div>
          <div style={{ display: "flex", gap: "10px", marginTop: "4px" }}>
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                flex: 1,
                padding: "8px 12px",
                backgroundColor: "#1B5E20",
                color: "#FFFFFF",
                border: "1px solid #0D3311",
                borderRadius: "4px",
                fontWeight: "bold",
                fontSize: "11.5px",
                cursor: "pointer",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              ↻ Reload Studio
            </button>
            <button
              type="button"
              onClick={this.handleResetAndReload}
              style={{
                flex: 1,
                padding: "8px 12px",
                backgroundColor: "#FFFFFF",
                color: "#991B1B",
                border: "1px solid #DC2626",
                borderRadius: "4px",
                fontWeight: "bold",
                fontSize: "11.5px",
                cursor: "pointer",
                fontFamily: "'Courier New', Courier, monospace",
              }}
            >
              Reset Script to Pure Bar
            </button>
          </div>
        </div>
      </div>
    );
  }
}
