import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GREATBUILDZ, PARTNER_REFERRAL_CONSENT_VERSION, type PartnerReferralHandoff } from "@/lib/partner-referrals";

const resendMocks = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resendMocks.send };
  },
}));

const store = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  updates: [] as Record<string, unknown>[],
  /** Make the next `get()` miss a doc that exists, as a concurrent request would. */
  staleReads: 0,
  failUpdate: false,
}));
vi.mock("@/lib/server/firebase-admin", () => ({
  getAdminDb: () => ({
    collection: (name: string) => ({
      doc: (id: string) => {
        const key = `${name}/${id}`;
        return {
          get: async () => {
            const stale = store.staleReads > 0;
            if (stale) store.staleReads -= 1;
            return { exists: !stale && store.docs.has(key), data: () => store.docs.get(key) };
          },
          create: async (data: Record<string, unknown>) => {
            if (store.docs.has(key)) throw Object.assign(new Error("6 ALREADY_EXISTS"), { code: 6 });
            store.docs.set(key, data);
          },
          update: async (data: Record<string, unknown>) => {
            if (store.failUpdate) throw new Error("firestore unavailable");
            store.updates.push(data);
            store.docs.set(key, { ...store.docs.get(key), ...data });
          },
        };
      },
    }),
  }),
}));
vi.mock("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "server-time", arrayUnion: (value: unknown) => ({ arrayUnion: value }) },
}));

import {
  createPartnerReferral,
  dispatchPartnerReferral,
  generateReferralId,
  partnerReferralDocId,
  renderPartnerReferralEmail,
} from "./partner-referrals";

const handoff: PartnerReferralHandoff = {
  homeowner: { name: "Jane <Owner>", email: "jane@example.com", phone: null, message: "Backyard is sloped" },
  smsConsent: false,
  property: {
    address: "123 Elm St, Pasadena, CA 91101", city: "Pasadena", county: "Los Angeles", state: "CA", zip: "91101", lotSqft: 6000,
    existingFootprintSqft: 1800, zoning: "R1", fireHazard: "high",
  },
  project: {
    aduSqft: 600, widthFt: 20, lengthFt: 30, roof: "gable", finish: "standard", bedroomClass: "1br",
    buildBandLow: 200000, buildBandHigh: 275000, zoningStatus: "Compliant",
  },
};
const request = { partnerId: "greatbuildz" as const, consentVersion: PARTNER_REFERRAL_CONSENT_VERSION, handoff };

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubEnv("GREATBUILDZ_REFERRAL_CC", "jon@partner.example");
  store.docs.clear();
  store.updates = [];
  store.staleReads = 0;
  store.failUpdate = false;
  resendMocks.send.mockReset();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  consoleError.mockRestore();
});

describe("partner referral ids", () => {
  it("issues LFR- referral numbers and a stable per-owner-and-property doc id", () => {
    expect(generateReferralId()).toMatch(/^LFR-[0-9A-F]{8}$/);
    expect(partnerReferralDocId("u1", "greatbuildz", " 123 Elm  St ")).toBe(partnerReferralDocId("u1", "greatbuildz", "123 elm st"));
    expect(partnerReferralDocId("u1", "greatbuildz", "123 Elm St")).not.toBe(partnerReferralDocId("u2", "greatbuildz", "123 Elm St"));
  });
});

describe("renderPartnerReferralEmail", () => {
  it("introduces the homeowner to the partner's team in the subject GreatBuildz asked for", () => {
    const message = renderPartnerReferralEmail(GREATBUILDZ, "LFR-ABCDEF12", handoff);
    expect(message.subject).toBe("Introducing you to GreatBuildz Contractor Matching Service (LFR-ABCDEF12)");
    expect(message.text.startsWith("Hi Jon and the GreatBuildz team,\n\nI'd like to introduce Jane <Owner>")).toBe(true);
    expect(message.text).toContain("Jane, GreatBuildz is copied here. A GreatBuildz project advisor will reach out to set up your free consultation.");
    expect(message.text).toContain("Please reply all on first contact and quote LFR-ABCDEF12");
  });

  it("lists the project facts, banded cost and no exact figures, and escapes homeowner text in HTML", () => {
    const message = renderPartnerReferralEmail(GREATBUILDZ, "LFR-ABCDEF12", handoff);
    expect(message.text).toContain("Estimated build cost: $200,000 to $275,000");
    expect(message.text).toContain("Existing building footprint: 1,800 sq ft");
    expect(message.text).toContain("Reported zoning: R1");
    expect(message.text).toContain("Bedrooms (modeled): 1 bedroom");
    expect(message.text).toContain("Phone: Not given");
    expect(message.text).toMatch(/not quotes, surveys or permit approvals/);
    expect(message.html).toContain("Jane &lt;Owner&gt;");
    expect(message.html).not.toContain("Jane <Owner>");
  });

  it("tells the partner whether the homeowner opted in to texts", () => {
    expect(renderPartnerReferralEmail(GREATBUILDZ, "LFR-1", handoff).text).toContain(
      "Texts and automated calls: No. Email or a manually dialed call until GreatBuildz has its own consent",
    );
    const optedIn = { ...handoff, homeowner: { ...handoff.homeowner, phone: "626-555-0100" }, smsConsent: true };
    expect(renderPartnerReferralEmail(GREATBUILDZ, "LFR-1", optedIn).text).toContain(
      "Texts and automated calls: Yes, the homeowner opted in to calls and texts from GreatBuildz Inc.",
    );
  });

  it("flags a phone number nobody verified, and shows a verified one plainly", () => {
    const typed = { ...handoff, homeowner: { ...handoff.homeowner, phone: "626-555-0100" }, smsConsent: false };
    expect(renderPartnerReferralEmail(GREATBUILDZ, "LFR-1", typed).text).toContain(
      "Phone: 626-555-0100 (entered by the homeowner, not verified)",
    );
    // The route only lets a texts opt-in through with an SMS-verified number.
    const verified = { ...handoff, homeowner: { ...handoff.homeowner, phone: "+16265550100" }, smsConsent: true };
    const text = renderPartnerReferralEmail(GREATBUILDZ, "LFR-1", verified).text;
    expect(text).toContain("Phone: +16265550100");
    expect(text).not.toContain("not verified");
  });
});

describe("dispatchPartnerReferral", () => {
  it("queues for manual handoff without a Resend key or intake address", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("GREATBUILDZ_REFERRAL_EMAIL", "");
    expect(await dispatchPartnerReferral(GREATBUILDZ, "LFR-1", handoff)).toEqual({ delivery: "queued" });
    expect(resendMocks.send).not.toHaveBeenCalled();
  });

  it("emails the team inbox, copies the partner contact and the homeowner, and sets no reply-to", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("GREATBUILDZ_REFERRAL_EMAIL", "team@partner.example");
    vi.stubEnv("GREATBUILDZ_REFERRAL_CC", " lead@partner.example , ");
    resendMocks.send.mockResolvedValue({ data: { id: "email-1" }, error: null });
    expect(await dispatchPartnerReferral(GREATBUILDZ, "LFR-1", handoff)).toEqual({ delivery: "sent", resendId: "email-1" });
    const [payload, options] = resendMocks.send.mock.calls[0];
    expect(payload).toMatchObject({
      from: "LotFoundry <support@lotfoundry.net>",
      to: ["team@partner.example"],
      cc: ["lead@partner.example", "jane@example.com"],
    });
    // A reply-to would drop support@ from the partner's reply-all.
    expect(payload).not.toHaveProperty("replyTo");
    expect(options).toMatchObject({ idempotencyKey: "partner-referral/LFR-1" });
  });

  it("queues an introduction for manual handoff when the partner Cc is missing", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("GREATBUILDZ_REFERRAL_EMAIL", "team@partner.example");
    vi.stubEnv("GREATBUILDZ_REFERRAL_CC", " , ");
    resendMocks.send.mockResolvedValue({ data: { id: "email-2" }, error: null });

    const result = await createPartnerReferral("owner-1", request);

    expect(result.status).toBe("queued");
    expect(Array.from(store.docs.values())[0]).toMatchObject({
      referralId: result.referralId, status: "queued", delivery: { outcome: "queued" },
    });
    expect(resendMocks.send).not.toHaveBeenCalled();
  });

  it("keeps the referral queued when the provider fails", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("GREATBUILDZ_REFERRAL_EMAIL", "intake@partner.example");
    resendMocks.send.mockRejectedValue(new Error("timeout"));
    expect(await dispatchPartnerReferral(GREATBUILDZ, "LFR-1", handoff)).toMatchObject({ delivery: "queued", error: "timeout" });
  });
});

describe("createPartnerReferral", () => {
  it("records consent before handing off, then records the delivery", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("GREATBUILDZ_REFERRAL_EMAIL", "intake@partner.example");
    resendMocks.send.mockResolvedValue({ data: { id: "email-1" }, error: null });

    const result = await createPartnerReferral("owner-1", request);
    expect(result).toMatchObject({ status: "sent", duplicate: false });
    const [record] = Array.from(store.docs.values());
    expect(record).toMatchObject({
      referralId: result.referralId,
      partnerId: "greatbuildz",
      ownerUid: "owner-1",
      status: "sent",
      handoff,
      consent: { version: PARTNER_REFERRAL_CONSENT_VERSION },
      attribution: { county: "Los Angeles", state: "CA", aduSqft: 600 },
      delivery: { channel: "email", outcome: "sent", resendId: "email-1" },
    });
    expect((record.consent as { text: string }).text).toMatch(/GreatBuildz/);
    expect(record.consent).toMatchObject({ smsConsent: false, smsText: null, phone: null, phoneVerifiedAt: null });
  });

  it("keeps a four-year consent record naming the boxes, the number they covered and when it was verified", async () => {
    const optedIn = { ...handoff, homeowner: { ...handoff.homeowner, phone: "+16265550100" }, smsConsent: true };
    await createPartnerReferral("owner-1", { ...request, handoff: optedIn, phoneVerifiedAt: "2026-12-07T18:00:00.000Z" });
    const [record] = Array.from(store.docs.values());
    const consent = record.consent as Record<string, unknown>;
    expect(consent).toMatchObject({
      smsConsent: true,
      smsText: expect.stringContaining("GreatBuildz Inc. may also call and text me"),
      phone: "+16265550100",
      phoneVerifiedAt: "2026-12-07T18:00:00.000Z",
    });
    const years = (Date.parse(consent.retainUntil as string) - Date.now()) / (365.25 * 24 * 3600 * 1000);
    expect(years).toBeGreaterThan(3.99);
    expect(years).toBeLessThan(4.01);
  });

  it("returns the existing referral instead of sending the same property twice", async () => {
    const first = await createPartnerReferral("owner-1", request);
    const second = await createPartnerReferral("owner-1", request);
    expect(second).toEqual({ referralId: first.referralId, status: "queued", duplicate: true });
    expect(resendMocks.send).not.toHaveBeenCalled();
  });

  it("logs every queued referral so ops can send it by hand", async () => {
    const result = await createPartnerReferral("owner-1", request);
    expect(result.status).toBe("queued");
    expect(consoleError).toHaveBeenCalledWith(
      `[partner-referral] ${result.referralId} queued for manual handoff:`,
      expect.stringContaining("no email sent"),
    );
  });

  it("never retries a queued referral on resubmit, since a timed-out send may have arrived", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("GREATBUILDZ_REFERRAL_EMAIL", "intake@partner.example");
    resendMocks.send.mockRejectedValueOnce(new Error("timeout"));

    const first = await createPartnerReferral("owner-1", request);
    expect(first).toMatchObject({ status: "queued", duplicate: false });
    const second = await createPartnerReferral("owner-1", request);

    expect(second).toEqual({ referralId: first.referralId, status: "queued", duplicate: true });
    expect(resendMocks.send).toHaveBeenCalledTimes(1);
  });

  it("reports a concurrent double submit as a duplicate instead of failing", async () => {
    const first = await createPartnerReferral("owner-1", request);
    // The second request read before the first one's row existed.
    store.staleReads = 1;
    const second = await createPartnerReferral("owner-1", request);
    expect(second).toEqual({ referralId: first.referralId, status: "queued", duplicate: true });
  });

  it("still reports a sent introduction when the ledger update after it fails", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("GREATBUILDZ_REFERRAL_EMAIL", "intake@partner.example");
    resendMocks.send.mockResolvedValue({ data: { id: "email-1" }, error: null });
    store.failUpdate = true;

    const result = await createPartnerReferral("owner-1", request);
    expect(result).toMatchObject({ status: "sent", duplicate: false });
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining(`${result.referralId} ledger update failed after delivery (sent, Resend email-1)`),
      expect.any(Error),
    );
  });

  it("never resends a referral the partner already has", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("GREATBUILDZ_REFERRAL_EMAIL", "intake@partner.example");
    resendMocks.send.mockResolvedValue({ data: { id: "email-1" }, error: null });

    const first = await createPartnerReferral("owner-1", request);
    const second = await createPartnerReferral("owner-1", request);
    expect(second).toEqual({ referralId: first.referralId, status: "sent", duplicate: true });
    expect(resendMocks.send).toHaveBeenCalledTimes(1);
  });

  it("stores attribution.locationCheck when provided", async () => {
    const locationCheck = { status: "verified" as const, county: "Los Angeles", state: "CA" };
    await createPartnerReferral("owner-1", { ...request, locationCheck });
    const [record] = Array.from(store.docs.values());
    expect(record.attribution).toMatchObject({
      county: "Los Angeles",
      state: "CA",
      aduSqft: 600,
      locationCheck,
    });
  });
});
