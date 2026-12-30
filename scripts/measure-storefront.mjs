// node scripts/measure-storefront.mjs [directory with a production build]
// Run sequentially. Only the disposable copy talks to the synthetic CRM.
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { gzipSync } from "node:zlib";

const require = createRequire(import.meta.url);
const source = resolve(process.argv[2] ?? ".");
const secret = randomUUID();
const category = { id: "ct", slug: "ct", name: "Test", modelCount: 1400, parentId: null };
let calls = [];
let failLogos = false;
let revision = 0;
let moved = false;

function item(index, key) {
  const price = key === "abc2" ? 300 + revision : 300;
  return {
    id: "item" + index, name: "ProbeItem" + index, sku: "TEST" + index, productGroupId: key,
    description: "Description data ".repeat(20), status: "active", availability: "in_stock",
    price, prices: [{ price, currency: "UAH" }], currency: "UAH", compareAtPrice: null,
    images: [{ url: "https://media.on-gadget.com/a" + index + ".jpg" }], brand: null,
    category, size: String(index), color: "red", stock: 10, availableQuantity: 10,
    attributes: [], tags: [], updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

const crm = createServer((request, response) => {
  const url = new URL(request.url, "http://127.0.0.1");
  const endpoint = url.pathname.split("/api/v1/")[1];
  const params = url.searchParams;
  const page = Number(params.get("page"));
  const perPage = Number(params.get("perPage"));
  const group = params.get("productGroupId");
  calls.push(endpoint);
  let result = { data: [] };
  if (endpoint === "categories") result.data = [category];
  if (endpoint === "models") {
    const keys = params.get("keys")?.split(",");
    const data = Array.from({ length: perPage }, (_, i) => {
      const key = keys?.[i] ?? "abc" + ((page - 1) * perPage + i);
      const product = item(Number(key.slice(3)), key);
      return { ...product, key, colors: ["red"], sizes: ["L"], image: product.images[0],
        variants: params.has("variants") ? [product] : undefined };
    }).filter(({ key }) => !keys || (/^abc\d+$/.test(key) && !(moved && key === "abc0")));
    const brands = process.env.ITALINO_PLAYWRIGHT ? [{ id: "b1", name: "ProbeBrand", count: 20 }] : [];
    result = { data, pagination: { page, perPage, total: keys ? data.length : 1400 }, facets: { brands } };
  }
  if (endpoint === "products") {
    const count = group === "abc1" ? 84 : !/^abc\d+$/.test(group) || (moved && group === "abc0") ? 0 : 1;
    result = { data: Array.from({ length: count }, (_, i) => item(i, group)),
      pagination: { page, perPage, total: count } };
    if (group === "abc3") result.data[0].images.push({ url: "https://media.on-gadget.com/second.jpg" });
  }
  if (endpoint?.startsWith("products/")) {
    const match = endpoint.match(/^products\/sku\/TEST(\d+)$/);
    if (match) result.data = item(Number(match[1]), moved && match[1] === "0" ? "abc2" : "abc" + match[1]);
    else response.statusCode = 404;
  }
  if (endpoint === "capabilities") {
    result.data = { cart: { currency: "UAH", freeShippingThreshold: 5000, minOrderAmount: 0 }, payments: [], shipping: [] };
  }
  if (endpoint === "exchange-rates") result.data = { baseCurrency: "UAH", rates: [{ currency: "EUR", rate: 48 }] };
  if (endpoint === "brands" && failLogos) response.statusCode = 503;
  setTimeout(() => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(result));
  }, 150);
});

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function measure(base, reference) {
  const rows = [];
  async function get(name, path, init, origin = base) {
    calls = [];
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    const response = await fetch(origin + path, { redirect: "error", signal: AbortSignal.timeout(12000),
      headers: { "user-agent": "Mozilla/5.0 Chrome/140.0" }, ...init });
    const headers = elapsed();
    let body = "";
    let marker = null;
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      body += chunk;
      if (marker === null && body.includes("ProbeItem0")) marker = elapsed();
    }
    if (!response.ok && response.status !== 404) throw new Error(path + " returned " + response.status);
    const row = { name, headers, marker, end: elapsed(), calls: calls.length,
      bytes: Buffer.byteLength(body), gzip: gzipSync(body).length };
    if (name) rows.push(row);
    return body;
  }
  async function invalidate(keys, productId, origin = base) {
    revision++;
    const data = productId ? { modelKey: keys[0], productId } : { modelKeys: keys };
    const body = JSON.stringify({ event: "product.updated", data });
    const signature = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
    const result = await get(null, "/api/revalidate", {
      method: "POST", headers: { "x-obriym-signature": signature }, body,
    }, origin);
    if (!JSON.parse(result).revalidated.includes("products")) throw new Error("Missing invalidation");
    await sleep(80);
  }
  await invalidate([]);
  await get(null, "/catalog");
  await get(null, "/product/abc0");
  await get(null, "/cart");
  for (let i = 0; i < 3; i++) {
    await invalidate(["abc2"]);
    for (const [label, path] of [["product", "/product/abc0"], ["catalog", "/catalog"]]) {
      for (const state of ["after event", "warm"]) {
        const html = await get(label + " " + state, path);
        if (!html.includes("ProbeItem0")) throw new Error("Missing " + label);
      }
    }
    await get("cart", "/cart");
  }
  const large = await get("84 variants", "/product/abc1");
  const schema = [...large.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(([, json]) => JSON.parse(json)).find((entry) => entry["@type"] === "ProductGroup");
  if (schema?.hasVariant?.length !== 84 || schema.hasVariant.some((variant, i) =>
    variant.sku !== "TEST" + i || variant.offers?.price !== 300)) throw new Error("Missing variant SEO data");
  const missing = await get("missing", "/product/missing");
  if (!missing.includes("noindex") || missing.includes("ProbeItem0")) throw new Error("Missing product indexed");
  await get("missing warm", "/product/missing");
  const search = await get("search", "/catalog?q=ProbeItem");
  if (!search.includes("ProbeItem0")) throw new Error("Missing search results");
  const changed = await get(null, "/product/abc2");
  if (!changed.includes('"price":' + (300 + revision))) throw new Error("Wrong model price");
  const sku = await get("sku", "/product/sku/TEST2");
  if (!sku.includes('"price":' + (300 + revision))) throw new Error("Wrong SKU price");
  await invalidate(["abc2"]);
  const updated = await get(null, "/product/abc2");
  if (!updated.includes('"price":' + (300 + revision))) throw new Error("Stale model price");
  const skuUpdated = await get("sku after event", "/product/sku/TEST2");
  if (!skuUpdated.includes('"price":' + (300 + revision))) throw new Error("Stale SKU price");
  const legacy = await get("legacy sku", "/product/TEST2");
  if (!legacy.includes('"price":' + (300 + revision))) throw new Error("Stale legacy price");
  const items = Array.from({ length: 12 }, (_, i) => ({
    sku: "TEST" + i, quantity: 1, href: "/product/abc" + i, weight: null,
  }));
  const cart = JSON.parse(await get("cart check", "/api/cart", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items }),
  }));
  if (cart.items.length !== items.length) throw new Error("Missing cart lines");
  if (process.env.ITALINO_COMPARE === "1") {
    for (let i = 0; i < 6; i++) {
      await get("84 variants warm", "/product/abc1");
      // The SKU price change above also expired the listing.
      await get(i === 0 ? "catalog after sku event" : "catalog warm", "/catalog");
      await get("search", "/catalog?q=ProbeItem" + i);
      const missingKey = await get("missing", "/product/missing" + i);
      if (!missingKey.includes("noindex")) throw new Error("Unexpected missing result");
      const code = "TEST" + (200 + i);
      await get("direct sku", "/product/sku/" + code);
      const alias = await get("legacy sku", "/product/" + code);
      if (!alias.includes("ProbeItem" + (200 + i))) throw new Error("Missing alias");
    }
    for (let i = 0; i < 6; i++) {
      await invalidate(["abc1"]);
      const listing = await get("catalog after event", "/catalog");
      if (!listing.includes("ProbeItem0")) throw new Error("Missing catalog");
      const categoryPage = await get("category", "/catalog/ct");
      if (!categoryPage.includes("ProbeItem0")) throw new Error("Missing category results");
      const cold = await get("84 variants", "/product/abc1");
      if (!cold.includes("TEST83")) throw new Error("Missing last variant");
      const other = await get("product after event", "/product/abc0");
      if (!other.includes("ProbeItem0")) throw new Error("Missing unaffected product");
    }
  }
  if (process.env.ITALINO_PLAYWRIGHT) {
    const { measureBrowser } = await import("./measure-browser.mjs");
    if (reference) {
      await invalidate([], undefined, reference);
      for (const path of ["/catalog", "/product/abc0", "/cart"]) await get(null, path, undefined, reference);
    }
    const browser = await measureBrowser(require(process.env.ITALINO_PLAYWRIGHT), base, invalidate, reference);
    console.log(JSON.stringify({ browser }));
    return;
  }
  failLogos = true;
  await invalidate(["abc2"]);
  const html = await get("logos 503", "/catalog");
  failLogos = false;
  await get(null, "/product/abc0");
  await get(null, "/product/sku/TEST0");
  moved = true;
  await invalidate(["abc2"], "item0");
  const former = await get(null, "/product/abc0");
  const relocated = await get(null, "/product/sku/TEST0");
  const moveHandled = former.includes("noindex") && !former.includes("ProbeItem0")
    && relocated.includes('"price":' + (300 + revision));
  console.log(JSON.stringify({ rows, catalogSurvived: html.includes("ProbeItem0"), moveHandled, items: cart.items }));
}

const targets = [];
const servers = [];
async function startNext(source, mockPort) {
  const target = mkdtempSync(join(tmpdir(), "italino-perf-"));
  targets.push(target);
  for (const file of ["package.json", "next.config.ts"]) cpSync(join(source, file), join(target, file));
  for (const file of readdirSync(join(source, ".next"))) {
    if (!["dev", "cache", "trace", "trace-build", "types", "diagnostics", "build"].includes(file)) {
      cpSync(join(source, ".next", file), join(target, ".next", file), { recursive: true });
    }
  }
  const probe = createServer();
  const port = await listen(probe);
  probe.close();
  await once(probe, "close");
  const base = "http://127.0.0.1:" + port;
  const next = require.resolve("next/dist/bin/next");
  const server = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: target, windowsHide: true, stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, NODE_ENV: "production", NODE_PATH: resolve("node_modules"), NEXT_TELEMETRY_DISABLED: "1",
      OBRIYM_API_TOKEN: "mock", OBRIYM_API_URL: "http://127.0.0.1:" + mockPort, REVALIDATE_SECRET: secret },
  });
  servers.push(server);
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error("Next failed to start");
    try { await fetch(base + "/robots.txt"); break; } catch { await sleep(150); }
  }
  return base;
}

try {
  const mockPort = await listen(crm);
  const base = await startNext(source, mockPort);
  const reference = process.env.ITALINO_PLAYWRIGHT && process.argv[3]
    ? await startNext(resolve(process.argv[3]), mockPort) : undefined;
  await measure(base, reference);
} finally {
  for (const server of servers) {
    if (server.exitCode !== null) continue;
    const closed = once(server, "close");
    server.kill();
    await closed;
  }
  crm.close();
  crm.closeAllConnections();
  for (const target of targets) {
    if (target.startsWith(join(tmpdir(), "italino-perf-"))) rmSync(target, { recursive: true, force: true, maxRetries: 3 });
  }
}
