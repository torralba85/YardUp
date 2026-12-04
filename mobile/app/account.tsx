import { Redirect, router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../components/Button";
import { useAuth } from "../lib/auth/AuthProvider";
import { authErrorMessage } from "../lib/auth/auth-errors";
import { DELETE_ACCOUNT_WARNING } from "../lib/auth/copy";
import { THEME } from "../lib/theme";

const surface = THEME.surfaces.chalk;

export default function Account() {
  const insets = useSafeAreaInsets();
  const { status, user, profile, logout, deleteAccount } = useAuth();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, setPending] = useState<"logout" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (status === "signed-out" && !pending) return <Redirect href="/sign-in" />;

  const run = async (kind: "logout" | "delete") => {
    setError(null);
    setPending(kind);
    try {
      if (kind === "logout") await logout();
      else await deleteAccount();
      router.replace("/");
    } catch (caught) {
      setError(authErrorMessage(caught) ?? "Something went wrong. Please try again.");
      setPending(null);
    }
  };

  const name = profile?.displayName ?? user?.displayName ?? null;
  const email = profile?.email || user?.email || "";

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
          {name ?? "Your account"}
        </Text>
        {email ? <Text style={styles.body}>{email}</Text> : null}

        <View style={styles.section}>
          <Button
            label="Sign out"
            variant="secondary"
            loading={pending === "logout"}
            disabled={pending !== null}
            onPress={() => void run("logout")}
          />
        </View>

        <View style={styles.section}>
          {confirmingDelete ? (
            <View style={styles.dangerPanel}>
              <Text style={styles.dangerText}>{DELETE_ACCOUNT_WARNING}</Text>
              <Button
                label="Delete permanently"
                variant="destructive"
                loading={pending === "delete"}
                disabled={pending !== null}
                onPress={() => void run("delete")}
              />
              <Button
                label="Keep my account"
                variant="secondary"
                disabled={pending !== null}
                onPress={() => setConfirmingDelete(false)}
              />
            </View>
          ) : (
            <Button
              label="Delete account"
              variant="destructive"
              disabled={pending !== null}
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
  section: {
    marginTop: THEME.spacing.lg,
  },
  dangerPanel: {
    gap: THEME.spacing.md,
    padding: THEME.spacing.md,
    borderWidth: 1,
    borderColor: surface.status.blocked,
    borderRadius: THEME.radii.surface,
    backgroundColor: surface.status.blockedSoft,
  },
  dangerText: {
    ...THEME.typography.body,
    color: surface.ink,
  },
  error: {
    ...THEME.typography.body,
    marginTop: THEME.spacing.md,
    color: surface.status.blocked,
    fontWeight: "600",
  },
});
