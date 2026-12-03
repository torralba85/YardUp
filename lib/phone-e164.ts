/**
 * US phone numbers in E.164 form ("+14155550123"), the form Firebase Auth
 * stores on a verified phone credential. Shared by the Studio's phone check
 * and the partner-referral route, so both compare the same string.
 */

/**
 * Normalize a typed US number to E.164, or null when it isn't one: 10 digits,
 * or 11 starting with 1, with any punctuation. Already-E.164 "+1…" input
 * passes through; other country codes return null.
 */
export function toE164US(phone: string): string | null {
  const trimmed = phone.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("+") && !trimmed.startsWith("+1")) return null;
  const digits = trimmed.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (national.length !== 10) return null;
  // NANP area and exchange codes never start with 0 or 1.
  if (/^[01]/.test(national) || /^[01]/.test(national.slice(3))) return null;
  return `+1${national}`;
}
