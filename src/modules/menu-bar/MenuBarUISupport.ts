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
    const rightReserve = (opts.showRightAxis ? 96 : 16) + 368;
    return {
      position: "absolute",
      top: opts.showTopAxis ? 34 : 8,
      left: leftOffset,
      maxWidth: opts.isCollapsed ? "auto" : `calc(100vw - ${leftOffset + rightReserve}px)`,
      display: "flex",
      alignItems: "center",
      flexWrap: "nowrap",
      gap: "3px",
      backgroundColor: MENU_BAR_THEME.surfaceGlass,
      backdropFilter: "blur(8px)",
      WebkitBackdropFilter: "blur(8px)",
      border: `1px solid ${MENU_BAR_THEME.borderSubtle}`,
      borderRadius: "8px",
      padding: opts.isCollapsed ? "3px 7px" : "3px 6px",
      boxShadow: MENU_BAR_THEME.shadowBar,
      fontFamily: MENU_BAR_THEME.fontMono,
      zIndex: 120,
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
    const isCompactViewport = typeof window !== "undefined" ? window.innerWidth < 1260 : false;
    let bottomPx = showTopAxis ? 76 : 50;
    let heightPx = 36;

    if (toolbarEl) {
      const rect = toolbarEl.getBoundingClientRect();
      bottomPx = Math.ceil(rect.bottom + 8);
      heightPx = Math.ceil(rect.height);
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
    window.addEventListener("resize", update);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [toolbarRef, showTopAxis, showLeftAxis, isCollapsed]);

  return metrics;
}
