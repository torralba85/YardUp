"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, X } from "lucide-react";
import { AdvisorIntakeSummary } from "./AdvisorIntakeSummary";
import { buildConnectionSnapshot, validateOwnerContact } from "@/lib/marketplace";
import {
  availablePartnerNetwork,
  isPartnerPhoneVerificationEnabled,
  partnerConsentText,
  partnerSmsConsentText,
  type BuilderNetworkChoice,
  type PartnerReferralStatus,
} from "@/lib/partner-referrals";
import { toE164US } from "@/lib/phone-e164";
import type { PhoneVerifier } from "@/lib/phone-verification-client";
import { PhoneVerificationField } from "./PhoneVerificationField";
import type { BuilderMatchState } from "@/lib/use-builder-matches";
import type {
  ADUConfig,
  FeasibilityResult,
  FinancialAssumptions,
} from "@/lib/feasibility";
import type { ConnectionSnapshot, OwnerContact } from "@/lib/marketplace-types";
import type { Parcel } from "@/lib/parcel-types";
import { Button } from "@/components/ui/Button";
import { Checkbox, FieldLabel, Input, Segmented, Textarea } from "@/components/ui/Field";

/** Payload emitted when a homeowner submits the connect-with-builders form. */
export interface BuilderLeadSubmitInput {
  /** The validated owner contact details. */
  contact: OwnerContact;
  /** The full feasibility snapshot to attach to the lead. */
  snapshot: ConnectionSnapshot;
  /**
   * Where the homeowner asked us to send it: the LotFoundry marketplace, or a
   * partner network offered for this lot (see `lib/partner-referrals.ts`).
   */
  network: BuilderNetworkChoice;
  /** The homeowner checked the optional partner text box (partner sends only). */
  smsConsent: boolean;
  /** Proof that an SMS code reached the number, sent with a texts opt-in. */
  phoneProof?: string;
}

/** What the submit handler reports back, per network. */
export type BuilderLeadSubmitResult =
  | { matchedCount: number }
  | PartnerReferralOutcome;

/** A partner send as the API recorded it. */
interface PartnerReferralOutcome {
  partnerName: string;
  referralId: string;
  /** `queued` means the introduction email hasn't gone yet; ops sends it by hand. */
  status: PartnerReferralStatus;
  /** This project was already referred, so nothing new was sent. */
  duplicate: boolean;
}

/** What the homeowner is told after a partner send, by what actually happened. */
function partnerOutcomeMessage({ partnerName, referralId, status, duplicate }: PartnerReferralOutcome) {
  const emailed = status !== "queued";
  if (duplicate) {
    return emailed
      ? {
          message: `Already sent to ${partnerName}. Your referral number is ${referralId}.`,
          next: "We didn't send it again. To change your details, reply to the introduction email.",
        }
      : {
          message: `Already received. Your referral number is ${referralId}.`,
          next: `Your introduction to ${partnerName} is pending. LotFoundry will follow up and copy you when it is sent. You don't need to submit again.`,
        };
  }
  return emailed
    ? {
        message: `Sent to ${partnerName}. Your referral number is ${referralId}.`,
        next: `You're copied on the introduction email. A ${partnerName} project advisor will contact you to set up a free consultation.`,
      }
    : {
        message: `Referral received. Your referral number is ${referralId}.`,
        next: `Your introduction to ${partnerName} is pending. LotFoundry will follow up and copy you when it is sent. You don't need to submit again.`,
      };
}

/**
 * What the homeowner has typed. The Studio holds it, so closing the form or
 * leaving the step loses nothing; consent is not kept and is asked again.
 */
export interface BuilderLeadDraft {
  name: string;
  email: string;
  phone: string;
  message: string;
}

type ContactField = "name" | "email" | "phone" | "consent";

const ERROR_ID = "builder-lead-error";

/**
 * Slide-over form that lets a homeowner share their feasibility study with
 * matched builders. Collects and validates contact details, assembles a
 * {@link ConnectionSnapshot} from the current parcel/config/result, and emits
 * a {@link BuilderLeadSubmitInput} on submit.
 *
 * Where a partner network covers the lot (flag-gated), the homeowner chooses
 * who receives it; where no LotFoundry builder serves the area, the partner is
 * the only network offered. With neither, it says so in place of the form. A
 * guest's Submit opens sign-in instead of failing after they fill everything
 * in, and a sent snapshot replaces the form so it cannot be sent twice.
 *
 * @param props - Open state, the contact draft and its setter, the
 *   parcel/config/result to snapshot, the sign-in and builder-match state, and
 *   the `onClose`/`onSubmit`/`onRequestSignIn` handlers.
 */
export default function BuilderLeadPanel({
  open,
  draft,
  onDraftChange,
  parcelKey,
  parcel,
  config,
  assumptions,
  result,
  signedIn,
  matches,
  onClose,
  onSubmit,
  onRequestSignIn,
  accountEmail = null,
  onSendVerification,
  onCheckVerification,
  phoneVerifier,
}: {
  open: boolean;
  draft: BuilderLeadDraft;
  onDraftChange: (draft: BuilderLeadDraft) => void;
  parcelKey: string;
  parcel: Parcel;
  config: ADUConfig;
  assumptions: FinancialAssumptions;
  result: FeasibilityResult;
  /** Sending needs an account; a guest's Submit calls `onRequestSignIn`. */
  signedIn: boolean;
  /** How many builders serve this parcel, from `useBuilderMatches`. */
  matches: BuilderMatchState;
  onClose: () => void;
  onSubmit: (input: BuilderLeadSubmitInput) => Promise<BuilderLeadSubmitResult>;
  onRequestSignIn: () => void;
  /**
   * The signed-in account's verified email, or null. A partner introduction
   * always copies this address (the server enforces it), so the form shows it.
   */
  accountEmail?: string | null;
  /** Emails the signed-in account a verification link. */
  onSendVerification?: () => Promise<void>;
  /**
   * Reloads the account after the person opened the link, so `accountEmail`
   * updates. Resolves true when the email is now verified.
   */
  onCheckVerification?: () => Promise<boolean>;
  /**
   * Verifies a phone by SMS code. With partner phone verification on, the text
   * box counts only for a number verified this way, and the send carries its proof.
   */
  phoneVerifier?: PhoneVerifier;
}) {
  // The network the box was ticked for. Consent counts only while that network
  // is still the one selected, so it never follows the details to someone else.
  const [consentFor, setConsentFor] = useState<BuilderNetworkChoice | null>(null);
  // The optional text box follows the same rule, and is never a condition of sending.
  const [smsConsentFor, setSmsConsentFor] = useState<BuilderNetworkChoice | null>(null);
  const [network, setNetwork] = useState<BuilderNetworkChoice>("lotfoundry");
  // `field` is null for a failed send, which is reported beside Submit.
  const [error, setError] = useState<{ field: ContactField | null; message: string } | null>(null);
  const [success, setSuccess] = useState<{ message: string; next: string } | null>(null);
  // Progress of the "verify your email" step a partner send needs.
  const [verifyState, setVerifyState] = useState<
    "idle" | "sending" | "sent" | "checking" | "not-yet" | "send-failed" | "check-failed" | "verified"
  >("idle");
  // A number verified in this form, ahead of the account prop catching up.
  const [verifiedHere, setVerifiedHere] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  // The button that opened the form is gone; start keyboard and screen-reader
  // users at the form's heading rather than at the top of the page.
  useEffect(() => {
    if (open) headingRef.current?.focus();
  }, [open]);

  // Submit unmounts with the form; land focus on the confirmation instead.
  useEffect(() => {
    if (success) successRef.current?.focus();
  }, [success]);

  // Take the person to the field that needs fixing (ids are `builder-lead-<field>`).
  useEffect(() => {
    if (error?.field) document.getElementById(`builder-lead-${error.field}`)?.focus();
  }, [error]);

  // The verify-email notice (and the focused button in it) unmounts once the
  // email is verified; land on the email field, which now shows the address.
  useEffect(() => {
    if (verifyState === "verified" && accountEmail) emailRef.current?.focus();
  }, [verifyState, accountEmail]);

  if (!open) return null;
  const snapshot = buildConnectionSnapshot({ parcelKey, parcel, config, assumptions, result });
  const noBuilders = matches.status === "ready" && matches.count === 0;
  const partner = availablePartnerNetwork(snapshot);
  const networks: BuilderNetworkChoice[] = partner
    ? noBuilders ? [partner.id] : ["lotfoundry", partner.id]
    : ["lotfoundry"];
  // Coverage and matches can change with the address; never submit to a hidden option.
  const activeNetwork = networks.includes(network) ? network : networks[0];
  const toPartner = partner !== null && activeNetwork === partner.id;
  const consent = consentFor === activeNetwork;
  // The recipient changed after the box was ticked, e.g. a guest signed in and
  // the builder check found no LotFoundry builders here.
  const consentMoved = consentFor !== null && !consent;
  // Offered only for a partner send with a number to text, and only while the SMS
  // check that proves the number is the homeowner's is on. Without it a typed
  // number could be anyone's, so no text consent is collected at all.
  const smsOffered =
    toPartner && draft.phone.trim() !== "" && isPartnerPhoneVerificationEnabled() && phoneVerifier !== undefined;
  const smsConsent = smsOffered && smsConsentFor === activeNetwork;
  // Texts need a number proven to be the homeowner's (behind its own flag).
  const phoneCheck = smsConsent && signedIn && isPartnerPhoneVerificationEnabled() && phoneVerifier !== undefined;
  const verifiedPhone = verifiedHere;
  const phoneVerified = toE164US(draft.phone) !== null && toE164US(draft.phone) === verifiedPhone;
  // A partner introduction goes to the verified account email, not a typed one.
  const partnerEmail = toPartner && signedIn ? accountEmail : null;
  const needsVerifiedEmail = toPartner && signedIn && !accountEmail;

  function sendVerification() {
    if (!onSendVerification) return;
    setVerifyState("sending");
    onSendVerification().then(
      () => setVerifyState("sent"),
      () => setVerifyState("send-failed"),
    );
  }

  function checkVerification() {
    if (!onCheckVerification) return;
    setVerifyState("checking");
    // Once verified, `accountEmail` arrives and this whole notice goes away.
    onCheckVerification().then(
      (verified) => setVerifyState(verified ? "verified" : "not-yet"),
      () => setVerifyState("check-failed"),
    );
  }
  const matchNote =
    matches.status === "guest"
      ? "Sign in or create a free account to send it."
      : toPartner
        ? null
        : matches.status === "loading"
          ? "Checking which builders serve this area…"
          : matches.status === "ready"
            ? `Goes to ${matches.count} builder${matches.count === 1 ? "" : "s"} who serve${matches.count === 1 ? "s" : ""} this area.`
            : null;

  function chooseNetwork(next: BuilderNetworkChoice) {
    setNetwork(next);
    // Consent is specific to who receives the details, so it never carries over.
    setConsentFor(null);
    setSmsConsentFor(null);
    setError(null);
  }

  function fieldProps(field: ContactField) {
    const invalid = error?.field === field;
    return {
      "aria-invalid": invalid || undefined,
      "aria-describedby": invalid ? ERROR_ID : undefined,
    };
  }

  function fieldError(field: ContactField | null) {
    if (!error || error.field !== field) return null;
    return (
      <p id={ERROR_ID} role="alert" className="mt-1 text-sm text-status-blocked md:col-span-2">
        {error.message}
      </p>
    );
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const validation = validateOwnerContact({ ...draft, email: partnerEmail ?? draft.email, consent });
    if (!validation.ok) {
      setError({ field: validation.field, message: validation.error });
      return;
    }
    if (!signedIn) {
      onRequestSignIn();
      return;
    }
    if (toPartner && partner && !accountEmail) {
      setError({
        field: null,
        message: `Verify your account email first. The introduction copies you at that address, so ${partner.name} can reach you.`,
      });
      return;
    }
    if (phoneCheck && !phoneVerified) {
      setError({
        field: null,
        message: "Verify your phone number before agreeing to texts, or untick the text box.",
      });
      return;
    }
    // The server only takes a texts opt-in with a fresh proof for this number.
    const phoneProof = smsConsent && verifiedPhone ? phoneVerifier?.proofFor(verifiedPhone) ?? null : null;
    if (phoneCheck && !phoneProof) {
      setVerifiedHere(null);
      setError({
        field: null,
        message: "Your phone check has expired. Text yourself a new code, or untick the text box.",
      });
      return;
    }
    startTransition(async () => {
      try {
        const submitted = await onSubmit({
          contact: validation.contact,
          snapshot,
          network: activeNetwork,
          smsConsent,
          ...(phoneProof ? { phoneProof } : {}),
        });
        if ("referralId" in submitted) {
          setSuccess(partnerOutcomeMessage(submitted));
        } else {
          setSuccess({
            message:
              submitted.matchedCount === 1
                ? "Sent to 1 local builder."
                : `Sent to ${submitted.matchedCount} local builders.`,
            next: "Interested builders may contact you about your project. There's nothing more to send.",
          });
        }
      } catch (err) {
        setError({ field: null, message: err instanceof Error ? err.message : "Could not submit this snapshot. Please try again." });
      }
    });
  }

  return (
    <section
      aria-labelledby="builder-lead-heading"
      className="border-t border-lot-line bg-lot-chalk px-6 py-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            ref={headingRef}
            id="builder-lead-heading"
            tabIndex={-1}
            className="font-display text-xl font-medium text-lot-ink outline-none"
          >
            Connect with local builders
          </h2>
          <p className="mt-1 text-sm leading-6 text-lot-stone">
            {partner && networks.length > 1
              ? "Choose who receives this address and feasibility snapshot. Whoever you choose may contact you about your project."
              : partner
                ? `Share this address and feasibility snapshot with ${partner.name}, which serves this area. ${partner.name} may contact you about your project.`
                : "Share this address and feasibility snapshot with registered builders that serve this area. Builders may contact you about your project."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close builder connection form"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control text-lot-stone motion-safe:transition-colors hover:bg-lot-surface hover:text-lot-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lot-orange-ink focus-visible:ring-offset-2"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {success ? (
        <div
          ref={successRef}
          tabIndex={-1}
          role="status"
          className="mt-4 border border-lot-line bg-lot-surface p-4 outline-none"
        >
          <p className="flex items-center gap-2 text-sm font-semibold text-status-eligible">
            <CheckCircle2 size={16} aria-hidden="true" className="shrink-0" />
            {success.message}
          </p>
          <p className="mt-1 text-sm leading-6 text-lot-stone">{success.next}</p>
          <Button type="button" variant="primary" size="md" className="mt-4" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : noBuilders && !partner ? (
        <div className="mt-4 border border-lot-line bg-lot-surface p-4">
          <p className="text-sm font-semibold text-lot-ink">No builders are registered for this area yet.</p>
          <p className="mt-1 text-sm leading-6 text-lot-stone">
            The network is growing. Save your concept and check back; we&apos;ll match you as builders join.
          </p>
          <Button type="button" variant="secondary" size="md" className="mt-4" onClick={onClose}>
            Close
          </Button>
        </div>
      ) : (
        <>
          {partner && (
            <div className="mt-4 space-y-2">
              {networks.length > 1 && (
                <>
                  <p id="builder-lead-network-label" className="text-sm font-semibold text-lot-ink">
                    Builder network
                  </p>
                  <Segmented
                    aria-labelledby="builder-lead-network-label"
                    value={activeNetwork}
                    onChange={chooseNetwork}
                    options={[
                      { value: "lotfoundry", label: "LotFoundry builders" },
                      { value: partner.id, label: partner.name },
                    ]}
                  />
                </>
              )}
              <p className="text-sm leading-6 text-lot-stone">
                {toPartner
                  ? `${partner.name} is an independent contractor-matching service in ${partner.serviceAreaLabel}. When you submit, LotFoundry emails your project to ${partner.name} and copies you. A ${partner.name} project advisor then offers you a free consultation and introduces contractors or architects from its network.`
                  : "Registered builders that serve this area see a preview without your contact details. A builder sees your details only after paying LotFoundry to unlock this snapshot."}
              </p>
            </div>
          )}

          {snapshot.advisorIntake && (
            <div className="mt-4">
              <AdvisorIntakeSummary
                intake={snapshot.advisorIntake}
                title={toPartner ? `Project details shared with ${partner.name}` : "Project details shared with builders"}
              />
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-4 grid gap-3 md:grid-cols-2">
            <div>
              <FieldLabel htmlFor="builder-lead-name">Name</FieldLabel>
              <Input
                id="builder-lead-name"
                name="name"
                type="text"
                autoComplete="name"
                className="mt-1"
                value={draft.name}
                onChange={(event) => onDraftChange({ ...draft, name: event.target.value })}
                {...fieldProps("name")}
              />
              {fieldError("name")}
            </div>
            <div>
              <FieldLabel htmlFor="builder-lead-email">Email</FieldLabel>
              <Input
                ref={emailRef}
                id="builder-lead-email"
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                className="mt-1"
                value={partnerEmail ?? draft.email}
                readOnly={partnerEmail !== null}
                onChange={(event) => onDraftChange({ ...draft, email: event.target.value })}
                {...fieldProps("email")}
                aria-describedby={
                  partnerEmail !== null && error?.field !== "email" ? "builder-lead-email-note" : fieldProps("email")["aria-describedby"]
                }
              />
              {partnerEmail !== null && (
                <p id="builder-lead-email-note" className="mt-1 text-sm text-lot-stone">
                  Your account email. The introduction copies you here.
                </p>
              )}
              {toPartner && signedIn && (
                // Outside the notice so it is still mounted when the notice goes.
                <p aria-live="polite" className="sr-only">
                  {verifyState === "verified" && partnerEmail !== null ? "Email verified." : ""}
                </p>
              )}
              {needsVerifiedEmail && partner && (
                <div className="mt-2 border border-lot-line bg-lot-surface px-3 py-2 text-sm text-lot-ink">
                  <p>
                    Verify your account email to send this to {partner.name}. The introduction copies you at
                    that address.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {onSendVerification && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={verifyState === "sending"}
                        disabled={verifyState === "checking"}
                        onClick={sendVerification}
                      >
                        {verifyState === "sent" ? "Send it again" : "Send verification email"}
                      </Button>
                    )}
                    {onCheckVerification && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={verifyState === "checking"}
                        disabled={verifyState === "sending"}
                        onClick={checkVerification}
                      >
                        I&apos;ve verified it
                      </Button>
                    )}
                  </div>
                  <p aria-live="polite" className="mt-1 text-lot-stone">
                    {verifyState === "sent"
                      ? "Check your inbox for the link, open it, then come back and choose “I’ve verified it”."
                      : verifyState === "not-yet"
                        ? "Not verified yet. Open the link in the email, then try again."
                        : verifyState === "send-failed"
                          ? "Couldn't send the email. Try again in a minute."
                          : verifyState === "check-failed"
                            ? "Couldn't check right now. Try again."
                            : null}
                  </p>
                </div>
              )}
              {fieldError("email")}
            </div>
            <div>
              <FieldLabel htmlFor="builder-lead-phone">Phone (optional)</FieldLabel>
              <Input
                id="builder-lead-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                className="mt-1"
                value={draft.phone}
                onChange={(event) => onDraftChange({ ...draft, phone: event.target.value })}
                {...fieldProps("phone")}
              />
              {fieldError("phone")}
            </div>
            <div className="md:col-span-2">
              <FieldLabel htmlFor="builder-lead-message">Message (optional)</FieldLabel>
              <Textarea
                id="builder-lead-message"
                name="message"
                className="mt-1 min-h-20"
                value={draft.message}
                onChange={(event) => onDraftChange({ ...draft, message: event.target.value })}
              />
            </div>
            {consentMoved && (
              <p role="status" className="text-sm font-semibold leading-6 text-lot-ink md:col-span-2">
                {toPartner
                  ? `No LotFoundry builders serve this area yet, so this goes to ${partner.name}. Please review the consent below.`
                  : "This now goes to LotFoundry builders. Please review the consent below."}
              </p>
            )}
            <label
              htmlFor="builder-lead-consent"
              className="flex cursor-pointer items-start gap-2 text-sm leading-6 text-lot-stone md:col-span-2"
            >
              <Checkbox
                id="builder-lead-consent"
                checked={consent}
                onChange={(event) => setConsentFor(event.target.checked ? activeNetwork : null)}
                className="mt-0.5"
                {...fieldProps("consent")}
              />
              <span>
                {toPartner
                  ? partnerConsentText(partner)
                  : "I'm 18 or older and I direct LotFoundry to share my name, email, optional phone and message, exact property address, and backyard home snapshot with matched builders. Builders pay LotFoundry to unlock these details and may contact me about this project by email, phone, or text, including automated texts. Message and data rates may apply; reply STOP to opt out of texts. Consent isn't required to buy anything. LotFoundry doesn't verify builder licenses, bonds, or insurance; check any contractor at cslb.ca.gov before signing."}
              </span>
            </label>
            {fieldError("consent")}
            {smsOffered && (
              <label
                htmlFor="builder-lead-sms-consent"
                className="flex cursor-pointer items-start gap-2 text-sm leading-6 text-lot-stone md:col-span-2"
              >
                <Checkbox
                  id="builder-lead-sms-consent"
                  checked={smsConsent}
                  onChange={(event) => setSmsConsentFor(event.target.checked ? activeNetwork : null)}
                  className="mt-0.5"
                />
                <span>{partnerSmsConsentText(partner)}</span>
              </label>
            )}
            {phoneCheck && phoneVerifier && (
              <div className="md:col-span-2">
                <PhoneVerificationField
                  phone={draft.phone}
                  verifiedPhone={verifiedPhone}
                  verifier={phoneVerifier}
                  onVerified={setVerifiedHere}
                />
              </div>
            )}
            {toPartner && (
              <p className="text-sm leading-6 text-lot-stone md:col-span-2">
                Read the {partner.name}{" "}
                <a
                  href={partner.privacyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-lot-orange-ink underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lot-orange-ink"
                >
                  privacy policy
                </a>{" "}
                and{" "}
                <a
                  href={partner.termsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-lot-orange-ink underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lot-orange-ink"
                >
                  terms
                </a>
                .
              </p>
            )}
            {matchNote && <p aria-live="polite" className="text-sm text-lot-stone md:col-span-2">{matchNote}</p>}
            {/* Beside Submit, not atop the form: the form is taller than most
                screens, so a message up there appeared out of view. */}
            {fieldError(null)}
            <Button type="submit" variant="primary" size="md" loading={isPending}>
              {isPending ? "Submitting…" : signedIn ? "Submit snapshot" : "Sign in to send"}
            </Button>
          </form>
        </>
      )}
    </section>
  );
}
