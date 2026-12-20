/**
 * W.D. Gann Drafting Desk — Data Display Execution Module
 * Module: src/modules/data-display/DataDisplayModule.ts
 *
 * Implements the GannModule interface for the ModuleRegistry, exposing
 * interactive toolbar controls for loading vault data through full
 * workspace-isolated script switching (setSeries).
 */

import { GannModule } from "../../ModuleRegistry";
import { DataDisplayCoordinator } from "./DataDisplayCoordinator";

export const DataDisplayModule: GannModule = {
  id: "data-display-execution-module",
  name: "Gann Data Display Coordinator",
  version: "1.0.0",
  description: "Coordinates querying, timeframe aggregation, and K&E 8x8 grid projection for market data.",
  category: "analysis",
  tools: [
    {
      id: "tool-load-vault-nifty",
      label: "🏛️ Load Vault NIFTY",
      title: "Switch cleanly to NIFTY 50 from local DuckDB vault (saves outgoing workspace and isolates Undo/Redo)",
      variant: "primary",
      onClick: async () => {
        await DataDisplayCoordinator.setSeries("NIFTY 50");
      },
    },
  ],
  initialize: () => {
    // Optional initial sync or readiness check
  },
  destroy: () => {
    // Clean up
  },
};
