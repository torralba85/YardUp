import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  PHONE_RECAPTCHA_CONTAINER_ID,
  PhoneVerificationField,
} from "@/components/studio/PhoneVerificationField";
import type { PhoneVerifier } from "@/lib/phone-verification-client";

function createFakeVerifier(overrides: Partial<PhoneVerifier> = {}) {
  const sendCode = vi.fn<PhoneVerifier["sendCode"]>().mockResolvedValue({ alreadyVerified: false });
  const confirmCode = vi.fn<PhoneVerifier["confirmCode"]>().mockResolvedValue("+14155550123");
  const reset = vi.fn<PhoneVerifier["reset"]>();
  const proofFor = vi.fn<PhoneVerifier["proofFor"]>().mockReturnValue(null);
  const verifier: PhoneVerifier = {
    sendCode,
    confirmCode,
    proofFor,
    reset,
    ...overrides,
  };
  return { verifier, sendCode, confirmCode, reset };
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("PhoneVerificationField", () => {
  it("shows verified status with icon and label when the normalized number matches verifiedPhone", () => {
    const { verifier } = createFakeVerifier();
    const { container } = render(
      <PhoneVerificationField
        phone="(415) 555-0123"
        verifiedPhone="+14155550123"
        verifier={verifier}
        onVerified={vi.fn()}
      />,
    );

    expect(screen.getByText("Number verified.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "We text a code to confirm this number is yours before GreatBuildz can text you.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Text me a code/i })).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toBeInTheDocument();
    expect(container.querySelector(`#${PHONE_RECAPTCHA_CONTAINER_ID}`)).toBeInTheDocument();
  });

  it("shows guidance when the phone number is not a valid 10-digit US number", () => {
    const { verifier } = createFakeVerifier();
    const { rerender } = render(
      <PhoneVerificationField
        phone="415-555"
        verifiedPhone={null}
        verifier={verifier}
        onVerified={vi.fn()}
      />,
    );

    expect(screen.getByText("Enter a 10-digit US number to verify it.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Text me a code/i })).not.toBeInTheDocument();

    rerender(
      <PhoneVerificationField
        phone="+44 20 7946 0958"
        verifiedPhone={null}
        verifier={verifier}
        onVerified={vi.fn()}
      />,
    );

    expect(screen.getByText("Enter a 10-digit US number to verify it.")).toBeInTheDocument();
  });

  it("sends a code, confirms it, and calls onVerified with the E.164 number", async () => {
    const user = userEvent.setup();
    const { verifier, sendCode, confirmCode } = createFakeVerifier();
    const onVerified = vi.fn();

    render(
      <PhoneVerificationField
        phone="(415) 555-0123"
        verifiedPhone={null}
        verifier={verifier}
        onVerified={onVerified}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Text me a code" }));

    expect(sendCode).toHaveBeenCalledWith("+14155550123");

    const codeInput = await screen.findByLabelText("6-digit code");
    // The button that was focused is gone; focus moves to the code.
    await waitFor(() => expect(codeInput).toHaveFocus());
    expect(codeInput).toHaveAttribute("inputmode", "numeric");
    expect(codeInput).toHaveAttribute("autocomplete", "one-time-code");
    expect(codeInput).toHaveAttribute("maxlength", "6");
    expect(screen.getByRole("button", { name: "Send a new code" })).toBeInTheDocument();

    await user.type(codeInput, "123456");
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    expect(confirmCode).toHaveBeenCalledWith("123456");
    await waitFor(() => {
      expect(onVerified).toHaveBeenCalledWith("+14155550123");
    });
  });

  it("shows an alert on a wrong code and stays on the code step", async () => {
    const user = userEvent.setup();
    const confirmCode = vi
      .fn<PhoneVerifier["confirmCode"]>()
      .mockRejectedValueOnce({ code: "auth/invalid-verification-code" })
      .mockResolvedValueOnce("+14155550123");
    const { verifier } = createFakeVerifier({ confirmCode });
    const onVerified = vi.fn();

    render(
      <PhoneVerificationField
        phone="415-555-0123"
        verifiedPhone={null}
        verifier={verifier}
        onVerified={onVerified}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Text me a code" }));
    const codeInput = await screen.findByLabelText("6-digit code");

    await user.type(codeInput, "000000");
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("That code didn't match. Check the text and try again.");
    expect(screen.getByLabelText("6-digit code")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeInTheDocument();
    expect(onVerified).not.toHaveBeenCalled();

    await user.clear(codeInput);
    await user.type(codeInput, "123456");
    await user.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => {
      expect(onVerified).toHaveBeenCalledWith("+14155550123");
    });
  });

  it("resets the verifier and returns to idle when the phone changes after sending", async () => {
    const user = userEvent.setup();
    const { verifier, reset } = createFakeVerifier();

    const { rerender } = render(
      <PhoneVerificationField
        phone="(415) 555-0123"
        verifiedPhone={null}
        verifier={verifier}
        onVerified={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Text me a code" }));
    expect(await screen.findByLabelText("6-digit code")).toBeInTheDocument();
    expect(reset).not.toHaveBeenCalled();

    rerender(
      <PhoneVerificationField
        phone="(415) 555-0199"
        verifiedPhone={null}
        verifier={verifier}
        onVerified={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(reset).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByLabelText("6-digit code")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Text me a code" })).toBeInTheDocument();
  });

  it("disables buttons and sets aria-busy while sending and confirming", async () => {
    const user = userEvent.setup();
    const sendDeferred = createDeferred<{ alreadyVerified: boolean }>();
    const confirmDeferred = createDeferred<string>();
    const { verifier } = createFakeVerifier({
      sendCode: vi.fn(() => sendDeferred.promise),
      confirmCode: vi.fn(() => confirmDeferred.promise),
    });
    const onVerified = vi.fn();

    render(
      <PhoneVerificationField
        phone="(415) 555-0123"
        verifiedPhone={null}
        verifier={verifier}
        onVerified={onVerified}
      />,
    );

    const sendButton = screen.getByRole("button", { name: "Text me a code" });
    await user.click(sendButton);

    expect(sendButton).toBeDisabled();
    expect(sendButton).toHaveAttribute("aria-busy", "true");

    sendDeferred.resolve({ alreadyVerified: false });

    const codeInput = await screen.findByLabelText("6-digit code");
    await user.type(codeInput, "123456");

    const confirmButton = screen.getByRole("button", { name: "Confirm" });
    const resendButton = screen.getByRole("button", { name: "Send a new code" });

    await user.click(confirmButton);

    expect(confirmButton).toBeDisabled();
    expect(confirmButton).toHaveAttribute("aria-busy", "true");
    expect(resendButton).toBeDisabled();
    expect(codeInput).toBeDisabled();

    confirmDeferred.resolve("+14155550123");

    await waitFor(() => {
      expect(onVerified).toHaveBeenCalledWith("+14155550123");
    });
  });

  it("treats a number already proven on this page as verified, without a code step", async () => {
    const user = userEvent.setup();
    const { verifier, confirmCode } = createFakeVerifier({
      sendCode: vi.fn<PhoneVerifier["sendCode"]>().mockResolvedValue({ alreadyVerified: true }),
    });
    const onVerified = vi.fn();
    const { rerender } = render(
      <PhoneVerificationField phone="415-555-0123" verifiedPhone={null} verifier={verifier} onVerified={onVerified} />,
    );

    await user.click(screen.getByRole("button", { name: "Text me a code" }));

    await waitFor(() => expect(onVerified).toHaveBeenCalledWith("+14155550123"));
    expect(screen.queryByLabelText("6-digit code")).not.toBeInTheDocument();
    expect(screen.queryByText(/Code sent/)).not.toBeInTheDocument();
    expect(confirmCode).not.toHaveBeenCalled();

    // The parent passes the number back as verified; focus lands on the result.
    rerender(
      <PhoneVerificationField phone="415-555-0123" verifiedPhone="+14155550123" verifier={verifier} onVerified={onVerified} />,
    );
    await waitFor(() => expect(screen.getByText("Number verified.", { selector: "span" }).closest("p")).toHaveFocus());
  });

  it("drops the verified message once the number is edited", async () => {
    const user = userEvent.setup();
    const { verifier } = createFakeVerifier();
    const onVerified = vi.fn();
    const props = { verifier, onVerified };
    const { rerender } = render(<PhoneVerificationField phone="415-555-0123" verifiedPhone={null} {...props} />);

    await user.click(screen.getByRole("button", { name: "Text me a code" }));
    await user.type(await screen.findByLabelText("6-digit code"), "123456");
    await user.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(onVerified).toHaveBeenCalled());
    rerender(<PhoneVerificationField phone="415-555-0123" verifiedPhone="+14155550123" {...props} />);
    // Said once: focus on the line reads it, so the live region stays quiet.
    expect(screen.getAllByText("Number verified.")).toHaveLength(1);
    await waitFor(() => expect(screen.getByText("Number verified.").closest("p")).toHaveFocus());

    rerender(<PhoneVerificationField phone="626-555-0199" verifiedPhone="+14155550123" {...props} />);
    expect(screen.queryByText("Number verified.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Text me a code" })).toBeInTheDocument();
  });

  it("goes back to the send step when a resend fails, since the old code is gone", async () => {
    const user = userEvent.setup();
    const sendCode = vi
      .fn<PhoneVerifier["sendCode"]>()
      .mockResolvedValueOnce({ alreadyVerified: false })
      .mockRejectedValueOnce({ code: "auth/too-many-requests" });
    const { verifier } = createFakeVerifier({ sendCode });
    render(<PhoneVerificationField phone="415-555-0123" verifiedPhone={null} verifier={verifier} onVerified={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Text me a code" }));
    await screen.findByLabelText("6-digit code");
    await user.click(screen.getByRole("button", { name: "Send a new code" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Too many attempts/);
    expect(screen.queryByLabelText("6-digit code")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Text me a code" })).toBeInTheDocument();
  });

  it("resets the verifier when it unmounts", () => {
    const { verifier, reset } = createFakeVerifier();
    const { unmount } = render(
      <PhoneVerificationField phone="415-555-0123" verifiedPhone={null} verifier={verifier} onVerified={vi.fn()} />,
    );
    reset.mockClear();
    unmount();
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
