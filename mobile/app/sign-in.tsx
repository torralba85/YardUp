import { Redirect, router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { CURRENT_LEGAL_CONSENT } from "../../lib/legal-consent";
import { Button } from "../components/Button";
import { ConsentCheckbox } from "../components/ConsentCheckbox";
import { useAuth } from "../lib/auth/AuthProvider";
import { authErrorMessage } from "../lib/auth/auth-errors";
import { SIGN_IN_CONSENT_LABEL } from "../lib/auth/copy";
import { CONSENT_REQUIRED_MESSAGE } from "../lib/auth/session";
import { THEME } from "../lib/theme";

const surface = THEME.surfaces.chalk;

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const { status, signInWithGoogle } = useAuth();
  const [accepted, setAccepted] = useState(false);
  const [consentInvalid, setConsentInvalid] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in (or the sign-in below just finished): leave this screen.
  if (status === "signed-in" && !pending) return <Redirect href="/account" />;

  const handleGoogle = async () => {
    setError(null);
    if (!accepted) {
      setConsentInvalid(true);
      setError(CONSENT_REQUIRED_MESSAGE);
      return;
    }
    setPending(true);
    try {
      await signInWithGoogle(CURRENT_LEGAL_CONSENT);
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setPending(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: THEME.spacing.section + insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.navBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={handleBack}
            style={({ pressed }) => [styles.navButton, pressed && styles.navButtonPressed]}
          >
            <Text style={styles.navButtonText}>← Back</Text>
          </Pressable>
        </View>
        <Text style={styles.kicker}>Account</Text>
        <Text accessibilityRole="header" style={styles.title}>
          Sign in to LotFoundry
        </Text>
        <Text style={styles.body}>
          One account for the app and lotfoundry.net. Use the Google account you already use there.
        </Text>

        <View style={styles.form}>
          <ConsentCheckbox
            checked={accepted}
            invalid={consentInvalid}
            label={SIGN_IN_CONSENT_LABEL}
            onChange={(next) => {
              setAccepted(next);
              if (next) {
                setConsentInvalid(false);
                setError(null);
              }
            }}
          />
          <Button
            label="Continue with Google"
            loading={pending}
            onPress={() => void handleGoogle()}
          />
          {error ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
              {error}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: surface.ground,
  },
  content: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.sm,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: THEME.spacing.sm,
  },
  navButton: {
    minHeight: THEME.minTouchTargetDp,
    justifyContent: "center",
    paddingHorizontal: THEME.spacing.md,
    borderWidth: 1,
    borderColor: surface.muted,
    borderRadius: THEME.radii.control,
    backgroundColor: surface.ground,
  },
  navButtonPressed: {
    backgroundColor: surface.surface,
  },
  navButtonText: {
    ...THEME.typography.body,
    fontWeight: "600",
    color: surface.ink,
  },
  kicker: {
    ...THEME.typography.label,
    color: surface.accentText,
  },
  title: {
    ...THEME.typography.heading,
    color: surface.ink,
  },
  body: {
    ...THEME.typography.body,
    color: surface.muted,
  },
  form: {
    marginTop: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  error: {
    ...THEME.typography.body,
    color: surface.status.blocked,
    fontWeight: "600",
  },
});
