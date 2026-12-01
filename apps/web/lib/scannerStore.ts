// apps/web/lib/scannerStore.ts
//
// The scanned list in progress, saved on this device so the customer can
// leave and come back ("Continue your list?"). Adding to the cart never
// clears it. It belongs to the account that scanned it — another login on
// the same device doesn't see it — and is forgotten after two days.
//
// The rules of the screens (sizes, brands, totals) are in lib/scannerFlow.js.

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Match, ScanResult, ScannedItem } from "./scannerApi";
import { listFromScan } from "./scannerFlow";

export type ListItem = ScannedItem & {
  removed: boolean;
  keptAsReminder: boolean;
  sizeKey: string | null;
  sizeAuto: boolean;
  sizeSkipped: boolean;
  optionKey: string | null;
  brandAuto: boolean;
  selected: boolean;
  inCart: boolean;
  cartMessage: string | null;
  priceChanged?: { from: number; to: number } | null;
  manual?: boolean; // added by hand on the review screen
};

export type Step = "review" | "sizes" | "brands" | "summary";

export type SavedList = {
  ownerId: string;
  scanId: string;
  savedAt: number;
  source: ScanResult["source"];
  readWith: ScanResult["readWith"];
  linesRead: number;
  repeatsMerged: number;
  truncated: boolean;
  maxItems: number;
  scansLeftToday: number;
  step: Step;
  items: ListItem[];
};

const KEEP_FOR_MS = 2 * 24 * 60 * 60 * 1000;

type ScannerState = {
  list: SavedList | null;
  start: (result: ScanResult, ownerId: string) => void;
  setItems: (items: ListItem[]) => void;
  update: (id: string, change: (item: ListItem) => ListItem) => void;
  setStep: (step: Step) => void;
  reset: () => void;
};

export const useScannerStore = create<ScannerState>()(
  persist(
    (set) => ({
      list: null,

      start: (result, ownerId) =>
        set({
          list: {
            ownerId,
            scanId: result.scanId,
            savedAt: Date.now(),
            source: result.source,
            readWith: result.readWith,
            linesRead: result.linesRead,
            repeatsMerged: result.repeatsMerged,
            truncated: result.truncated,
            maxItems: result.maxItems,
            scansLeftToday: result.scansLeftToday,
            step: "review",
            items: listFromScan(result) as ListItem[],
          },
        }),

      setItems: (items) => set((s) => (s.list ? { list: { ...s.list, items, savedAt: Date.now() } } : s)),

      update: (id, change) =>
        set((s) =>
          s.list
            ? { list: { ...s.list, savedAt: Date.now(), items: s.list.items.map((i) => (i.id === id ? change(i) : i)) } }
            : s
        ),

      setStep: (step) => set((s) => (s.list ? { list: { ...s.list, step } } : s)),

      reset: () => set({ list: null }),
    }),
    { name: "ns_scan_list", version: 1 }
  )
);

/** The saved list, if it belongs to this customer and is still fresh. */
export function listFor(list: SavedList | null, userId: string | null): SavedList | null {
  if (!list || !userId || list.ownerId !== userId) return null;
  return Date.now() - list.savedAt > KEEP_FOR_MS ? null : list;
}

/** A new id for an item added by hand. */
export function manualItemId(items: ListItem[]): string {
  return `m${items.length + 1}-${Date.now().toString(36)}`;
}

export type { Match };
