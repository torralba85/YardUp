import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "../components/Button";
import { ParcelPlan2D } from "../components/ParcelPlan2D";
import { StateCard } from "../components/StateCard";
import { StatusPill } from "../components/StatusPill";
import { useAuth } from "../lib/auth/AuthProvider";
import { useParcel } from "../lib/parcel/ParcelProvider";
import {
  isEstimatedParcel,
  isPresetParcel,
  type PresentationStatus,
} from "../lib/parcel/feasibility-presentation";
import {
  footprintOptions,
  type ConstraintGroup,
  type ConstraintItem,
  type RentScenario,
} from "../lib/shared-core";
import { THEME } from "../lib/theme";

const surface = THEME.surfaces.chalk;

// "Economics" is Certificate-only and filtered out in the view model.
const GROUP_ORDER: ConstraintGroup[] = [
  "Zoning & setbacks",
  "Site & utilities",
];

const RENT_SCENARIOS: { value: RentScenario; label: string }[] = [
  { value: "conservative", label: "Conservative" },
  { value: "market", label: "Market" },
  { value: "optimistic", label: "Optimistic" },
];

function verdictStatusFor(verdict: "Likely Feasible" | "Needs Review" | "Unlikely"): PresentationStatus {
  if (verdict === "Likely Feasible") return "clear";
  if (verdict === "Unlikely") return "blocked";
  return "review";
}

function verdictAccentColor(verdict: "Likely Feasible" | "Needs Review" | "Unlikely"): string {
  if (verdict === "Likely Feasible") return surface.status.eligible;
  if (verdict === "Unlikely") return surface.status.blocked;
  return surface.status.review;
}

export default function ParcelResultScreen() {
  const insets = useSafeAreaInsets();
  const { status: authStatus } = useAuth();
  const {
    parcel,
    parcelMode,
    viewModel,
    aduConfig,
    assumptions,
    setAduConfig,
    setAssumptions,
  } = useParcel();

  const signedIn = authStatus === "signed-in";

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  if (!parcel || !viewModel) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.emptyWrap}>
          <StateCard
            eyebrow="No parcel selected"
            title="Check an address first"
            body="Enter a street address or pick a sample lot to see modeled setbacks, wildfire zone checks, and a 2D backyard home plan."
            primaryAction={{
              label: "Go to address search",
              onPress: () => router.replace("/"),
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  // `/api/parcel` answers 200 with `source: "fallback"` (typical dimensions) when no
  // official parcel matched; that is an estimate, not a live parcel record.
  const unmatchedLot = "source" in parcel && parcel.source === "fallback";
  const modeLabel =
    parcelMode === "estimated" || isEstimatedParcel(parcel) || unmatchedLot
      ? "ESTIMATED PARCEL"
      : parcelMode === "preset" || isPresetParcel(parcel)
        ? "SAMPLE LOT"
        : "LIVE PARCEL";

  const verdictStatus = verdictStatusFor(viewModel.summary.verdict);
  const verdictStripe = verdictAccentColor(viewModel.summary.verdict);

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
            accessibilityLabel="Back to address search"
            onPress={handleBack}
            style={({ pressed }) => [styles.navButton, pressed && styles.navButtonPressed]}
          >
            <Text style={styles.navButtonText}>← Search</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={signedIn ? "Open account" : "Sign in"}
            onPress={() => router.push(signedIn ? "/account" : "/sign-in")}
            style={({ pressed }) => [styles.navButton, pressed && styles.navButtonPressed]}
          >
            <Text style={styles.navButtonText}>{signedIn ? "Account" : "Sign in"}</Text>
          </Pressable>
        </View>

        <View style={styles.headerBlock}>
          <Text style={styles.kicker}>{modeLabel}</Text>
          <Text accessibilityRole="header" style={styles.addressTitle}>
            {parcel.address}
          </Text>
          <Text style={styles.addressMeta}>
            {parcel.city} · {parcel.lotArea.toLocaleString()} sq ft lot
            {viewModel.confidence.physicalEstimated ? " (assumed)" : ""}
          </Text>
        </View>

        {viewModel.dataNotice ? (
          <View
            accessibilityRole="text"
            accessibilityLiveRegion="polite"
            style={styles.noticeBanner}
          >
            <Text style={styles.noticeKicker}>! DATA NOTE</Text>
            <Text style={styles.noticeText}>{viewModel.dataNotice}</Text>
          </View>
        ) : null}

        <View
          accessibilityLiveRegion="polite"
          style={[styles.verdictCard, { borderLeftColor: verdictStripe }]}
        >
          <View style={styles.verdictTop}>
            <StatusPill status={verdictStatus} label={viewModel.summary.verdict} />
            <Text style={styles.readinessText}>
              Readiness {viewModel.summary.readiness}/100
            </Text>
          </View>
          <Text style={styles.reviewNote}>{viewModel.summary.reviewNote}</Text>

          <View style={styles.metricsGrid}>
            <View style={styles.metricCell}>
              <Text style={styles.metricLabel}>Est. monthly rent</Text>
              <Text style={styles.metricValue}>{viewModel.rentRangeLabel}</Text>
              <Text style={styles.metricSub}>per month</Text>
            </View>
            <View style={styles.metricCell}>
              <Text style={styles.metricLabel}>Buildable envelope</Text>
              <Text style={styles.metricValue}>
                {viewModel.summary.buildableSqft.toLocaleString()} sf
              </Text>
              <Text style={styles.metricSub}>after modeled setbacks</Text>
            </View>
          </View>
        </View>

        <View style={styles.selectorSection}>
          <Text style={styles.sectionKicker}>PROPOSED BACKYARD HOME SIZE</Text>
          <View
            style={styles.segmentGrid}
            accessibilityRole="radiogroup"
            accessibilityLabel="Proposed backyard home size"
          >
            {footprintOptions.map((opt) => {
              const selected = aduConfig.footprint === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  accessibilityLabel={`${opt.label}, ${opt.summary}`}
                  onPress={() =>
                    setAduConfig({
                      ...aduConfig,
                      footprint: opt.value,
                      width: opt.width,
                      length: opt.length,
                    })
                  }
                  style={({ pressed }) => [
                    styles.segmentButton,
                    selected && styles.segmentButtonSelected,
                    pressed && !selected && styles.segmentButtonPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentTitle,
                      selected && styles.segmentTitleSelected,
                    ]}
                  >
                    {opt.label}
                  </Text>
                  <Text
                    style={[
                      styles.segmentSub,
                      selected && styles.segmentSubSelected,
                    ]}
                  >
                    {opt.summary}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <ParcelPlan2D parcel={parcel} config={aduConfig} pose={viewModel.pose} />

        <View style={styles.infoStack}>
          <View style={styles.infoCard}>
            <View style={styles.cardHeaderRow}>
              <Text accessibilityRole="header" style={styles.cardTitle}>
                ADU Setbacks
              </Text>
              <StatusPill
                status={viewModel.setbacks.estimated ? "review" : "clear"}
                label={viewModel.setbacks.estimated ? "Assumed" : "Modeled"}
              />
            </View>
            <View style={styles.setbackMetrics}>
              <SetbackStat label="Front" feet={viewModel.setbacks.front} />
              <SetbackStat label="Side" feet={viewModel.setbacks.side} />
              <SetbackStat label="Rear" feet={viewModel.setbacks.rear} />
            </View>
            {viewModel.setbacks.note ? (
              <Text style={styles.cardBody}>{viewModel.setbacks.note}</Text>
            ) : null}
          </View>

          <View style={styles.infoCard}>
            <View style={styles.cardHeaderRow}>
              <Text accessibilityRole="header" style={styles.cardTitle}>
                Fire Hazard Zone
              </Text>
              <StatusPill
                status={viewModel.fireHazard.status}
                label={viewModel.fireHazard.badge}
              />
            </View>
            <Text style={styles.cardSubtitle}>{viewModel.fireHazard.label}</Text>
            <Text style={styles.cardBody}>{viewModel.fireHazard.detail}</Text>
          </View>

          <View style={styles.infoCard}>
            <View style={styles.cardHeaderRow}>
              <Text accessibilityRole="header" style={styles.cardTitle}>
                Permit Authority
              </Text>
              <StatusPill
                status={viewModel.permitAuthority.status}
                label={viewModel.permitAuthority.badge}
              />
            </View>
            <Text style={styles.cardSubtitle}>{viewModel.permitAuthority.title}</Text>
            <Text style={styles.cardBody}>{viewModel.permitAuthority.detail}</Text>
          </View>
        </View>

        <View style={styles.constraintsCard}>
          <Text style={styles.sectionKicker}>PROPERTY CONSTRAINTS</Text>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            What this lot allows
          </Text>
          {GROUP_ORDER.map((group) => {
            const rows = viewModel.summary.constraints.filter((c) => c.group === group);
            if (rows.length === 0) return null;
            return (
              <View key={group} style={styles.constraintGroup}>
                <Text style={styles.groupHeading}>{group}</Text>
                {rows.map((item) => (
                  <ConstraintRow key={item.id} item={item} />
                ))}
              </View>
            );
          })}
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionKicker}>RENT SCENARIO</Text>
          <View
            style={styles.scenarioRow}
            accessibilityRole="radiogroup"
            accessibilityLabel="Rent scenario"
          >
            {RENT_SCENARIOS.map((option) => {
              const selected = assumptions.rentScenario === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  accessibilityLabel={`${option.label} rent scenario`}
                  onPress={() =>
                    setAssumptions({ ...assumptions, rentScenario: option.value })
                  }
                  style={({ pressed }) => [
                    styles.scenarioButton,
                    selected && styles.segmentButtonSelected,
                    pressed && !selected && styles.segmentButtonPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.scenarioLabel,
                      selected && styles.segmentTitleSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.disclosureBasis}>{viewModel.rentBasisLabel}</Text>
          <Text style={styles.disclosureText}>{viewModel.disclosureText}</Text>
        </View>

        <View style={styles.footerActions}>
          {!signedIn ? (
            <Button
              label="Sign in to check more lots"
              variant="primary"
              onPress={() => router.push("/sign-in")}
            />
          ) : null}
          <Button
            label="Check another address"
            variant="secondary"
            onPress={handleBack}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SetbackStat({ label, feet }: { label: string; feet: number }) {
  return (
    <View style={styles.setbackStat}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.setbackValue}>{feet} ft</Text>
    </View>
  );
}

function ConstraintRow({ item }: { item: ConstraintItem }) {
  const statusLabel =
    item.status === "clear"
      ? "Clear"
      : item.status === "blocked"
        ? "Blocked"
        : item.status === "review"
          ? "Verify"
          : "Estimate";

  return (
    <View style={styles.constraintRow}>
      <View style={styles.constraintMain}>
        <Text style={styles.constraintLabel}>{item.label}</Text>
        <Text style={styles.constraintDetail}>{item.detail}</Text>
      </View>
      <View style={styles.constraintTrailing}>
        {item.value ? (
          <>
            <Text
              style={[
                styles.constraintValue,
                item.status === "blocked" && styles.constraintValueBlocked,
              ]}
            >
              {item.value}
            </Text>
            {item.status === "blocked" || item.status === "review" ? (
              <StatusPill status={item.status} label={statusLabel} />
            ) : null}
          </>
        ) : (
          <StatusPill status={item.status} label={statusLabel} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: surface.ground,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: "center",
    padding: THEME.spacing.lg,
  },
  content: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.lg,
    paddingBottom: THEME.spacing.section,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: THEME.spacing.sm,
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
  headerBlock: {
    gap: THEME.spacing.xs,
  },
  kicker: {
    ...THEME.typography.label,
    color: surface.accentText,
    textTransform: "uppercase",
  },
  addressTitle: {
    ...THEME.typography.heading,
    color: surface.ink,
  },
  addressMeta: {
    ...THEME.typography.body,
    color: surface.muted,
    fontVariant: ["tabular-nums"],
  },
  noticeBanner: {
    borderWidth: 1,
    borderColor: surface.status.review,
    borderRadius: THEME.radii.surface,
    backgroundColor: surface.status.reviewSoft,
    padding: THEME.spacing.md,
    gap: THEME.spacing.xs,
  },
  noticeKicker: {
    ...THEME.typography.label,
    color: surface.status.review,
    textTransform: "uppercase",
  },
  noticeText: {
    ...THEME.typography.micro,
    color: surface.status.review,
    lineHeight: 18,
  },
  verdictCard: {
    ...THEME.elevation.paperFrame,
    borderLeftWidth: 4,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  verdictTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  readinessText: {
    ...THEME.typography.label,
    color: surface.ink,
    fontVariant: ["tabular-nums"],
  },
  reviewNote: {
    ...THEME.typography.body,
    color: surface.muted,
  },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.md,
    borderTopWidth: 1,
    borderTopColor: surface.line,
    paddingTop: THEME.spacing.md,
  },
  metricCell: {
    minWidth: 120,
    flex: 1,
    gap: 2,
  },
  metricLabel: {
    ...THEME.typography.micro,
    color: surface.muted,
  },
  metricValue: {
    ...THEME.typography.metric,
    color: surface.money,
    fontVariant: ["tabular-nums"],
  },
  metricSub: {
    ...THEME.typography.micro,
    color: surface.muted,
  },
  selectorSection: {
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
  segmentGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  segmentButton: {
    flexGrow: 1,
    minWidth: "46%",
    minHeight: THEME.minTouchTargetDp,
    borderWidth: 1,
    borderColor: surface.muted,
    borderRadius: THEME.radii.control,
    backgroundColor: surface.paper,
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
    justifyContent: "center",
  },
  segmentButtonSelected: {
    backgroundColor: surface.ink,
    borderColor: surface.ink,
  },
  segmentButtonPressed: {
    backgroundColor: surface.surface,
  },
  segmentTitle: {
    ...THEME.typography.body,
    fontWeight: "600",
    color: surface.ink,
    fontVariant: ["tabular-nums"],
  },
  segmentTitleSelected: {
    color: THEME.surfaces.carbon.ink,
  },
  segmentSub: {
    ...THEME.typography.micro,
    color: surface.muted,
  },
  segmentSubSelected: {
    color: THEME.surfaces.carbon.muted,
  },
  infoStack: {
    gap: THEME.spacing.md,
  },
  infoCard: {
    ...THEME.elevation.paperFrame,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.sm,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  cardTitle: {
    ...THEME.typography.title,
    color: surface.ink,
  },
  cardSubtitle: {
    ...THEME.typography.body,
    fontWeight: "600",
    color: surface.ink,
  },
  cardBody: {
    ...THEME.typography.body,
    color: surface.muted,
  },
  setbackMetrics: {
    flexDirection: "row",
    gap: THEME.spacing.md,
    paddingVertical: THEME.spacing.xs,
  },
  setbackStat: {
    flex: 1,
    borderWidth: 1,
    borderColor: surface.line,
    backgroundColor: surface.ground,
    padding: THEME.spacing.sm,
    gap: 2,
  },
  setbackValue: {
    ...THEME.typography.title,
    fontWeight: "600",
    color: surface.ink,
    fontVariant: ["tabular-nums"],
  },
  constraintsCard: {
    ...THEME.elevation.paperFrame,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.sm,
  },
  constraintGroup: {
    marginTop: THEME.spacing.sm,
  },
  groupHeading: {
    ...THEME.typography.label,
    color: surface.muted,
    textTransform: "uppercase",
    paddingBottom: THEME.spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: surface.line,
  },
  constraintRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: THEME.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: surface.line,
    paddingVertical: THEME.spacing.md,
  },
  constraintMain: {
    flex: 1,
    gap: 2,
  },
  constraintLabel: {
    ...THEME.typography.body,
    fontWeight: "600",
    color: surface.ink,
  },
  constraintDetail: {
    ...THEME.typography.micro,
    color: surface.muted,
    lineHeight: 18,
  },
  // Capped so a long value ("44% / 40% (assumed max)") wraps instead of squeezing the
  // label and detail into a one-word column.
  constraintTrailing: {
    alignItems: "flex-end",
    justifyContent: "center",
    gap: THEME.spacing.xs,
    flexShrink: 1,
    maxWidth: "45%",
  },
  constraintValue: {
    ...THEME.typography.body,
    fontWeight: "600",
    color: surface.money,
    fontVariant: ["tabular-nums"],
    textAlign: "right",
  },
  constraintValueBlocked: {
    color: surface.status.blocked,
  },
  scenarioRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  scenarioButton: {
    flexGrow: 1,
    minHeight: THEME.minTouchTargetDp,
    borderWidth: 1,
    borderColor: surface.muted,
    borderRadius: THEME.radii.control,
    backgroundColor: surface.paper,
    paddingHorizontal: THEME.spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  scenarioLabel: {
    ...THEME.typography.body,
    fontWeight: "600",
    color: surface.ink,
  },
  disclosureBasis: {
    ...THEME.typography.micro,
    color: surface.ink,
    fontWeight: "600",
    marginTop: THEME.spacing.xs,
  },
  disclosureText: {
    ...THEME.typography.micro,
    color: surface.muted,
    lineHeight: 18,
  },
  footerActions: {
    gap: THEME.spacing.sm,
  },
});
