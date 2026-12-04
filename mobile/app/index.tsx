import { router } from "expo-router";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { AddressSearchBar } from "../components/AddressSearchBar";
import { Button } from "../components/Button";
import { StateCard } from "../components/StateCard";
import { StatusPill } from "../components/StatusPill";
import { useAuth } from "../lib/auth/AuthProvider";
import { useParcel } from "../lib/parcel/ParcelProvider";
import { parcelPresets, type ParcelPreset } from "../lib/shared-core";
import { THEME } from "../lib/theme";

const surface = THEME.surfaces.chalk;

export default function Home() {
  const insets = useSafeAreaInsets();
  const { status, profile } = useAuth();
  const {
    parcel,
    viewModel,
    loading,
    error,
    errorKind,
    errorRetryable,
    geocodedFallback,
    guestLookupsRemaining,
    authRequired,
    api,
    searchAddress,
    retryLastLookup,
    applyEstimatedFallback,
    selectPreset,
  } = useParcel();

  const signedIn = status === "signed-in";

  const handleSubmitAddress = async (query: string, placeId?: string) => {
    const ok = await searchAddress(query, placeId);
    if (ok) {
      router.push("/parcel");
    }
  };

  const handleRetry = async () => {
    const ok = await retryLastLookup();
    if (ok) {
      router.push("/parcel");
    }
  };

  const handleUseEstimated = () => {
    if (applyEstimatedFallback()) {
      router.push("/parcel");
    }
  };

  const handleSelectPreset = (preset: ParcelPreset) => {
    selectPreset(preset);
    router.push("/parcel");
  };

  const verdictStatus =
    viewModel?.summary.verdict === "Likely Feasible"
      ? "clear"
      : viewModel?.summary.verdict === "Unlikely"
        ? "blocked"
        : "review";

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: THEME.spacing.section + insets.bottom },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
        <View style={styles.topBar}>
          <View style={styles.brandBlock}>
            <Text style={styles.kicker}>A LOT MORE</Text>
            <Text accessibilityRole="header" style={styles.title}>
              LotFoundry
            </Text>
          </View>
          <Button
            label={signedIn ? "Account" : "Sign in"}
            variant="secondary"
            disabled={status === "loading"}
            accessibilityHint={
              signedIn
                ? "Opens your account settings."
                : "Sign in with Google to check more addresses and get address autocomplete."
            }
            onPress={() => router.push(signedIn ? "/account" : "/sign-in")}
            style={styles.accountButton}
          />
        </View>

        {signedIn && profile?.displayName ? (
          <Text style={styles.welcomeNote}>Signed in as {profile.displayName}.</Text>
        ) : null}

        <View style={styles.heroCard}>
          <Text accessibilityRole="header" style={styles.heroTitle}>
            Check your lot for an ADU
          </Text>
          <Text style={styles.heroSubtitle}>
            See what kind of backyard home fits your parcel, including modeled setbacks,
            wildfire zone checks, and early planning numbers.
          </Text>
          <AddressSearchBar
            api={api}
            signedIn={signedIn}
            loading={loading}
            guestLookupsRemaining={guestLookupsRemaining}
            onSubmitAddress={(query, placeId) => void handleSubmitAddress(query, placeId)}
          />
        </View>

        {authRequired ? (
          <StateCard
            eyebrow="Free checks used"
            title="Sign in to check another address"
            body={
              error ??
              "Create a free account with Google to check more addresses and get address autocomplete."
            }
            tone="review"
            primaryAction={{
              label: "Sign in with Google",
              onPress: () => router.push("/sign-in"),
            }}
            secondaryAction={{
              label: "Explore a sample lot",
              onPress: () => handleSelectPreset(parcelPresets[0]),
            }}
          />
        ) : error ? (
          <StateCard
            eyebrow={
              errorKind === "offline"
                ? "Offline"
                : errorKind === "rate-limited"
                  ? "Service busy"
                  : errorKind === "not-found"
                    ? "Address not found"
                    : "Lookup unavailable"
            }
            title={
              errorKind === "offline"
                ? "No internet connection"
                : geocodedFallback
                  ? "Parcel record unavailable"
                  : "Could not complete parcel check"
            }
            body={error}
            tone={errorKind === "not-found" ? "review" : "blocked"}
            primaryAction={
              errorRetryable
                ? {
                    label: "Try again",
                    onPress: () => void handleRetry(),
                  }
                : geocodedFallback
                  ? {
                      label: "Preview estimated lot",
                      onPress: handleUseEstimated,
                    }
                  : undefined
            }
            secondaryAction={
              geocodedFallback && errorRetryable
                ? {
                    label: "Preview estimated lot",
                    accessibilityHint:
                      "Opens an early planning estimate using typical lot dimensions for this location.",
                    onPress: handleUseEstimated,
                  }
                : {
                    label: "Explore a sample lot",
                    onPress: () => handleSelectPreset(parcelPresets[0]),
                  }
            }
          />
        ) : null}

        {parcel && viewModel ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open current check for ${parcel.address}, ${viewModel.summary.verdict}`}
            accessibilityHint="Returns to the feasibility result for this property."
            onPress={() => router.push("/parcel")}
            style={({ pressed }) => [styles.resumeCard, pressed && styles.rowPressed]}
          >
            <View style={styles.resumeHeader}>
              <Text style={styles.sectionKicker}>CURRENT CHECK</Text>
              <StatusPill status={verdictStatus} label={viewModel.summary.verdict} />
            </View>
            <Text style={styles.resumeAddress}>{parcel.address}</Text>
            <Text style={styles.resumeMeta}>
              {parcel.city} · {parcel.lotArea.toLocaleString()} sq ft lot ·{" "}
              {viewModel.rentRangeLabel}/mo est.
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.presetsSection}>
          <Text style={styles.sectionKicker}>SAMPLE LOTS</Text>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Explore how backyard homes fit
          </Text>
          <Text style={styles.sectionBody}>
            Sample lots work offline and show modeled setbacks, 2D lot plans, and
            planning ranges without using a free address check.
          </Text>
          <View style={styles.presetList}>
            {parcelPresets.map((preset, index) => (
              <Pressable
                key={preset.id}
                accessibilityRole="button"
                accessibilityLabel={`${preset.name}, ${preset.city}, ${preset.lotArea.toLocaleString()} square feet`}
                accessibilityHint="Opens the feasibility result and 2D lot plan for this sample lot."
                onPress={() => handleSelectPreset(preset)}
                style={({ pressed }) => [
                  styles.presetRow,
                  index > 0 && styles.presetDivider,
                  pressed && styles.rowPressed,
                ]}
              >
                <View style={styles.presetText}>
                  <Text style={styles.presetName}>{preset.name}</Text>
                  <Text style={styles.presetMeta}>
                    {preset.city} · {preset.lotArea.toLocaleString()} sq ft ({preset.lotWidth} ×{" "}
                    {preset.lotLength} ft)
                  </Text>
                </View>
                <Text aria-hidden style={styles.chevron}>
                  →
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: surface.ground,
  },
  flex: {
    flex: 1,
  },
  content: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.lg,
    paddingBottom: THEME.spacing.section,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: THEME.spacing.md,
  },
  brandBlock: {
    flex: 1,
    minWidth: 0,
  },
  kicker: {
    ...THEME.typography.label,
    color: surface.accentText,
  },
  title: {
    ...THEME.typography.display,
    color: surface.ink,
  },
  accountButton: {
    paddingHorizontal: THEME.spacing.md,
  },
  welcomeNote: {
    ...THEME.typography.micro,
    color: surface.muted,
    marginTop: -THEME.spacing.sm,
  },
  heroCard: {
    ...THEME.elevation.paperFrame,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  heroTitle: {
    ...THEME.typography.heading,
    color: surface.ink,
  },
  heroSubtitle: {
    ...THEME.typography.body,
    color: surface.muted,
  },
  resumeCard: {
    ...THEME.elevation.paperFrame,
    padding: THEME.spacing.md,
    gap: THEME.spacing.xs,
    minHeight: THEME.minTouchTargetDp,
  },
  resumeHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: THEME.spacing.xs,
  },
  resumeAddress: {
    ...THEME.typography.title,
    color: surface.ink,
  },
  resumeMeta: {
    ...THEME.typography.micro,
    color: surface.muted,
    fontVariant: ["tabular-nums"],
  },
  presetsSection: {
    gap: THEME.spacing.sm,
  },
  sectionKicker: {
    ...THEME.typography.label,
    color: surface.muted,
    textTransform: "uppercase",
  },
  sectionTitle: {
    ...THEME.typography.title,
    color: surface.ink,
  },
  sectionBody: {
    ...THEME.typography.body,
    color: surface.muted,
  },
  presetList: {
    ...THEME.elevation.paperFrame,
    marginTop: THEME.spacing.xs,
  },
  presetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.md,
    minHeight: THEME.minTouchTargetDp,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.md,
  },
  presetDivider: {
    borderTopWidth: 1,
    borderTopColor: surface.line,
  },
  rowPressed: {
    backgroundColor: surface.surface,
  },
  presetText: {
    flex: 1,
    gap: 2,
  },
  presetName: {
    ...THEME.typography.body,
    fontWeight: "600",
    color: surface.ink,
  },
  presetMeta: {
    ...THEME.typography.micro,
    color: surface.muted,
    fontVariant: ["tabular-nums"],
  },
  chevron: {
    ...THEME.typography.title,
    color: surface.accentText,
  },
});
