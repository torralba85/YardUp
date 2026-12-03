package com.lotfoundry.googleid

import android.annotation.SuppressLint
import android.content.Context
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** A failure whose code `modules/google-id/index.ts` maps to user-facing copy. */
private class GoogleIdException(code: String, message: String, cause: Throwable? = null) :
  CodedException(code, message, cause)

/**
 * "Sign in with Google" through Android Credential Manager.
 *
 * Returns the Google ID token only. Firebase Auth exchanges it for a session in
 * JavaScript, so no Google access token or OAuth scope is ever requested.
 */
class GoogleIdModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LotFoundryGoogleId")

    AsyncFunction("signIn") Coroutine { ->
      val activity = appContext.currentActivity
        ?: throw GoogleIdException("NO_ACTIVITY", "Google sign-in needs a visible screen.")
      val option = GetSignInWithGoogleOption.Builder(webClientId(activity)).build()
      val request = GetCredentialRequest.Builder().addCredentialOption(option).build()

      val result = try {
        CredentialManager.create(activity).getCredential(activity, request)
      } catch (error: GetCredentialCancellationException) {
        throw GoogleIdException("CANCELLED", "Google sign-in was closed before it finished.", error)
      } catch (error: NoCredentialException) {
        throw GoogleIdException("NO_CREDENTIAL", "No Google account is available on this device.", error)
      } catch (error: GetCredentialException) {
        throw GoogleIdException("FAILED", "Google sign-in failed (${error.type}).", error)
      }

      val credential = result.credential
      if (
        credential !is CustomCredential ||
        credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
      ) {
        throw GoogleIdException("UNEXPECTED_CREDENTIAL", "Google returned an unexpected credential.")
      }
      val google = try {
        GoogleIdTokenCredential.createFrom(credential.data)
      } catch (error: GoogleIdTokenParsingException) {
        throw GoogleIdException("FAILED", "Google returned an unreadable sign-in token.", error)
      }

      mapOf(
        "idToken" to google.idToken,
        "email" to google.id,
        "displayName" to google.displayName,
      )
    }

    AsyncFunction("clearCredentialState") Coroutine { ->
      val context = appContext.reactContext ?: return@Coroutine false
      try {
        CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
        true
      } catch (_: ClearCredentialException) {
        // Sign-out already ended the Firebase session; a stale Google selection is harmless.
        false
      }
    }
  }

  /** The OAuth web client ID the google-services Gradle plugin generates from google-services.json. */
  @SuppressLint("DiscouragedApi")
  private fun webClientId(context: Context): String {
    val id = context.resources.getIdentifier("default_web_client_id", "string", context.packageName)
    if (id == 0) {
      throw GoogleIdException("NOT_CONFIGURED", "Google sign-in is not configured in this build.")
    }
    return context.getString(id)
  }
}
