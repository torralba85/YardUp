import { useId, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Defs, Path, Pattern, Polygon, Rect, Text as SvgText } from "react-native-svg";
import type { AnyParcel } from "../lib/parcel/feasibility-presentation";
import { buildParcelPlanModel } from "../lib/parcel/plan-geometry";
import type { ADUConfig, Pose2D } from "../lib/shared-core";
import { THEME } from "../lib/theme";
import { StatusPill } from "./StatusPill";

const chalk = THEME.surfaces.chalk;

export interface ParcelPlan2DProps {
  parcel: AnyParcel;
  config: ADUConfig;
  pose: Pose2D;
}

/**
 * Native 2D parcel plan view built with `react-native-svg`.
 *
 * Serves as the Phase 4 parcel visualization and the permanent accessible
 * fallback when 3D Studio (Phase 5) is unavailable. Geometry is derived from
 * `buildSceneModel` and `buildSetbackEnvelope` via `buildParcelPlanModel`.
 */
export function ParcelPlan2D({ parcel, config, pose }: ParcelPlan2DProps) {
  const rawId = useId();
  const gridPatternId = `lot-grid-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const plan = useMemo(
    () => buildParcelPlanModel(parcel, config, pose),
    [parcel, config, pose],
  );

  if (!plan.valid) {
    return (
      <View style={styles.fallbackCard}>
        <Text style={styles.fallbackTitle}>2D Lot Plan Unavailable</Text>
        <Text style={styles.fallbackBody}>{plan.reason}</Text>
      </View>
    );
  }

  const aduStroke =
    plan.placementStatus === "fits"
      ? chalk.status.eligible
      : plan.placementStatus === "blocked" || plan.placementStatus === "invalid"
        ? chalk.status.blocked
        : chalk.status.review;
  const planPillStatus =
    plan.placementStatus === "fits"
      ? "clear"
      : plan.placementStatus === "blocked" || plan.placementStatus === "invalid"
        ? "blocked"
        : "review";
  const planPillLabel =
    plan.placementStatus === "fits"
      ? "Fits lot"
      : plan.placementStatus === "blocked" || plan.placementStatus === "invalid"
        ? "Conflict"
        : "Check fit";

  return (
    <View style={styles.frame}>
      <View style={styles.headerRow}>
        <View style={styles.headerMeta}>
          <Text style={styles.eyebrow}>ILLUSTRATIVE 2D CONCEPT</Text>
          <Text style={styles.dimensions}>
            {Math.round(parcel.lotWidth)} × {Math.round(parcel.lotLength)} ft
          </Text>
        </View>
        <StatusPill status={planPillStatus} label={planPillLabel} />
      </View>

      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={plan.accessibilityLabel}
        style={styles.canvasWrap}
      >
        <Svg
          width="100%"
          height="100%"
          viewBox={plan.viewBox}
          preserveAspectRatio="xMidYMid meet"
        >
          <Defs>
            <Pattern
              id={gridPatternId}
              width={plan.gridStep}
              height={plan.gridStep}
              patternUnits="userSpaceOnUse"
            >
              <Path
                d={`M${plan.gridStep} 0 H0 V${plan.gridStep}`}
                fill="none"
                stroke={chalk.ink}
                strokeOpacity={0.08}
                strokeWidth={plan.strokeWidth * 0.35}
              />
            </Pattern>
          </Defs>

          <Rect
            x={plan.lotRect.x}
            y={plan.lotRect.y}
            width={plan.lotRect.width}
            height={plan.lotRect.height}
            fill={`url(#${gridPatternId})`}
            stroke={chalk.ink}
            strokeWidth={plan.strokeWidth}
          />

          {plan.envelopePoints ? (
            <Polygon
              points={plan.envelopePoints}
              fill="none"
              stroke={chalk.muted}
              strokeWidth={plan.strokeWidth * 0.8}
              strokeDasharray="2.5 1.5"
            />
          ) : null}

          {plan.existingHousePoints ? (
            <Polygon
              points={plan.existingHousePoints}
              fill={chalk.surface}
              stroke={chalk.ink}
              strokeWidth={plan.strokeWidth}
            />
          ) : null}

          {plan.aduPoints ? (
            <Polygon
              points={plan.aduPoints}
              fill={chalk.accentFill}
              fillOpacity={0.85}
              stroke={aduStroke}
              strokeWidth={plan.strokeWidth * 1.45}
            />
          ) : null}

          <SvgText
            x={plan.depthLabel.x}
            y={plan.depthLabel.y}
            fontSize={plan.labelFontSize}
            textAnchor="middle"
            fill={chalk.muted}
            fontWeight="600"
          >
            {plan.depthLabel.text}
          </SvgText>

          <SvgText
            x={plan.frontLabel.x}
            y={plan.frontLabel.y}
            fontSize={plan.labelFontSize}
            textAnchor="middle"
            fill={chalk.ink}
            fontWeight="600"
          >
            {plan.frontLabel.text}
          </SvgText>
        </Svg>
      </View>

      <View style={styles.legendRow}>
        <LegendItem swatchColor={chalk.accentFill} swatchBorder={aduStroke} label="Backyard home" />
        {plan.existingHousePoints ? (
          <LegendItem swatchColor={chalk.surface} swatchBorder={chalk.ink} label="Existing home" />
        ) : (
          <LegendItem swatchColor={chalk.ground} swatchBorder={chalk.muted} label="Existing home unknown" dashed />
        )}
        {plan.envelopePoints ? (
          <LegendItem swatchColor="transparent" swatchBorder={chalk.muted} label="Setback line" dashed />
        ) : null}
      </View>

      <Text style={styles.caption}>
        <Text style={styles.captionStrong}>{plan.placementTitle}. </Text>
        {plan.placementDetail}
      </Text>
    </View>
  );
}

function LegendItem({
  swatchColor,
  swatchBorder,
  label,
  dashed = false,
}: {
  swatchColor: string;
  swatchBorder: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <View style={styles.legendItem}>
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={[
          styles.swatch,
          {
            backgroundColor: swatchColor,
            borderColor: swatchBorder,
            borderStyle: dashed ? "dashed" : "solid",
          },
        ]}
      />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    ...THEME.elevation.paperFrame,
    padding: THEME.spacing.md,
    gap: THEME.spacing.sm,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: THEME.spacing.sm,
  },
  headerMeta: {
    gap: 2,
  },
  eyebrow: {
    ...THEME.typography.label,
    color: chalk.muted,
    textTransform: "uppercase",
  },
  dimensions: {
    ...THEME.typography.micro,
    color: chalk.ink,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  canvasWrap: {
    width: "100%",
    aspectRatio: 1.15,
    backgroundColor: chalk.ground,
    borderWidth: 1,
    borderColor: chalk.line,
    padding: THEME.spacing.xs,
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.md,
    paddingTop: THEME.spacing.xs,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: THEME.spacing.xs,
  },
  swatch: {
    width: 12,
    height: 12,
    borderWidth: 1.5,
    borderRadius: THEME.radii.surface,
  },
  legendText: {
    ...THEME.typography.micro,
    color: chalk.muted,
  },
  caption: {
    ...THEME.typography.micro,
    color: chalk.muted,
  },
  captionStrong: {
    color: chalk.ink,
    fontWeight: "600",
  },
  fallbackCard: {
    ...THEME.elevation.paperFrame,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.xs,
  },
  fallbackTitle: {
    ...THEME.typography.title,
    color: chalk.ink,
  },
  fallbackBody: {
    ...THEME.typography.body,
    color: chalk.muted,
  },
});
