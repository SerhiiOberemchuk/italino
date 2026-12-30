"use client";

import { useEffect } from "react";
import { captureAttribution } from "@/lib/attribution";
import { isOrderPath } from "@/lib/analytics";

/** Запам'ятовує рекламні мітки з адреси заходу; нічого не рендерить. */
export function AttributionCapture() {
  useEffect(() => {
    if (isOrderPath(window.location.pathname)) return;
    try {
      captureAttribution(window.location.search, window.localStorage);
    } catch {
      // localStorage може кидати (приватний режим) — атрибуція тоді просто не збережеться.
    }
  }, []);
  return null;
}
