/**
 * Unified TypeScript declarations for the PyWebView native desktop bridge (Phase D).
 * Covers all VaultJsApi methods exposed by desktop_app.py.
 */
export interface PyWebViewGenericResult {
  success: boolean;
  message?: string;
  [key: string]: unknown;
}

export interface PyWebViewVaultApi {
  // Diagnostics & Error Logging
  log_frontend_error?: (payload: {
    message: string;
    stack?: string;
    componentStack?: string;
  }) => Promise<{ success: boolean; logPath?: string; message?: string }>;

  // Vault Health, Backup & Recovery
  check_vault_status: (fast?: boolean) => Promise<any>;
  select_folder: (prompt?: string) => Promise<string | null>;
  select_file: (prompt?: string) => Promise<string | null>;
  export_full_vault: (targetDir?: string | null) => Promise<any>;
  export_mail_bundle: (targetDir?: string | null) => Promise<any>;
  restore_vault: (sourcePath?: string | null) => Promise<any>;
  restore_vault_from_folder: (folderPath?: string | null) => Promise<any>;
  initialize_fresh_vault: () => Promise<any>;

  // Market Data Queries & Sync
  query_vault_candles?: (
    symbol?: string,
    start_date?: string | null,
    end_date?: string | null,
    limit?: number | null,
    timeframe?: string | null
  ) => Promise<any>;
  list_vault_series?: () => Promise<any>;
  check_vault_update?: (
    symbol?: string,
    current_count?: number,
    current_latest_ts?: string | null,
    timeframe?: string | null
  ) => Promise<any>;
  process_drop_inbox?: () => Promise<any>;

  // Per-Script Workspace & Drafting Persistence
  load_script_workspaces?: () => Promise<{ success: boolean; data?: any; message?: string }>;
  save_script_workspaces?: (payload: any) => Promise<PyWebViewGenericResult>;
  load_tiered_seeds?: () => Promise<{ success: boolean; data?: any; message?: string }>;
  save_tiered_seeds?: (payload: any) => Promise<PyWebViewGenericResult>;
  load_line_drawings?: () => Promise<{ success: boolean; data?: any; message?: string }>;
  save_line_drawings?: (payload: any) => Promise<PyWebViewGenericResult>;
  load_custom_overlay_sheets?: () => Promise<{ success: boolean; data?: any; message?: string }>;
  save_custom_overlay_sheets?: (payload: any) => Promise<PyWebViewGenericResult>;
  load_menu_labels?: () => Promise<{ success: boolean; data?: Record<string, string>; message?: string }>;
  save_menu_labels?: (payload: Record<string, string>) => Promise<PyWebViewGenericResult>;
  load_custom_timeframes?: () => Promise<{ success: boolean; data?: any; message?: string }>;
  save_custom_timeframes?: (payload: any) => Promise<PyWebViewGenericResult>;

  // Time by Degrees & Ephemeris
  load_tbd_configs?: () => Promise<{ success: boolean; data?: any; message?: string }>;
  save_tbd_configs?: (payload: any) => Promise<PyWebViewGenericResult>;
  get_ephemeris_status?: () => Promise<any>;
  get_sun_longitude_for_date?: (dateStr: string) => Promise<any>;
  get_sun_ephemeris_range?: (startDate: string, endDate: string) => Promise<any>;
  extend_ephemeris_range?: (years?: number) => Promise<any>;
  import_ephemeris_csv?: (filePath?: string | null) => Promise<any>;
}

export {};
