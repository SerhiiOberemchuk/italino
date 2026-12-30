"use client";

import { useEffect, useState } from "react";

/** undefined — чекаємо на оцінку, null — курс недоступний або не потрібен. */
export function useDeliveryRate(needed: boolean) {
  const [rate, setRate] = useState<number | null>();
  useEffect(() => {
    if (!needed) return;
    const controller = new AbortController();
    fetch("/api/cart/delivery-rate", { signal: controller.signal })
      .then(async (response) => {
        const value = response.ok ? (await response.json()).eurRate : null;
        if (!controller.signal.aborted) setRate(Number.isFinite(value) && value > 0 ? value : null);
      })
      .catch(() => { if (!controller.signal.aborted) setRate(null); });
    return () => controller.abort();
  }, [needed]);
  return needed ? rate : null;
}
