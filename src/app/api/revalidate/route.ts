import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { tagsForCrmEvent } from "@/lib/crm/revalidate-tags";

/**
 * Вебхук CRM: скидає кеш, коли в CRM змінилися товари. Каталог кешується днями
 * (рішення власника 2026-12-08, скасовує рішення 2026-10-11 не підключати вебхук),
 * тож без вебхука зміни доходили б до сайту лише за добу.
 *
 * Два способи виклику POST /api/revalidate:
 * - вебхук Obriym CRM (події `product.*`, `catalog.changed`):
 *   `x-obriym-signature: sha256=<HMAC-SHA256(секрет, сире тіло)>`, де секрет — той,
 *   що вписано у вебхук у CRM; тіло `{ event, timestamp, data }`. Скидає каталог,
 *   товари й сторінки названих у події моделей (`modelKey`, `modelKeys`);
 * - вручну: заголовок `x-revalidate-secret` і тіло `{ "tags": ["products"] }`
 *   (без `tags` — усі теги каталогу).
 * Обидва звіряються з одним `REVALIDATE_SECRET`.
 */
const KNOWN_TAGS = ["catalog", "products", "categories", "capabilities", "shipping", "np-cities", "np-warehouses", "exchange-rates"] as const;

function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function crmSignatureMatches(signature: string, body: string, secret: string): boolean {
  if (!signature.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(body, "utf8").digest("hex");
  return secretMatches(signature.slice("sha256=".length), expected);
}

export async function POST(request: Request) {
  const expected = process.env.REVALIDATE_SECRET?.trim();
  if (!expected) return Response.json({ error: "Ревалідацію не налаштовано." }, { status: 503 });

  // Підпис CRM рахується від сирих байтів тіла, тож читаємо його текстом один раз.
  const body = await request.text();
  const signature = request.headers.get("x-obriym-signature")?.trim() ?? "";
  const provided = request.headers.get("x-revalidate-secret")?.trim() ?? "";
  const authorized = signature
    ? crmSignatureMatches(signature, body, expected)
    : secretMatches(provided, expected);
  if (!authorized) {
    return Response.json({ error: "Доступ заборонено." }, { status: 403 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = undefined;
  }

  // { expire: 0 } — як радить документація Next для вебхуків: змінені дані
  // зникають одразу, і наступний відвідувач бачить нову ціну. З "max" він ще
  // бачив би стару, поки сторінка оновлюється у фоні.
  if (signature) {
    const crmTags = tagsForCrmEvent(parsed);
    for (const tag of crmTags) revalidateTag(tag, { expire: 0 });
    if (process.env.CRM_METRICS === "1") {
      console.info("[CRM webhook]", { invalidated: crmTags.length, fullCatalog: crmTags.includes("product-all") });
    }
    return Response.json({ revalidated: crmTags });
  }

  const requested = (parsed as { tags?: unknown } | undefined)?.tags;
  const tags = Array.isArray(requested)
    ? KNOWN_TAGS.filter((tag) => requested.includes(tag))
    : [...KNOWN_TAGS];
  if (!tags.length) return Response.json({ error: "Невідомий тег." }, { status: 400 });

  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  if (tags.includes("products") || tags.includes("catalog")) revalidateTag("product-all", { expire: 0 });

  return Response.json({ revalidated: tags });
}
