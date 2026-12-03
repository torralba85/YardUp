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

interface FieldErrorState {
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
  const verifierRef = useRef<PhoneVerifier>(verifier);
  const requestIdRef = useRef(0);

  const [step, setStep] = useState<"idle" | "sent">("idle");
  const [sentForPhone, setSentForPhone] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<BusyState>(null);
  const [errorState, setErrorState] = useState<FieldErrorState | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  const normalizedPhone = toE164US(phone);
  const isVerified = normalizedPhone !== null && verifiedPhone === normalizedPhone;
  const activeError =
    errorState && errorState.forPhone === normalizedPhone ? errorState.message : null;

  useEffect(() => {
    verifierRef.current = verifier;
  }, [verifier]);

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
      setStatusMessage("");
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
    setStatusMessage(isResend ? "Sending a new code..." : "Sending verification code...");

    try {
      await verifierRef.current.sendCode(normalizedPhone);
      if (requestIdRef.current !== requestId) return;
      setBusy(null);
      setStep("sent");
      setCode("");
      setStatusMessage("Code sent. Check your texts and enter the 6-digit code.");
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setBusy(null);
      if (!isResend && step === "idle") {
        setSentForPhone(null);
      }
      setStatusMessage("");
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
    setStatusMessage("Checking code...");

    try {
      const verifiedE164 = await verifierRef.current.confirmCode(trimmedCode);
      if (requestIdRef.current !== requestId) return;
      setBusy(null);
      setStep("idle");
      setSentForPhone(null);
      setCode("");
      setErrorState(null);
      setStatusMessage("Number verified.");
      onVerified(verifiedE164);
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setBusy(null);
      setStatusMessage("");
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
        <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold text-status-eligible">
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
        {/* Once verified, the status line above says so; don't repeat it here. */}
        {isVerified ? "" : statusMessage}
      </p>

      <div id={PHONE_RECAPTCHA_CONTAINER_ID} />
    </div>
  );
}

export default PhoneVerificationField;
