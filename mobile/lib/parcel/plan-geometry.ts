import {
  aduSetbacks,
  buildSceneModel,
  buildSetbackEnvelope,
  finishColors,
  scenePlacement,
  type ADUConfig,
  type LocalPoint,
  type Pose2D,
} from "../shared-core";
import type { AnyParcel } from "./feasibility-presentation";

export interface ParcelPlanGeometry {
  valid: true;
  viewBox: string;
  lotRect: { x: number; y: number; width: number; height: number };
  envelopePoints: string | null;
  existingHousePoints: string | null;
  aduPoints: string | null;
  aduFill: string;
  placementStatus: "fits" | "review" | "blocked" | "invalid";
  placementTitle: string;
  placementDetail: string;
  frontLabel: { x: number; y: number; text: string };
  depthLabel: { x: number; y: number; text: string };
  strokeWidth: number;
  labelFontSize: number;
  gridStep: number;
  accessibilityLabel: string;
}

export interface InvalidParcelPlanGeometry {
  valid: false;
  reason: string;
}

export type ParcelPlanModel = ParcelPlanGeometry | InvalidParcelPlanGeometry;

/** Polygons under this area (sq ft) are drawn as nothing: e.g. setbacks that consume the lot. */
const MIN_POLYGON_AREA_SQFT = 1;

function polygonArea(corners: LocalPoint[]): number {
  let twiceArea = 0;
  for (let i = 0; i < corners.length; i += 1) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    twiceArea += a.x * b.z - b.x * a.z;
  }
  return Math.abs(twiceArea) / 2;
}

function pointsToSvgString(corners: LocalPoint[] | null | undefined): string | null {
  if (!corners || corners.length < 3) return null;
  if (corners.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.z))) return null;
  // A collapsed envelope (20 ft lot, 10 ft side setbacks) comes back as points on one
  // line; drawing it would label a "Setback line" around no buildable area.
  if (polygonArea(corners) < MIN_POLYGON_AREA_SQFT) return null;
  return corners.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join(" ");
}

/**
 * Pure geometry contract for the native 2D concept plan (`ParcelPlan2D`).
 *
 * Mirrors web `components/studio/ParcelPlan.tsx`: draws strictly from
 * `buildSceneModel`, `buildSetbackEnvelope`, and `getScenePlacement` so 2D and
 * Phase 5 3D always agree on lot bounds, setbacks, house footprint, and ADU
 * pose. An unknown existing house footprint yields `existingHousePoints: null`
 * rather than guessing a rectangle.
 */
export function buildParcelPlanModel(
  parcel: AnyParcel,
  config: ADUConfig,
  pose: Pose2D,
): ParcelPlanModel {
  if (
    !Number.isFinite(parcel.lotWidth) ||
    !Number.isFinite(parcel.lotLength) ||
    parcel.lotWidth <= 0 ||
    parcel.lotLength <= 0
  ) {
    return {
      valid: false,
      reason: "Parcel dimensions are unavailable for a 2D lot diagram.",
    };
  }

  const setbacks = aduSetbacks(parcel, config);
  const sceneParcel =
    "source" in parcel && parcel.source === "estimated"
      ? { ...parcel, source: "fallback" as const }
      : parcel;
  const model = buildSceneModel(sceneParcel, config, pose);
  const envelope = buildSetbackEnvelope(parcel.lotWidth, parcel.lotLength, setbacks);
  const placement = scenePlacement.getScenePlacement(parcel, config, pose);
  const feedback = scenePlacement.describePlacement(placement, parcel);

  const maxDim = Math.max(parcel.lotWidth, parcel.lotLength);
  const pad = Math.max(12, Math.round(maxDim * 0.14));
  const strokeWidth = Math.max(0.45, maxDim * 0.0055);
  const labelFontSize = Math.max(3, Math.min(8, maxDim * 0.038));
  const gridStep = maxDim > 180 ? 10 : 5;

  const viewMinX = -parcel.lotWidth / 2 - pad;
  const viewMinY = -parcel.lotLength / 2 - pad;
  const viewWidth = parcel.lotWidth + pad * 2;
  const viewHeight = parcel.lotLength + pad * 2;

  const existingHousePoints = pointsToSvgString(model.existingHouse.corners);
  const aduPoints = pointsToSvgString(model.adu.footprintCorners);
  const envelopePoints = pointsToSvgString(envelope);

  const lotDesc = `${Math.round(parcel.lotWidth)} by ${Math.round(parcel.lotLength)} foot lot`;
  const houseDesc = existingHousePoints
    ? "Existing home footprint shown."
    : "Existing home footprint unknown and not drawn.";
  const aduDesc = `Proposed ${config.width} by ${config.length} foot backyard home${pose.rotationDeg ? `, rotated ${pose.rotationDeg} degrees` : ""}.`;

  return {
    valid: true,
    viewBox: `${viewMinX.toFixed(1)} ${viewMinY.toFixed(1)} ${viewWidth.toFixed(1)} ${viewHeight.toFixed(1)}`,
    lotRect: {
      x: -parcel.lotWidth / 2,
      y: -parcel.lotLength / 2,
      width: parcel.lotWidth,
      height: parcel.lotLength,
    },
    envelopePoints,
    existingHousePoints,
    aduPoints,
    aduFill: finishColors[config.finish],
    placementStatus: placement.status,
    placementTitle: feedback.title,
    placementDetail: feedback.missingEvidenceNotice
      ? `${feedback.detail} ${feedback.missingEvidenceNotice}`
      : feedback.detail,
    frontLabel: {
      x: 0,
      y: parcel.lotLength / 2 + pad * 0.62,
      text: `FRONT · ${Math.round(parcel.lotWidth)} FT`,
    },
    depthLabel: {
      x: 0,
      y: -parcel.lotLength / 2 - pad * 0.28,
      text: `REAR · ${Math.round(parcel.lotLength)} FT DEEP`,
    },
    strokeWidth,
    labelFontSize,
    gridStep,
    accessibilityLabel: `2D lot plan for ${parcel.address}. ${lotDesc}. ${houseDesc} ${aduDesc} ${feedback.title}.`,
  };
}
