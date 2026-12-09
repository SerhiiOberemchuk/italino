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
