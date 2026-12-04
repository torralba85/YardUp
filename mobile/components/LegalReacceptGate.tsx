import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../lib/auth/AuthProvider";
import { authErrorMessage } from "../lib/auth/auth-errors";
import { DELETE_ACCOUNT_WARNING, REACCEPT_CONSENT_LABEL } from "../lib/auth/copy";
import { LEGAL_EFFECTIVE_DATE } from "../lib/shared-core";
import { THEME } from "../lib/theme";
import { Button } from "./Button";
import { ConsentCheckbox } from "./ConsentCheckbox";

const surface = THEME.surfaces.chalk;

/**
 * Blocks a signed-in account whose stored receipt predates the current Terms
 * and Privacy Policy, as web `LegalReacceptGate` does. Shown only for a known
 * stale receipt (`legalConsentCurrent === false`), never for an unread profile.
 * The hardware back button cannot dismiss it.
 */
export function LegalReacceptGate() {
  const insets = useSafeAreaInsets();
  const { status, profile, acceptCurrentLegalTerms, logout, deleteAccount } = useAuth();
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = status === "signed-in" && profile?.legalConsentCurrent === false;

  const runAction = async (action: () => Promise<void>, fallback: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await action();
      setChecked(false);
      setConfirmingDelete(false);
    } catch (caught) {
      setError(authErrorMessage(caught) ?? fallback);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={() => undefined}>
      <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: THEME.spacing.section + insets.bottom },
          ]}
        >
          <Text style={styles.kicker}>Legal update</Text>
          <Text accessibilityRole="header" style={styles.title}>
            We updated our Terms and Privacy Policy
          </Text>
          <Text style={styles.body}>
            Please review and accept the updated Terms &amp; Conditions and Privacy Policy (effective{" "}
            {LEGAL_EFFECTIVE_DATE}) to keep using your account. They include an arbitration agreement with a
            30-day opt-out, a class action waiver, limits on our liability, and a release of claims for
            disputes with builders and other third parties. This update names GreatBuildz, a
            contractor-matching service you can choose to send your project to, and says what it receives
            and reports back to us.
          </Text>
          <ConsentCheckbox
            checked={checked}
            label={REACCEPT_CONSENT_LABEL}
            onChange={(next) => {
              setChecked(next);
              if (error) setError(null);
            }}
          />
          <View style={styles.actions}>
            <Button
              label="Accept and continue"
              disabled={!checked || submitting}
              loading={submitting && !confirmingDelete}
              onPress={() =>
                void runAction(acceptCurrentLegalTerms, "Could not save your acceptance. Please try again.")
              }
            />
            <Button
              label="Sign out"
              variant="secondary"
              disabled={submitting}
              onPress={() => void runAction(logout, "Could not sign out. Please try again.")}
            />
            {confirmingDelete ? (
              <View style={styles.dangerPanel}>
                <Text style={styles.body}>{DELETE_ACCOUNT_WARNING}</Text>
                <Button
                  label="Delete permanently"
                  variant="destructive"
                  loading={submitting}
                  disabled={submitting}
                  onPress={() =>
                    void runAction(deleteAccount, "Account deletion failed. Please try again.")
                  }
                />
                <Button
                  label="Keep my account"
                  variant="secondary"
                  disabled={submitting}
                  onPress={() => setConfirmingDelete(false)}
                />
              </View>
            ) : (
              <Button
                label="Delete my account instead"
                variant="destructive"
                disabled={submitting}
                accessibilityHint="Asks you to confirm before anything is deleted."
                onPress={() => setConfirmingDelete(true)}
              />
            )}
          </View>
          {error ? (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
              {error}
            </Text>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: surface.ground,
  },
  content: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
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
  actions: {
    gap: THEME.spacing.sm,
  },
  dangerPanel: {
    gap: THEME.spacing.md,
    padding: THEME.spacing.md,
    borderWidth: 1,
    borderColor: surface.status.blocked,
    borderRadius: THEME.radii.surface,
    backgroundColor: surface.status.blockedSoft,
  },
  error: {
    ...THEME.typography.body,
    color: surface.status.blocked,
    fontWeight: "600",
  },
});
