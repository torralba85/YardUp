import { afterEach, describe, expect, jest, test } from "@jest/globals";
import {
  setAnalyticsConsent,
  setAnalyticsSink,
  signupAnalytics,
  trackEvent,
  type AnalyticsSink,
} from "../lib/analytics";

describe("mobile analytics", () => {
  afterEach(() => {
    setAnalyticsConsent(false);
    setAnalyticsSink(null);
  });

  test("trackEvent drops events without consent or without a sink and forwards once both are set", () => {
    const sink = jest.fn<AnalyticsSink>();

    trackEvent("parcel_checked", { source: "search" });
    expect(sink).not.toHaveBeenCalled();

    setAnalyticsSink(sink);
    trackEvent("parcel_checked", { source: "search" });
    expect(sink).not.toHaveBeenCalled();

    setAnalyticsSink(null);
    setAnalyticsConsent(true);
    expect(() => trackEvent("parcel_checked", { source: "search" })).not.toThrow();
    expect(sink).not.toHaveBeenCalled();

    setAnalyticsSink(sink);
    trackEvent("parcel_checked", { source: "search" });
    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith("parcel_checked", { source: "search" });
  });

  test("signupAnalytics.signupSucceeded emits sign_up with Android params only after consent", () => {
    const sink = jest.fn<AnalyticsSink>();
    setAnalyticsSink(sink);

    signupAnalytics.signupSucceeded({ method: "google", role: "user" });
    expect(sink).not.toHaveBeenCalled();

    setAnalyticsConsent(true);
    signupAnalytics.signupSucceeded({ method: "google", role: "user" });

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink).toHaveBeenCalledWith("sign_up", {
      method: "google",
      app_surface: "android_app",
      auth_source: "direct_signup",
      role: "user",
    });
  });
});
