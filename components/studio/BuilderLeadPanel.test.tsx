import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState, type ComponentProps } from "react";
import {
  defaultAduConfig,
  defaultFinancialAssumptions,
  parcelPresets,
} from "@/lib/feasibility";
import BuilderLeadPanel, { type BuilderLeadDraft } from "./BuilderLeadPanel";

const result = {
  aduSqft: 600,
  totalFootprint: 1980,
  allowedFootprint: 2000,
  remainingCapacity: 20,
  coveragePercent: 39.6,
  maxCoveragePercent: 40,
  zoningStatus: "Compliant" as const,
  costLow: 220000,
  costHigh: 270000,
  costPerSqftLow: 367,
  costPerSqftHigh: 450,
  monthlyRent: 2050,
  annualNoi: 16605,
  paybackYears: 15.7,
  warnings: [],
  rentBasis: "Curated demo estimate",
  market: {
    source: "preset" as const,
    area: "Curated demo estimate",
    confidence: "medium" as const,
    verified: false,
  },
  operatingExpenseRatio: 0.325,
};

const janeDraft: BuilderLeadDraft = { name: "Jane Owner", email: "jane@example.com", phone: "", message: "" };

type PanelProps = ComponentProps<typeof BuilderLeadPanel>;

/** The Studio owns the draft; this stands in for it. */
function StatefulPanel({ initialDraft = janeDraft, ...props }: Partial<PanelProps> & { initialDraft?: BuilderLeadDraft }) {
  const [draft, setDraft] = useState(initialDraft);
  return <BaselinePanel draft={draft} onDraftChange={setDraft} {...props} />;
}

function BaselinePanel(props: Partial<PanelProps>) {
  return (
    <BuilderLeadPanel
      open
      draft={janeDraft}
      onDraftChange={vi.fn()}
      parcelKey="oak-street"
      parcel={parcelPresets[0]}
      config={defaultAduConfig}
      assumptions={defaultFinancialAssumptions}
      result={result}
      signedIn
      matches={{ status: "ready", count: 2 }}
      onClose={vi.fn()}
      onSubmit={vi.fn()}
      onRequestSignIn={vi.fn()}
      {...props}
    />
  );
}

function renderPanel(props: Partial<PanelProps> & { initialDraft?: BuilderLeadDraft } = {}) {
  return render(<StatefulPanel {...props} />);
}

describe("BuilderLeadPanel", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("requires consent before submit", async () => {
    const submit = vi.fn();
    renderPanel({ onSubmit: submit });

    await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/Consent is required/i);
    expect(submit).not.toHaveBeenCalled();
  });

  it("shows the result beside Submit, after the fields", async () => {
    // The form is taller than most screens; a message at its top was out of view.
    renderPanel();

    const submitButton = screen.getByRole("button", { name: /Submit snapshot/i });
    await userEvent.click(submitButton);

    const alert = screen.getByRole("alert");
    const consent = screen.getByRole("checkbox", { name: /18 or older/i });
    expect(consent.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(alert.compareDocumentPosition(submitButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says how many builders the snapshot goes to", () => {
    renderPanel({ matches: { status: "ready", count: 2 } });
    expect(screen.getByText("Goes to 2 builders who serve this area.")).toBeInTheDocument();
  });

  it("submits validated contact and snapshot, then replaces the form so it cannot be sent twice", async () => {
    const submit = vi.fn().mockResolvedValue({ matchedCount: 1 });
    const close = vi.fn();
    renderPanel({ onSubmit: submit, onClose: close });

    await userEvent.click(screen.getByRole("checkbox", { name: /18 or older/i }));
    await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent(/Sent to 1 local builder/i);
    expect(status).toHaveFocus();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({
        contact: expect.objectContaining({ email: "jane@example.com" }),
        snapshot: expect.objectContaining({ parcelCity: "Seattle" }),
      }),
    );
    expect(screen.queryByRole("button", { name: /Submit snapshot/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Email" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("asks a guest to sign in instead of failing after they fill it in", async () => {
    const submit = vi.fn();
    const requestSignIn = vi.fn();
    renderPanel({ signedIn: false, matches: { status: "guest" }, onSubmit: submit, onRequestSignIn: requestSignIn });

    expect(screen.getByText("Sign in or create a free account to send it.")).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Sign in to send" });

    // Validation still comes first, so the form is ready to send after sign-in.
    await userEvent.click(send);
    expect(screen.getByRole("alert")).toHaveTextContent(/Consent is required/i);
    expect(requestSignIn).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("checkbox", { name: /18 or older/i }));
    await userEvent.click(send);
    expect(requestSignIn).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows that no builder serves the area instead of the form", async () => {
    const close = vi.fn();
    renderPanel({ matches: { status: "ready", count: 0 }, onClose: close });

    expect(screen.getByText("No builders are registered for this area yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit snapshot/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("keeps the form usable while the builder check is loading or failed", () => {
    const { rerender } = renderPanel({ matches: { status: "loading" } });
    expect(screen.getByText("Checking which builders serve this area…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit snapshot/i })).toBeEnabled();

    rerender(
      <BuilderLeadPanel
        open
        draft={janeDraft}
        onDraftChange={vi.fn()}
        parcelKey="oak-street"
        parcel={parcelPresets[0]}
        config={defaultAduConfig}
        assumptions={defaultFinancialAssumptions}
        result={result}
        signedIn
        matches={{ status: "error" }}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        onRequestSignIn={vi.fn()}
      />,
    );
    expect(screen.queryByText(/Checking which builders/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Submit snapshot/i })).toBeEnabled();
  });

  it("starts focus at the form's heading", () => {
    renderPanel();
    expect(screen.getByRole("heading", { name: "Connect with local builders" })).toHaveFocus();
  });

  it("titles the project summary for the homeowner and labels optional fields", () => {
    renderPanel();
    expect(screen.getByRole("region", { name: "Project details shared with builders" })).toBeInTheDocument();
    expect(screen.getByLabelText("Phone (optional)")).toBeInTheDocument();
    expect(screen.getByLabelText("Message (optional)")).toBeInTheDocument();
  });

  it("marks the field that needs fixing, explains it there and moves focus to it", async () => {
    renderPanel({ initialDraft: { ...janeDraft, name: "" } });
    await userEvent.click(screen.getByRole("checkbox", { name: /18 or older/i }));
    await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

    const name = screen.getByRole("textbox", { name: "Name" });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Name is required.");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAttribute("aria-describedby", alert.id);
    expect(name).toHaveFocus();
    expect(screen.getByRole("textbox", { name: "Email" })).not.toHaveAttribute("aria-invalid");
  });

  it("asks for an area code on a short phone number", async () => {
    const submit = vi.fn();
    renderPanel({ onSubmit: submit });
    await userEvent.type(screen.getByRole("textbox", { name: "Phone (optional)" }), "555-0123");
    await userEvent.click(screen.getByRole("checkbox", { name: /18 or older/i }));
    await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

    const phone = screen.getByRole("textbox", { name: "Phone (optional)" });
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a phone number with area code, or leave it blank.");
    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(phone).toHaveFocus();
    expect(submit).not.toHaveBeenCalled();
  });

  it("reports what the person types to the Studio, which keeps the draft", async () => {
    const onDraftChange = vi.fn();
    render(<BaselinePanel onDraftChange={onDraftChange} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Message (optional)" }), "H");
    expect(onDraftChange).toHaveBeenLastCalledWith({ ...janeDraft, message: "H" });
  });

  it("does not keep consent in the draft", async () => {
    const onDraftChange = vi.fn();
    render(<BaselinePanel onDraftChange={onDraftChange} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /18 or older/i }));
    expect(onDraftChange).not.toHaveBeenCalled();
  });

  it("submits to the LotFoundry network when no partner covers the lot", async () => {
    const submit = vi.fn().mockResolvedValue({ matchedCount: 2 });
    vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
    renderPanel({ onSubmit: submit });

    expect(screen.queryByRole("radiogroup", { name: /Builder network/i })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: /18 or older/i }));
    await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ network: "lotfoundry" }));
  });

  describe("GreatBuildz option", () => {
    const laParcel = {
      ...parcelPresets[0],
      address: "123 Elm St, Pasadena, CA 91101",
      city: "Pasadena",
      state: "CA",
      county: "Los Angeles",
    };

    function renderLa(props: Partial<PanelProps> & { initialDraft?: BuilderLeadDraft } = {}) {
      return renderPanel({ parcelKey: "elm-street", parcel: laParcel, accountEmail: "jane@example.com", ...props });
    }

    it("is hidden while the launch flag is off", () => {
      renderLa();
      expect(screen.queryByRole("radio", { name: "GreatBuildz" })).not.toBeInTheDocument();
    });

    it("offers both networks, defaults to LotFoundry, and resets consent on switch", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      renderLa();

      expect(screen.getByRole("radio", { name: "LotFoundry builders" })).toHaveAttribute("aria-checked", "true");
      await userEvent.click(screen.getByRole("checkbox", { name: /18 or older/i }));
      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));

      const consent = screen.getByRole("checkbox", { name: /to GreatBuildz Inc\., with a copy to me/i });
      expect(consent).not.toBeChecked();
      expect(screen.getByText(/referral fee, which doesn't change what I pay/i)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "privacy policy" })).toHaveAttribute("href", "https://www.greatbuildz.com/privacy-policy/");
      expect(screen.getByRole("link", { name: "terms" })).toHaveAttribute("href", "https://www.greatbuildz.com/terms-of-service/");
      expect(screen.getByRole("region", { name: "Project details shared with GreatBuildz" })).toBeInTheDocument();
      // The LotFoundry builder count does not apply to a GreatBuildz send.
      expect(screen.queryByText(/Goes to 2 builders/)).not.toBeInTheDocument();
    });

    const sent = { partnerName: "GreatBuildz", referralId: "LFR-ABCDEF12", status: "sent", duplicate: false } as const;

    it("offers GreatBuildz alone where no LotFoundry builder serves the lot", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const submit = vi.fn().mockResolvedValue(sent);
      renderLa({ matches: { status: "ready", count: 0 }, onSubmit: submit });

      expect(screen.queryByText("No builders are registered for this area yet.")).not.toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "LotFoundry builders" })).not.toBeInTheDocument();
      expect(screen.getByText(/Share this address and feasibility snapshot with GreatBuildz, which serves this area/)).toBeInTheDocument();

      await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ network: "greatbuildz" }));
    });

    it("keeps the no-builders message for projects under the GreatBuildz minimum", () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      renderLa({ matches: { status: "ready", count: 0 }, result: { ...result, costLow: 50000, costHigh: 70000 } });
      expect(screen.getByText("No builders are registered for this area yet.")).toBeInTheDocument();
      expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    });

    it("submits a GreatBuildz referral and shows the referral number", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const submit = vi.fn().mockResolvedValue(sent);
      renderLa({ onSubmit: submit });

      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
      await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

      const status = await screen.findByRole("status");
      expect(status).toHaveTextContent("Sent to GreatBuildz. Your referral number is LFR-ABCDEF12.");
      expect(status).toHaveTextContent(/copied on the introduction email/);
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ network: "greatbuildz" }));
    });

    it("sends GreatBuildz the verified account email, shown read-only", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const submit = vi.fn().mockResolvedValue(sent);
      renderLa({ onSubmit: submit, accountEmail: "owner@example.com" });

      expect(screen.getByLabelText("Email")).toHaveValue("jane@example.com");
      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
      const email = screen.getByLabelText("Email");
      expect(email).toHaveValue("owner@example.com");
      expect(email).toHaveAttribute("readonly");
      expect(email).toHaveAccessibleDescription("Your account email. The introduction copies you here.");

      await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
      expect(submit).toHaveBeenCalledWith(
        expect.objectContaining({ network: "greatbuildz", contact: expect.objectContaining({ email: "owner@example.com" }) }),
      );
    });

    it("asks an account without a verified email to verify before a GreatBuildz send", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const submit = vi.fn();
      renderLa({ onSubmit: submit, accountEmail: null });

      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
      expect(screen.getByLabelText("Email")).not.toHaveAttribute("readonly");
      await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

      expect(await screen.findByText(/Verify your account email first/)).toBeInTheDocument();
      expect(submit).not.toHaveBeenCalled();
    });

    it("lets an unverified account send itself a verification email and check again", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const sendVerification = vi.fn().mockResolvedValue(undefined);
      const checkVerification = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      const { rerender } = renderLa({
        accountEmail: null,
        onSendVerification: sendVerification,
        onCheckVerification: checkVerification,
      });

      expect(screen.queryByText(/Verify your account email to send this/)).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
      expect(screen.getByText(/Verify your account email to send this to GreatBuildz/)).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Send verification email" }));
      expect(sendVerification).toHaveBeenCalledTimes(1);
      expect(await screen.findByText(/Check your inbox for the link/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Send it again" })).toBeInTheDocument();

      // Still unverified after the check: say so.
      await userEvent.click(screen.getByRole("button", { name: "I've verified it" }));
      expect(checkVerification).toHaveBeenCalledTimes(1);
      expect(await screen.findByText(/Not verified yet/)).toBeInTheDocument();

      // Verified: the notice goes, the email locks to the account address,
      // focus moves there and the change is announced.
      await userEvent.click(screen.getByRole("button", { name: "I've verified it" }));
      rerender(
        <StatefulPanel
          parcelKey="elm-street"
          parcel={laParcel}
          accountEmail="owner@example.com"
          onSendVerification={sendVerification}
          onCheckVerification={checkVerification}
        />,
      );
      expect(screen.queryByText(/Verify your account email to send this/)).not.toBeInTheDocument();
      expect(screen.getByLabelText("Email")).toHaveValue("owner@example.com");
      await waitFor(() => expect(screen.getByLabelText("Email")).toHaveFocus());
      expect(screen.getByText("Email verified.")).toBeInTheDocument();
    });

    it("says so when the verification email can't be sent", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      renderLa({ accountEmail: null, onSendVerification: vi.fn().mockRejectedValue(new Error("quota")) });

      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
      await userEvent.click(screen.getByRole("button", { name: "Send verification email" }));
      expect(await screen.findByText("Couldn't send the email. Try again in a minute.")).toBeInTheDocument();
    });

    describe("with phone verification on", () => {
      const fakeVerifier = (options: { alreadyVerified?: boolean; proof?: string | null } = {}) => ({
        sendCode: vi.fn().mockResolvedValue({ alreadyVerified: options.alreadyVerified ?? false }),
        confirmCode: vi.fn().mockResolvedValue("+16265550100"),
        proofFor: vi.fn().mockReturnValue(options.proof === undefined ? "proof-token" : options.proof),
        reset: vi.fn(),
      });

      async function tickTextBox() {
        await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
        await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
        await userEvent.click(screen.getByRole("checkbox", { name: /may also call and text me/i }));
      }

      it("holds a send with the text box ticked until the number is verified", async () => {
        vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
        vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
        const submit = vi.fn().mockResolvedValue(sent);
        const verifier = fakeVerifier();
        renderLa({ onSubmit: submit, phoneVerifier: verifier, initialDraft: { ...janeDraft, phone: "626-555-0100" } });

        await tickTextBox();
        await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
        expect(await screen.findByText(/Verify your phone number before agreeing to texts/)).toBeInTheDocument();
        expect(submit).not.toHaveBeenCalled();

        await userEvent.click(screen.getByRole("button", { name: "Text me a code" }));
        expect(verifier.sendCode).toHaveBeenCalledWith("+16265550100");
        await userEvent.type(await screen.findByLabelText("6-digit code"), "123456");
        await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
        expect(await screen.findByText("Number verified.", { selector: "span" })).toBeInTheDocument();

        await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ smsConsent: true, phoneProof: "proof-token" }));
        expect(verifier.proofFor).toHaveBeenCalledWith("+16265550100");
      });

      it("skips the text when this page already proved that number", async () => {
        vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
        vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
        const submit = vi.fn().mockResolvedValue(sent);
        const verifier = fakeVerifier({ alreadyVerified: true });
        renderLa({ onSubmit: submit, phoneVerifier: verifier, initialDraft: { ...janeDraft, phone: "(626) 555-0100" } });

        await tickTextBox();
        await userEvent.click(screen.getByRole("button", { name: "Text me a code" }));
        expect(await screen.findByText("Number verified.", { selector: "span" })).toBeInTheDocument();
        expect(verifier.confirmCode).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ smsConsent: true, phoneProof: "proof-token" }));
      });

      it("asks for a new code instead of sending when the proof has lapsed", async () => {
        vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
        vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
        const submit = vi.fn().mockResolvedValue(sent);
        renderLa({
          onSubmit: submit,
          phoneVerifier: fakeVerifier({ alreadyVerified: true, proof: null }),
          initialDraft: { ...janeDraft, phone: "626-555-0100" },
        });

        await tickTextBox();
        await userEvent.click(screen.getByRole("button", { name: "Text me a code" }));
        await screen.findByText("Number verified.", { selector: "span" });
        await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

        expect(await screen.findByText(/Your phone check has expired/)).toBeInTheDocument();
        expect(submit).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Text me a code" })).toBeInTheDocument();
      });

      it("never asks for a code when the text box is left unticked", async () => {
        vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
        vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
        const submit = vi.fn().mockResolvedValue(sent);
        renderLa({ onSubmit: submit, phoneVerifier: fakeVerifier(), initialDraft: { ...janeDraft, phone: "626-555-0100" } });

        await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
        await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
        expect(screen.queryByText("Verify your phone number")).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ smsConsent: false }));
      });

      it("offers the optional text box only for GreatBuildz, once a phone number is given", async () => {
        vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
        vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
        renderLa({ phoneVerifier: fakeVerifier() });
        const textBox = () => screen.queryByRole("checkbox", { name: /may also call and text me/i });

        await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
        expect(textBox()).not.toBeInTheDocument();
        await userEvent.type(screen.getByRole("textbox", { name: "Phone (optional)" }), "626-555-0100");
        expect(textBox()).not.toBeChecked();
        expect(textBox()).toHaveAccessibleName(/^Optional: GreatBuildz Inc\. may also call and text me/);

        await userEvent.click(screen.getByRole("radio", { name: "LotFoundry builders" }));
        expect(textBox()).not.toBeInTheDocument();
      });

      it.each([false, true])("sends smsConsent: %s, since the text box is never required", async (ticked) => {
        vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
        vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
        const submit = vi.fn().mockResolvedValue(sent);
        renderLa({
          onSubmit: submit,
          phoneVerifier: fakeVerifier({ alreadyVerified: true }),
          initialDraft: { ...janeDraft, phone: "626-555-0100" },
        });

        await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
        await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
        if (ticked) {
          await userEvent.click(screen.getByRole("checkbox", { name: /may also call and text me/i }));
          await userEvent.click(screen.getByRole("button", { name: "Text me a code" }));
          await screen.findByText("Number verified.", { selector: "span" });
        }
        await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ network: "greatbuildz", smsConsent: ticked }));
      });

      it("clears the text box when the homeowner switches networks", async () => {
        vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
        vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "true");
        renderLa({ phoneVerifier: fakeVerifier(), initialDraft: { ...janeDraft, phone: "626-555-0100" } });

        await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
        await userEvent.click(screen.getByRole("checkbox", { name: /may also call and text me/i }));
        await userEvent.click(screen.getByRole("radio", { name: "LotFoundry builders" }));
        await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
        expect(screen.getByRole("checkbox", { name: /may also call and text me/i })).not.toBeChecked();
      });
    });

    it("collects no texts opt-in while phone verification is off, even with a phone number", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      vi.stubEnv("NEXT_PUBLIC_PARTNER_PHONE_VERIFICATION", "");
      const submit = vi.fn().mockResolvedValue(sent);
      renderLa({ onSubmit: submit, initialDraft: { ...janeDraft, phone: "626-555-0100" } });

      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
      expect(screen.queryByRole("checkbox", { name: /may also call and text me/i })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ network: "greatbuildz", smsConsent: false }));
    });

    it("shows a queued referral as pending without claiming an email was sent", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const submit = vi.fn().mockResolvedValue({ ...sent, status: "queued" });
      renderLa({ onSubmit: submit });

      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
      await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

      const status = await screen.findByRole("status");
      expect(status).toHaveTextContent("Referral received. Your referral number is LFR-ABCDEF12.");
      expect(status).toHaveTextContent("Your introduction to GreatBuildz is pending.");
      expect(status).toHaveTextContent("You don't need to submit again.");
      expect(status).not.toHaveTextContent("Sent to GreatBuildz");
      expect(status).not.toHaveTextContent("You're copied on the introduction email.");
    });

    it("asks a guest to sign in before a GreatBuildz send", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const submit = vi.fn();
      const requestSignIn = vi.fn();
      renderLa({ signedIn: false, matches: { status: "guest" }, onSubmit: submit, onRequestSignIn: requestSignIn });

      await userEvent.click(screen.getByRole("radio", { name: "GreatBuildz" }));
      expect(screen.getByText("Sign in or create a free account to send it.")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
      await userEvent.click(screen.getByRole("button", { name: "Sign in to send" }));
      expect(requestSignIn).toHaveBeenCalledTimes(1);
      expect(submit).not.toHaveBeenCalled();
    });

    it("asks for consent again when sign-in shows no LotFoundry builder serves the lot", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const submit = vi.fn().mockResolvedValue(sent);
      const props = { parcelKey: "elm-street", parcel: laParcel, accountEmail: "jane@example.com", onSubmit: submit };
      const { rerender } = renderPanel({ ...props, signedIn: false, matches: { status: "guest" } });

      await userEvent.click(screen.getByRole("checkbox", { name: /with matched builders/i }));
      await userEvent.click(screen.getByRole("button", { name: "Sign in to send" }));
      // Signed in now; the builder check then finds no LotFoundry builders.
      rerender(<StatefulPanel {...props} matches={{ status: "loading" }} />);
      rerender(<StatefulPanel {...props} matches={{ status: "ready", count: 0 }} />);

      expect(screen.getByRole("status")).toHaveTextContent(
        "No LotFoundry builders serve this area yet, so this goes to GreatBuildz. Please review the consent below.",
      );
      const consent = screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i });
      expect(consent).not.toBeChecked();
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
      expect(submit).not.toHaveBeenCalled();

      await userEvent.click(consent);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ network: "greatbuildz" }));
    });

    it("asks for consent again when the builder check finds none after the box was ticked", async () => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const props = { parcelKey: "elm-street", parcel: laParcel };
      const { rerender } = renderPanel({ ...props, matches: { status: "loading" } });

      await userEvent.click(screen.getByRole("checkbox", { name: /with matched builders/i }));
      rerender(<StatefulPanel {...props} matches={{ status: "ready", count: 0 }} />);

      expect(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i })).not.toBeChecked();
      expect(screen.getByRole("status")).toHaveTextContent(/so this goes to GreatBuildz/);
    });

    it.each([
      [{ status: "queued", duplicate: false }, "Referral received. Your referral number is LFR-ABCDEF12.", "Your introduction to GreatBuildz is pending."],
      [{ status: "sent", duplicate: true }, "Already sent to GreatBuildz. Your referral number is LFR-ABCDEF12.", "We didn't send it again."],
      [{ status: "queued", duplicate: true }, "Already received. Your referral number is LFR-ABCDEF12.", "Your introduction to GreatBuildz is pending."],
    ] as const)("says what actually happened to the referral: %o", async (outcome, headline, next) => {
      vi.stubEnv("NEXT_PUBLIC_GREATBUILDZ_REFERRAL", "true");
      const submit = vi.fn().mockResolvedValue({ ...sent, ...outcome });
      renderLa({ matches: { status: "ready", count: 0 }, onSubmit: submit });

      await userEvent.click(screen.getByRole("checkbox", { name: /to GreatBuildz Inc\./i }));
      await userEvent.click(screen.getByRole("button", { name: /Submit snapshot/i }));

      const status = await screen.findByRole("status");
      expect(status).toHaveTextContent(headline);
      expect(status).toHaveTextContent(next);
      // Only a fresh, delivered referral may say the homeowner was copied.
      expect(status).not.toHaveTextContent(/copied on the introduction email/);
    });
  });
});
