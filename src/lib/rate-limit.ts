import "server-only";

/**
 * Лічильник у пам'яті процесу: відсікає очевидний флуд з однієї адреси.
 * У serverless кожен інстанс має власний лічильник, тож це не заміна ліміту
 * на рівні платформи чи CDN — лише дешевий перший бар'єр перед CRM.
 */
const WINDOW_MS = 60_000;
const MAX_BUCKETS = 10_000;

const buckets = new Map<string, { count: number; resetAt: number }>();

/** Ключ клієнта за заголовками проксі; за відсутності — спільний кошик «unknown». */
type HeaderReader = Pick<Headers, "get">;

export function clientKeyFromHeaders(headers: HeaderReader): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

export function clientKey(request: Request): string {
  return clientKeyFromHeaders(request.headers);
}

export function allowRequest(key: string, limit: number): boolean {
  const now = Date.now();

  // Fixed windows expire in insertion order. Do not unblock every active bucket
  // just because a new address arrived, or scan the entire map on every hit.
  for (const [bucketKey, bucket] of buckets) {
    if (bucket.resetAt > now) break;
    buckets.delete(bucketKey);
  }

  const bucket = buckets.get(key);
  if (!bucket) {
    if (buckets.size >= MAX_BUCKETS) return false;
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

// One CRM integration source per UA storefront. These are local bulkheads,
// not a distributed quota. The upstream token's Retry-After takes precedence.
const MAX_ACTIVE = 8;
const MAX_QUEUED = 96;
const MAX_WAIT_MS = 4_000;
type Pool = { active: number; resumeAt: number; waiting: Set<() => void> };
const pools = new Map<string, Pool>();

export class CrmReadBusy extends Error {
  constructor() { super("CRM read capacity exceeded"); }
}

function endpointFor(path: string) {
  if (path.startsWith("orders/")) return "orders";
  if (path.startsWith("products/")) return "products:detail";
  if (path === "carriers/nova_poshta/cities") return "np:cities";
  if (path === "carriers/nova_poshta/warehouses") return "np:warehouses";
  return ["models", "products", "categories", "brands", "capabilities", "exchange-rates"].includes(path)
    ? path : "other";
}

async function acquire(pool: Pool) {
  if (pool.resumeAt > Date.now()) throw new CrmReadBusy();
  if (pool.active < MAX_ACTIVE) {
    pool.active++;
    return;
  }
  if (pool.waiting.size >= MAX_QUEUED) throw new CrmReadBusy();
  await new Promise<void>((resolve, reject) => {
    const wake = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      pool.waiting.delete(wake);
      reject(new CrmReadBusy());
    }, MAX_WAIT_MS);
    pool.waiting.add(wake);
  });
}

function release(pool: Pool) {
  const next = pool.waiting.values().next().value;
  if (!next) pool.active--;
  else {
    pool.waiting.delete(next);
    next(); // Hand off the same active slot without a race with a new arrival.
  }
}

/** Counts actual outgoing GETs, including reads on a cache miss. Never log query,
 * SKU, token, personal details or order URL. Order/payment reads bypass queues. */
export async function runCrmRead(path: string, fetchResponse: () => Promise<Response>): Promise<Response> {
  const endpoint = endpointFor(path);
  let pool: Pool | undefined;
  const enqueued = Date.now();
  if (endpoint !== "orders") {
    pool = pools.get(endpoint) ?? { active: 0, resumeAt: 0, waiting: new Set() };
    pools.set(endpoint, pool);
    await acquire(pool);
  }
  const started = Date.now();
  let response: Response | undefined;
  try {
    if (pool && pool.resumeAt > started) throw new CrmReadBusy();
    response = await fetchResponse();
    if (pool && response.status === 429) {
      const seconds = Number(response.headers.get("retry-after"));
      const delay = seconds > 0 && Number.isFinite(seconds) ? seconds : 1;
      pool.resumeAt = Math.max(pool.resumeAt, Date.now() + delay * 1000);
    }
    return response;
  } finally {
    if (pool) release(pool);
    if (process.env.CRM_METRICS === "1" || response?.status === 429) {
      console.info("[CRM GET]", {
        source: "italino-ua", endpoint, status: response?.status ?? 0,
        remaining: response?.headers.get("x-ratelimit-remaining"),
        waitMs: started - enqueued, durationMs: Date.now() - started,
      });
    }
  }
}
