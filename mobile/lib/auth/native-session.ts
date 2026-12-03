import { clearGoogleIdState, signInWithGoogleId } from "../../modules/google-id";
import { signupAnalytics } from "../analytics";
import { createLotFoundryApiClient } from "../api-client";
import {
  appCheckReady,
  currentIdToken,
  firebaseAuthPort,
  firestoreProfileDocs,
} from "../firebase";
import { AuthSession } from "./session";

/** The LotFoundry API client, authenticated as the signed-in user when there is one. */
export const apiClient = createLotFoundryApiClient({ getIdToken: currentIdToken });

/** The app's single account session, wired to native Firebase and Credential Manager. */
export const nativeAuthSession = new AuthSession({
  auth: firebaseAuthPort,
  docs: firestoreProfileDocs,
  googleId: { signIn: signInWithGoogleId, clear: clearGoogleIdState },
  accountApi: {
    async deleteAccount() {
      await apiClient.deleteAccount();
    },
  },
  analytics: signupAnalytics,
  appCheckReady,
});
