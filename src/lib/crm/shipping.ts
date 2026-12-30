import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import {
  SUGGESTION_LIMIT,
  type NovaPoshtaCity,
  type NovaPoshtaWarehouse,
  type NovaPoshtaWarehousePage,
} from "@/lib/shipping/nova-poshta";
import { crmGet, CrmError } from "./client";

function directoryRows(data: unknown) {
  if (!Array.isArray(data)) throw new CrmError("INVALID_DIRECTORY");
  return data.map((item: unknown) => {
    if (!item || typeof item !== "object" || !("label" in item) || !("ref" in item)
      || typeof item.label !== "string" || !item.label.trim()
      || typeof item.ref !== "string" || !item.ref.trim()) {
      // A damaged reply must not be cached as a legitimate empty search.
      throw new CrmError("INVALID_DIRECTORY");
    }
    return { label: item.label, ref: item.ref, raw: item };
  });
}

export function directoryErrorResponse(error: unknown, fallback: string) {
  if (error instanceof CrmError && error.status === 429) {
    return Response.json({ error: "Забагато запитів. Спробуйте за хвилину." }, { status: 429 });
  }
  const unavailable = error instanceof CrmError && (error.status >= 500 || error.code === "CONNECTION_FAILED");
  return Response.json({ error: fallback }, { status: unavailable ? 503 : 502 });
}

/*
 * Довідники Нової Пошти живуть за адаптером CRM і мають ліміт 120 запитів на
 * хвилину — спільний на весь токен, тобто на всіх відвідувачів разом. Без кешу
 * десяток одночасних покупців вичерпав би його на автодоповненні.
 *
 * Міста й відділення змінюються рідко, тож тримаємо їх довго: майже всі
 * покупці шукають ті самі кілька десятків міст, і запит до CRM іде лише на
 * перший із них.
 */

export async function searchCities(query: string): Promise<NovaPoshtaCity[]> {
  "use cache: remote";
  cacheLife("days");
  cacheTag("shipping", "np-cities");

  const result = await crmGet<{ data?: unknown }>("carriers/nova_poshta/cities", { q: query });
  return directoryRows(result?.data).map(({ label, ref, raw }) => ({
    label, ref, settlementRef: "settlementRef" in raw && typeof raw.settlementRef === "string" ? raw.settlementRef : "",
  }));
}

/*
 * Точки міста ШУКАЄ CRM, а не віддає списком: у Києві їх понад 8 000 (здебільшого
 * поштомати), а без запиту CRM повертає лише першу сторінку. Колись сайт брав саме
 * її й фільтрував у браузері — тож більшість поштоматів знайти було неможливо, а
 * підказка називала 500 «усіма» відділеннями міста. `total` — скільки точок
 * відповідає запиту насправді.
 */
export async function searchWarehouses(
  cityRef: string,
  query: string,
): Promise<NovaPoshtaWarehousePage> {
  "use cache: remote";
  if (query) cacheLife("hours");
  else cacheLife("days");
  cacheTag("shipping", "np-warehouses");

  const result = await crmGet<{ data?: unknown; pagination?: { total?: unknown } }>(
    "carriers/nova_poshta/warehouses",
    { cityRef, perPage: SUGGESTION_LIMIT, q: query || undefined },
  );
  const items = directoryRows(result?.data).map(({ label, ref, raw }): NovaPoshtaWarehouse => ({
    label, ref, number: "number" in raw && typeof raw.number === "string" ? raw.number : "",
  }));
  const total = result.pagination?.total;
  if (total === undefined) return { items, total: items.length };
  if (typeof total !== "number" || !Number.isSafeInteger(total) || total < items.length) {
    throw new CrmError("INVALID_DIRECTORY");
  }
  return { items, total };
}
