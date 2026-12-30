import { afterEach, describe, expect, it, vi } from "vitest";

const sendGAEvent = vi.hoisted(() => vi.fn());
vi.mock("@next/third-parties/google", () => ({ sendGAEvent }));

const params = { transaction_id: "italino-1", value: 300, currency: "UAH" };

async function loadAnalytics() {
  vi.resetModules();
  return import("@/lib/analytics");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sendGAEvent.mockClear();
});

describe("Google Ads", () => {
  it("strips private receipt keys from configuration and both conversion events", async () => {
    const original = window.location.href;
    window.history.replaceState(null, "", "/order/secret?token=private");
    try {
      const gtag = vi.fn();
      vi.stubGlobal("gtag",gtag);
      const { configureOrderConversions, trackAdsConversion, trackEvent } = await loadAnalytics();
      configureOrderConversions();
      trackEvent("purchase",params);
      trackAdsConversion(params);
      expect(gtag).toHaveBeenCalledWith("config",expect.any(String),expect.objectContaining({send_page_view:false}));
      for (const event of ["purchase","conversion"]) {
        expect(gtag).toHaveBeenCalledWith("event",event,expect.objectContaining({ page_location:window.location.origin + "/order",page_referrer:"" }));
      }
      expect(JSON.stringify(gtag.mock.calls)).not.toMatch(/secret|private/);
      expect(sendGAEvent).not.toHaveBeenCalled();
    } finally { window.history.replaceState(null, "", original); }
  });
  it("configures the tag and sends the conversion to the Ads destination", async () => {
    vi.stubGlobal("gtag", vi.fn());
    const { configureGoogleAds, trackAdsConversion } = await loadAnalytics();
    configureGoogleAds();
    trackAdsConversion(params);
    expect(sendGAEvent.mock.calls).toEqual([
      ["config", "AW-18527541640"],
      ["event", "conversion", { send_to: "AW-18527541640/x7c9CL_om7UdEIizz4JF", ...params }],
    ]);
  });

  it("does not send a conversion before gtag is ready", async () => {
    const withoutGtag = await loadAnalytics();
    withoutGtag.trackAdsConversion(params);
    expect(sendGAEvent).not.toHaveBeenCalled();
  });
});
