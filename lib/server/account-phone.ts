import { getAuth } from "firebase-admin/auth";
import { getAdminApp } from "@/lib/server/firebase-admin";

/**
 * The phone number on the account right now, or null when it has none.
 *
 * An ID token keeps the `phone_number` it was issued with for up to an hour,
 * even after the number is replaced or unlinked, so a decision that rests on
 * the number re-reads the account record as well. Throws when the record
 * can't be read: the calling service account needs `firebaseauth.users.get`.
 */
export async function currentAccountPhone(uid: string): Promise<string | null> {
  const user = await getAuth(getAdminApp()).getUser(uid);
  return user.phoneNumber ?? null;
}
