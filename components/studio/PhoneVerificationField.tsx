"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FieldLabel, Input } from "@/components/ui/Field";
import { toE164US } from "@/lib/phone-e164";
import {
  phoneVerificationErrorMessage,
  type PhoneVerifier,
} from "@/lib/phone-verification-client";

/** DOM container id for Firebase Phone Auth's invisible reCAPTCHA widget. */
export const PHONE_RECAPTCHA_CONTAINER_ID = "partner-phone-recaptcha";

export interface PhoneVerificationFieldProps {
  phone: string;
  verifiedPhone: string | null;
  verifier: PhoneVerifier;
  onVerified: (e164: string) => void;
}

type BusyState = "sending" | "confirming" | null;

interface FieldMessage {
  forPhone: string | null;
  message: string;
}

/**
 * Inline SMS phone verification flow for GreatBuildz text consent.
 * Normalizes US phone numbers to E.164, sends and confirms a 6-digit SMS code,
 * and resets if the phone number changes after a code was sent.
 */
export function PhoneVerificationField({
  phone,
  verifiedPhone,
  verifier,
  onVerified,
}: PhoneVerificationFieldProps) {
  const codeInputId = useId();
  const errorId = useId();
  const codeInputRef = useRef<HTMLInputElement>(null);
  const verifiedRef = useRef<HTMLParagraphElement>(null);
  // Set when this field just verified the number, so focus can follow.
  const focusVerifiedRef = useRef(false);
  const verifierRef = useRef<PhoneVerifier>(verifier);
  const requestIdRef = useRef(0);

  const [step, setStep] = useState<"idle" | "sent">("idle");
  const [sentForPhone, setSentForPhone] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<BusyState>(null);
  const [errorState, setErrorState] = useState<FieldMessage | null>(null);
  const [status, setStatus] = useState<FieldMessage | null>(null);

  const normalizedPhone = toE164US(phone);
  const isVerified = normalizedPhone !== null && verifiedPhone === normalizedPhone;
  const activeError =
    errorState && errorState.forPhone === normalizedPhone ? errorState.message : null;
  // A message only describes the number it was written for.
  const statusMessage = status && status.forPhone === normalizedPhone ? status.message : "";

  useEffect(() => {
    verifierRef.current = verifier;
    // Unticking the text box or closing the form drops any half-done check.
    return () => {
      requestIdRef.current += 1;
      verifier.reset();
    };
  }, [verifier]);

  // The button that was focused unmounts at each step, so move focus on.
  useEffect(() => {
    if (step === "sent") codeInputRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (isVerified && focusVerifiedRef.current) {
      focusVerifiedRef.current = false;
      verifiedRef.current?.focus();
    }
  }, [isVerified]);

  useEffect(() => {
    if (sentForPhone !== null && sentForPhone !== normalizedPhone) {
      requestIdRef.current += 1;
      verifierRef.current.reset();
      /* eslint-disable react-hooks/set-state-in-effect -- Reset verification state when the typed phone changes after sending a code. */
      setStep("idle");
      setSentForPhone(null);
      setCode("");
      setBusy(null);
      setErrorState(null);
      setStatus(null);
      /* eslint-enable react-hooks/set-state-in-effect */
    }
  }, [normalizedPhone, sentForPhone]);

  async function handleSendCode(isResend: boolean) {
    if (!normalizedPhone || busy !== null) return;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setBusy("sending");
    setSentForPhone(normalizedPhone);
    setErrorState(null);
    setStatus({
      forPhone: normalizedPhone,
      message: isResend ? "Sending a new code..." : "Sending verification code...",
    });

    try {
      const { alreadyVerified } = await verifierRef.current.sendCode(normalizedPhone);
      if (requestIdRef.current !== requestId) return;
      setBusy(null);
      if (alreadyVerified) {
        // This page already proved this number: no text was sent.
        setStep("idle");
        setSentForPhone(null);
        setStatus({ forPhone: normalizedPhone, message: "Number verified." });
        focusVerifiedRef.current = true;
        onVerified(normalizedPhone);
        return;
      }
      setStep("sent");
      setCode("");
      setStatus({
        forPhone: normalizedPhone,
        message: "Code sent. Check your texts and enter the 6-digit code.",
      });
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setBusy(null);
      // A failed send has dropped any earlier code, so go back to "Text me a code".
      setStep("idle");
      setSentForPhone(null);
      setCode("");
      setStatus(null);
      setErrorState({
        forPhone: normalizedPhone,
        message: phoneVerificationErrorMessage(err),
      });
    }
  }

  async function handleConfirmCode() {
    if (!normalizedPhone || busy !== null) return;
    const trimmedCode = code.trim();
    if (!trimmedCode) {
      setErrorState({
        forPhone: normalizedPhone,
        message: "Enter the 6-digit code from your text.",
      });
      codeInputRef.current?.focus();
      return;
    }

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setBusy("confirming");
    setErrorState(null);
    setStatus({ forPhone: normalizedPhone, message: "Checking code..." });

    try {
      const verifiedE164 = await verifierRef.current.confirmCode(trimmedCode);
      if (requestIdRef.current !== requestId) return;
      setBusy(null);
      setStep("idle");
      setSentForPhone(null);
      setCode("");
      setErrorState(null);
      setStatus({ forPhone: verifiedE164, message: "Number verified." });
      focusVerifiedRef.current = true;
      onVerified(verifiedE164);
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setBusy(null);
      setStatus(null);
      setErrorState({
        forPhone: normalizedPhone,
        message: phoneVerificationErrorMessage(err),
      });
    }
  }

  return (
    <div className="rounded-none border border-lot-line bg-lot-chalk p-4">
      <h3 className="text-sm font-semibold text-lot-ink">Verify your phone number</h3>
      <p className="mt-1 text-sm leading-6 text-lot-stone">
        We text a code to confirm this number is yours before GreatBuildz can text you.
      </p>

      {isVerified ? (
        // Focus lands here after verifying, which reads it out; not a live region.
        <p
          ref={verifiedRef}
          tabIndex={-1}
          className="mt-3 flex items-center gap-2 text-sm font-semibold text-status-eligible focus:outline-none"
        >
          <CheckCircle2 size={16} aria-hidden="true" className="shrink-0" />
          <span>Number verified.</span>
        </p>
      ) : normalizedPhone === null ? (
        <p className="mt-3 text-sm text-lot-stone">
          Enter a 10-digit US number to verify it.
        </p>
      ) : step === "idle" ? (
        <div className="mt-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={busy === "sending"}
            disabled={busy !== null}
            onClick={() => void handleSendCode(false)}
          >
            Text me a code
          </Button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div>
            <FieldLabel htmlFor={codeInputId}>6-digit code</FieldLabel>
            <Input
              ref={codeInputRef}
              id={codeInputId}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="mt-1 max-w-48 tabular-nums"
              value={code}
              disabled={busy !== null}
              aria-invalid={activeError !== null || undefined}
              aria-describedby={activeError !== null ? errorId : undefined}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                setErrorState(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void handleConfirmCode();
                }
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={busy === "confirming"}
              disabled={busy !== null}
              onClick={() => void handleConfirmCode()}
            >
              Confirm
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              loading={busy === "sending"}
              disabled={busy !== null}
              onClick={() => void handleSendCode(true)}
            >
              Send a new code
            </Button>
          </div>
        </div>
      )}

      {activeError && (
        <p
          id={errorId}
          role="alert"
          className="mt-3 flex items-start gap-2 text-sm text-status-blocked"
        >
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{activeError}</span>
        </p>
      )}

      <p
        aria-live="polite"
        className={statusMessage && !isVerified ? "mt-2 text-xs leading-5 text-lot-stone" : "sr-only"}
      >
        {/* Always mounted, so changes are announced. Once verified, focus on the line
            above reads it out, so this stays quiet rather than saying it twice. */}
        {isVerified ? "" : statusMessage}
      </p>

      <div id={PHONE_RECAPTCHA_CONTAINER_ID} />
    </div>
  );
}

export default PhoneVerificationField;
