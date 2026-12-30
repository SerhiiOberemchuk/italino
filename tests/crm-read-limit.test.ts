import { afterEach, describe, expect, it, vi } from "vitest";
import { allowRequest, CrmReadBusy, runCrmRead } from "@/lib/rate-limit";

afterEach(() => { vi.useRealTimers(); });

describe("UA CRM read limits", () => {
  it("does not grant a fresh allowance when all local address buckets are full", () => {
    vi.useFakeTimers();
    expect(allowRequest("first", 1)).toBe(true);
    for (let i = 1; i < 10_000; i++) allowRequest(String(i), 1);
    expect(allowRequest("first", 1)).toBe(false);
    expect(allowRequest("overflow", 1)).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(allowRequest("overflow", 1)).toBe(true);
  });

  it("bounds active reads per endpoint without delaying orders or unrelated reads", async () => {
    let active = 0;
    let peak = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const requests = Array.from({ length: 15 }, (_, index) =>
      runCrmRead(`products/sku/${index}`, async () => {
        peak = Math.max(peak, ++active);
        await gate;
        active--;
        return new Response();
      }));
    await runCrmRead("orders/example", async () => new Response());
    await runCrmRead("models", async () => new Response());
    expect(active).toBe(8);
    release();
    await Promise.all(requests);
    expect(peak).toBe(8);
    expect(active).toBe(0);
  });

  it("expires excess work in a bounded queue and releases capacity", async () => {
    vi.useFakeTimers();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const calls = Array.from({ length: 105 }, () =>
      runCrmRead("brands", async () => { await gate; return new Response(); }).catch((error) => error));
    expect(await calls[104]).toBeInstanceOf(CrmReadBusy);
    await vi.advanceTimersByTimeAsync(4001);
    expect(await calls[8]).toBeInstanceOf(CrmReadBusy);
    release();
    await Promise.all(calls);
    expect((await runCrmRead("brands", async () => new Response())).ok).toBe(true);
  });

  it("honours Retry-After only for the affected endpoint and redacts identifiers", async () => {
    vi.useFakeTimers();
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const read = vi.fn(async () => new Response(null, { status: 429, headers: { "Retry-After": "3" } }));
    await runCrmRead("products/sku/private-identifier", read);
    await expect(runCrmRead("products/sku/another", read)).rejects.toBeInstanceOf(CrmReadBusy);
    expect(read).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("private-identifier");
    expect((await runCrmRead("products", async () => new Response())).ok).toBe(true);
    vi.advanceTimersByTime(3001);
    expect((await runCrmRead("products/sku/another", async () => new Response())).ok).toBe(true);
  });
});
