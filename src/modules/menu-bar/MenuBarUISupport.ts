import React, { useEffect, useState } from "react";

/**
 * Dedicated UI Support Team for MenuBarController (2026 Canvas-Priority Architecture).
 *
 * Inspired by TradingView Supercharts + Figma UI3 floating chrome:
 * - Minimizes top-bar footprint to a single ultra-slim frosted-glass row (~36px tall)
 * - Supports 1-click collapse to a tiny corner pill so the Gann graph owns >94% of viewport
 * - Broadcasts live toolbar bounds via CSS custom properties (--gann-toolbar-bottom,
 *   --gann-toolbar-left, --gann-toolbar-height) so floating drawers & popovers never
 *   collide with the toolbar, left Y-axis ruler, bottom 32px X-axis ruler, or top-right
 *   BASE-UNIT (1/8" SQ) scale stack.
 */

export interface MenuBarThemeTokens {
  surfaceGlass: string;
  surfaceSolid: string;
  surfaceHover: string;
  borderSubtle: string;
  borderActive: string;
  textPrimary: string;
  textMuted: string;
  accentGreen: string;
  accentGreenBg: string;
  accentTeal: string;
  accentTealBg: string;
  accentViolet: string;
  accentVioletBg: string;
  accentAmber: string;
  accentAmberBg: string;
  accentDanger: string;
  accentDangerBg: string;
  shadowBar: string;
  shadowPopover: string;
  fontMono: string;
}

export const MENU_BAR_THEME: MenuBarThemeTokens = {
  surfaceGlass: "rgba(248, 247, 242, 0.88)",
  surfaceSolid: "#FAF9F5",
  surfaceHover: "#EEF3F0",
  borderSubtle: "rgba(74, 120, 102, 0.34)",
  borderActive: "#1B5E20",
  textPrimary: "#1E2A24",
  textMuted: "#546E7A",
  accentGreen: "#1B5E20",
  accentGreenBg: "#E8F5E9",
  accentTeal: "#0F766E",
  accentTealBg: "#CCFBF1",
  accentViolet: "#6D28D9",
  accentVioletBg: "#F3E8FF",
  accentAmber: "#B45309",
  accentAmberBg: "#FEF3C7",
  accentDanger: "#B91C1C",
  accentDangerBg: "#FEE2E2",
  shadowBar: "0 4px 16px rgba(24, 42, 34, 0.11), 0 1px 3px rgba(24, 42, 34, 0.06)",
  shadowPopover: "0 10px 28px rgba(24, 42, 34, 0.18), 0 2px 6px rgba(24, 42, 34, 0.08)",
  fontMono: "'Courier New', Courier, monospace",
};

export interface ToolbarLayoutMetrics {
  bottomPx: number;
  leftPx: number;
  heightPx: number;
  isCompactViewport: boolean;
}

export const MenuBarUISupport = {
  theme: MENU_BAR_THEME,

  /**
   * Slim floating frosted-glass capsule style for the single-row top bar.
   */
  getFloatingBarStyle(opts: {
    showTopAxis: boolean;
    showLeftAxis: boolean;
    showRightAxis: boolean;
    isCollapsed: boolean;
  }): React.CSSProperties {
    const leftOffset = opts.showLeftAxis ? 90 : 10;
    const rightEdgeMargin = opts.showRightAxis ? 96 : 12;
    const isNarrow = typeof window !== "undefined" && window.innerWidth < 1024;
    return {
      position: "absolute",
      top: opts.showTopAxis ? 34 : 8,
      left: leftOffset,
      maxWidth: opts.isCollapsed ? "auto" : `calc(100vw - ${leftOffset + rightEdgeMargin}px)`,
      minHeight: "34px",
      height: isNarrow && !opts.isCollapsed ? "auto" : "34px",
      boxSizing: "border-box",
      display: "flex",
      alignItems: "center",
      flexWrap: isNarrow && !opts.isCollapsed ? "wrap" : "nowrap",
      gap: "3px",
      backgroundColor: MENU_BAR_THEME.surfaceGlass,
      backdropFilter: "blur(8px)",
      WebkitBackdropFilter: "blur(8px)",
      border: `1px solid ${MENU_BAR_THEME.borderSubtle}`,
      borderRadius: "8px",
      padding: opts.isCollapsed ? "3px 7px" : "3px 6px",
      boxShadow: MENU_BAR_THEME.shadowBar,
      fontFamily: MENU_BAR_THEME.fontMono,
      zIndex: 260,
      transition: "top 0.18s ease, left 0.18s ease, box-shadow 0.18s ease",
    };
  },

  /**
   * Compact pill button style for Tier 1 Frontline shelf triggers and quick icon actions.
   */
  getFrontlinePillStyle(opts: {
    active?: boolean;
    armed?: boolean;
    accentColor?: string;
    activeBg?: string;
    iconOnly?: boolean;
  }): React.CSSProperties {
    const accent = opts.accentColor ?? MENU_BAR_THEME.accentGreen;
    const activeBg = opts.activeBg ?? MENU_BAR_THEME.accentGreenBg;
    return {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "4px",
      height: "26px",
      padding: opts.iconOnly ? "0 6px" : "0 7px",
      fontSize: "10.5px",
      lineHeight: 1,
      fontFamily: MENU_BAR_THEME.fontMono,
      fontWeight: opts.active || opts.armed ? "bold" : 600,
      color: opts.armed ? MENU_BAR_THEME.accentDanger : opts.active ? accent : MENU_BAR_THEME.textPrimary,
      backgroundColor: opts.armed
        ? MENU_BAR_THEME.accentDangerBg
        : opts.active
        ? activeBg
        : "rgba(255, 255, 255, 0.78)",
      border: `1px solid ${
        opts.armed
          ? "#DC2626"
          : opts.active
          ? accent
          : "rgba(74, 120, 102, 0.30)"
      }`,
      borderRadius: "5px",
      cursor: "pointer",
      whiteSpace: "nowrap",
      maxWidth: "152px",
      overflow: "hidden",
      textOverflow: "ellipsis",
      transition: "background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease",
      flexShrink: 0,
    };
  },

  /**
   * Vertical hairline separator between logical toolbar groups.
   */
  getHairlineDividerStyle(): React.CSSProperties {
    return {
      width: "1px",
      height: "18px",
      backgroundColor: "rgba(74, 120, 102, 0.25)",
      margin: "0 2px",
      flexShrink: 0,
    };
  },

  /**
   * Compact floating popover container for Tier 2 Draw-Down shelves (never clips viewport).
   */
  getPopoverStyle(opts?: {
    width?: number | string;
    alignRight?: boolean;
    borderColor?: string;
  }): React.CSSProperties {
    return {
      position: "absolute",
      top: "calc(100% + 6px)",
      ...(opts?.alignRight ? { right: 0 } : { left: 0 }),
      width: opts?.width ?? "286px",
      maxWidth: "calc(100vw - 24px)",
      maxHeight: "calc(100vh - var(--gann-toolbar-bottom, 96px) - 48px)",
      overflowY: "auto",
      backgroundColor: MENU_BAR_THEME.surfaceSolid,
      border: `1.5px solid ${opts?.borderColor ?? MENU_BAR_THEME.accentGreen}`,
      borderRadius: "8px",
      padding: "8px",
      boxShadow: MENU_BAR_THEME.shadowPopover,
      zIndex: 1000,
      display: "flex",
      flexDirection: "column",
      gap: "6px",
      fontFamily: MENU_BAR_THEME.fontMono,
    };
  },

  /**
   * Pixel-locked container for the [Undo][Redo] pair (46 + 3 + 46 = 95px × 26px)
   * pinned immediately after the fixed-width collapse toggle so dynamic badges,
   * script names, or narrow-viewport wrapping NEVER shift or split Undo/Redo.
   */
  getHistoryGroupStyle(): React.CSSProperties {
    return {
      display: "inline-flex",
      alignItems: "center",
      flexWrap: "nowrap",
      gap: "3px",
      width: "95px",
      minWidth: "95px",
      maxWidth: "95px",
      height: "26px",
      minHeight: "26px",
      maxHeight: "26px",
      flex: "0 0 95px",
      flexShrink: 0,
      flexGrow: 0,
      boxSizing: "border-box",
    };
  },

  /**
   * Pixel-locked Undo / Redo pill style so step count changes (0 vs. 1..40)
   * and disabled/active states NEVER alter button width or toolbar height.
   */
  getHistoryPillStyle(opts: {
    active: boolean;
    accentColor: string;
    activeBg: string;
  }): React.CSSProperties {
    return {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "space-between",
      width: "46px",
      minWidth: "46px",
      maxWidth: "46px",
      height: "26px",
      minHeight: "26px",
      maxHeight: "26px",
      flex: "0 0 46px",
      flexShrink: 0,
      flexGrow: 0,
      overflow: "hidden",
      boxSizing: "border-box",
      padding: "0 5px",
      margin: 0,
      fontSize: "10.5px",
      lineHeight: 1,
      fontFamily: MENU_BAR_THEME.fontMono,
      fontVariantNumeric: "tabular-nums",
      fontWeight: "bold",
      color: opts.active ? opts.accentColor : "#78909C",
      backgroundColor: opts.active ? opts.activeBg : "rgba(255, 255, 255, 0.65)",
      border: `1px solid ${opts.active ? opts.accentColor : "rgba(74, 120, 102, 0.28)"}`,
      borderRadius: "5px",
      cursor: opts.active ? "pointer" : "not-allowed",
      opacity: opts.active ? 1 : 0.48,
      whiteSpace: "nowrap",
      transition: "background-color 0.12s ease, border-color 0.12s ease, opacity 0.12s ease",
    };
  },

  /**
   * Fixed-width arrow glyph box inside Undo / Redo buttons so icons never jitter.
   */
  getHistoryIconStyle(): React.CSSProperties {
    return {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: "12px",
      minWidth: "12px",
      maxWidth: "12px",
      height: "14px",
      lineHeight: 1,
      flexShrink: 0,
    };
  },

  /**
   * Fixed-width tabular-nums count pill inside Undo / Redo buttons (0..40 never shifts width).
   */
  getHistoryCountBadgeStyle(active: boolean, activeBg: string): React.CSSProperties {
    return {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: "18px",
      minWidth: "18px",
      maxWidth: "18px",
      height: "15px",
      overflow: "hidden",
      borderRadius: "999px",
      fontSize: "9px",
      fontWeight: "bold",
      fontVariantNumeric: "tabular-nums",
      backgroundColor: active ? activeBg : "rgba(120, 144, 156, 0.20)",
      color: active ? "#FFFFFF" : "#607D8B",
      lineHeight: 1,
      flexShrink: 0,
    };
  },

  /**
   * Non-blocking floating toast rendered OUTSIDE #gann-drafting-toolbar so
   * Undo/Redo/Vault notifications NEVER expand, push, or resize the menu bar.
   */
  getFloatingToastStyle(): React.CSSProperties {
    return {
      position: "fixed",
      top: "var(--gann-toolbar-bottom, 76px)",
      left: "var(--gann-toolbar-left, 90px)",
      padding: "4px 9px",
      borderRadius: "6px",
      fontSize: "10px",
      fontFamily: MENU_BAR_THEME.fontMono,
      fontWeight: "bold",
      color: "#1B5E20",
      backgroundColor: "rgba(215, 236, 217, 0.94)",
      backdropFilter: "blur(6px)",
      WebkitBackdropFilter: "blur(6px)",
      border: "1px solid #2E7D32",
      boxShadow: "0 4px 14px rgba(24, 42, 34, 0.14)",
      display: "inline-flex",
      alignItems: "center",
      gap: "5px",
      whiteSpace: "nowrap",
      pointerEvents: "none",
      zIndex: 130,
    };
  },

  /**
   * Small inline count badge pill (e.g., locked seeds, active overlays, undo count).
   */
  getBadgeStyle(bg: string, color: string): React.CSSProperties {
    return {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minWidth: "15px",
      height: "15px",
      padding: "0 4px",
      borderRadius: "999px",
      fontSize: "9px",
      fontWeight: "bold",
      backgroundColor: bg,
      color,
      lineHeight: 1,
    };
  },

  /**
   * Measures the live toolbar element and broadcasts CSS variables for viewport-safe docking.
   */
  syncToolbarBounds(
    toolbarEl: HTMLElement | null,
    showTopAxis: boolean,
    showLeftAxis: boolean
  ): ToolbarLayoutMetrics {
    const leftPx = showLeftAxis ? 90 : 10;
    const targetTopPx = showTopAxis ? 34 : 8;
    const isCompactViewport = typeof window !== "undefined" ? window.innerWidth < 1260 : false;
    let heightPx = 36;
    let bottomPx = targetTopPx + heightPx + 8;

    if (toolbarEl) {
      const rect = toolbarEl.getBoundingClientRect();
      heightPx = Math.ceil(rect.height || 36);
      // Compute deterministically from target top + height so 180ms CSS transition never leaves stale --gann-toolbar-bottom (P2-5)
      bottomPx = targetTopPx + heightPx + 8;
    }

    if (typeof document !== "undefined") {
      const root = document.documentElement;
      root.style.setProperty("--gann-toolbar-left", `${leftPx}px`);
      root.style.setProperty("--gann-toolbar-bottom", `${bottomPx}px`);
      root.style.setProperty("--gann-toolbar-height", `${heightPx}px`);
    }

    return { bottomPx, leftPx, heightPx, isCompactViewport };
  },
};

/**
 * React hook owned by the Menu Bar UI Support Team.
 * Automatically tracks toolbar height/wrap changes and viewport width so labels can
 * gracefully condense on narrower screens without ever wrapping into multi-row bloat.
 */
export function useMenuBarLayout(
  toolbarRef: React.RefObject<HTMLElement | null>,
  showTopAxis: boolean,
  showLeftAxis: boolean,
  isCollapsed: boolean
): ToolbarLayoutMetrics {
  const [metrics, setMetrics] = useState<ToolbarLayoutMetrics>(() =>
    MenuBarUISupport.syncToolbarBounds(null, showTopAxis, showLeftAxis)
  );

  useEffect(() => {
    const update = () => {
      setMetrics(MenuBarUISupport.syncToolbarBounds(toolbarRef.current, showTopAxis, showLeftAxis));
    };

    update();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && toolbarRef.current) {
      ro = new ResizeObserver(update);
      ro.observe(toolbarRef.current);
    }
    const el = toolbarRef.current;
    el?.addEventListener("transitionend", update);
    window.addEventListener("resize", update);
    return () => {
      ro?.disconnect();
      el?.removeEventListener("transitionend", update);
      window.removeEventListener("resize", update);
      if (typeof document !== "undefined" && !document.getElementById("gann-drafting-toolbar")) {
        const root = document.documentElement;
        root.style.setProperty("--gann-toolbar-bottom", `${showTopAxis ? 34 : 8}px`);
        root.style.setProperty("--gann-toolbar-height", "0px");
      }
    };
  }, [toolbarRef, showTopAxis, showLeftAxis, isCollapsed]);

  return metrics;
}
