/**
 * W.D. Gann Harmonic Scale Presets (₹/sq)
 * Extracted as a standalone shared table for the Scaling (⚖) dropdown menu.
 */

export const MIN_PRICE_PER_UNIT = 0.01;
export const MAX_PRICE_PER_UNIT = 10000;

export interface GannHarmonicEntry {
  value: number;
  label: string;
  sublabel?: string;
}

export interface GannHarmonicCategory {
  id: "DIVISIONS_OF_100" | "FINE_FRACTIONS" | "MICRO_SCALES" | "ROUND_STEPS" | "SQUARE_NUMBERS";
  title: string;
  entries: GannHarmonicEntry[];
}

export const GANN_HARMONIC_CATEGORIES: GannHarmonicCategory[] = [
  {
    id: "DIVISIONS_OF_100",
    title: "1. Divisions of 100 (Eighths & Thirds)",
    entries: [
      { value: 12.5, label: "12.5", sublabel: "1/8" },
      { value: 25, label: "25", sublabel: "2/8" },
      { value: 33.3333, label: "33.33", sublabel: "1/3" },
      { value: 37.5, label: "37.5", sublabel: "3/8" },
      { value: 50, label: "50", sublabel: "4/8" },
      { value: 62.5, label: "62.5", sublabel: "5/8" },
      { value: 66.6667, label: "66.67", sublabel: "2/3" },
      { value: 75, label: "75", sublabel: "6/8" },
      { value: 87.5, label: "87.5", sublabel: "7/8" },
      { value: 100, label: "100", sublabel: "8/8" },
    ],
  },
  {
    id: "FINE_FRACTIONS",
    title: "2. Fine Fractions (1/16 & 1/32 of 100)",
    entries: [
      { value: 3.125, label: "3.125", sublabel: "1/32" },
      { value: 6.25, label: "6.25", sublabel: "1/16" },
      { value: 9.375, label: "9.375", sublabel: "3/32" },
      { value: 18.75, label: "18.75", sublabel: "3/16" },
    ],
  },
  {
    id: "MICRO_SCALES",
    title: "3. Fine Options / MCX Steps",
    entries: [
      { value: 0.25, label: "0.25", sublabel: "1/4" },
      { value: 0.5, label: "0.5", sublabel: "1/2" },
      { value: 1, label: "1", sublabel: "1pt" },
      { value: 2, label: "2", sublabel: "2pt" },
    ],
  },
  {
    id: "ROUND_STEPS",
    title: "4. Round Steps",
    entries: [
      { value: 10, label: "10", sublabel: "10pt" },
      { value: 20, label: "20", sublabel: "20pt" },
    ],
  },
  {
    id: "SQUARE_NUMBERS",
    title: "5. Square Numbers (n²)",
    entries: [
      { value: 4, label: "4", sublabel: "2²" },
      { value: 9, label: "9", sublabel: "3²" },
      { value: 16, label: "16", sublabel: "4²" },
      { value: 25, label: "25", sublabel: "5²" },
      { value: 36, label: "36", sublabel: "6²" },
      { value: 49, label: "49", sublabel: "7²" },
      { value: 64, label: "64", sublabel: "8²" },
      { value: 81, label: "81", sublabel: "9²" },
      { value: 100, label: "100", sublabel: "10²" },
      { value: 121, label: "121", sublabel: "11²" },
      { value: 144, label: "144", sublabel: "12²" },
    ],
  },
];
