import {
  aduSetbackNote,
  aduSetbacks,
  calculateFeasibility,
  discloseFeasibility,
  fireZoneLabel,
  parcelConfidence,
  parcelDataNotice,
  parcelFireHazard,
  scenePlacement,
  summarizeFeasibility,
  type ADUConfig,
  type EstimatedParcel,
  type FeasibilityResult,
  type FeasibilitySummary,
  type FinancialAssumptions,
  type LiveParcelData,
  type ParcelPreset,
  type PlacementResult,
  type Pose2D,
} from "../shared-core";

export type AnyParcel = LiveParcelData | ParcelPreset | EstimatedParcel;
export type ParcelMode = "empty" | "preset" | "estimated" | "live";
export type PresentationStatus = "clear" | "review" | "blocked" | "info";

export interface FireHazardSummary {
  status: PresentationStatus;
  badge: string;
  label: string;
  detail: string;
}

export interface PermitAuthoritySummary {
  status: PresentationStatus;
  badge: string;
  title: string;
  detail: string;
}

export interface SetbackSummary {
  front: number;
  rear: number;
  side: number;
  note: string | null;
  estimated: boolean;
}

export interface ParcelFeasibilityViewModel {
  parcel: AnyParcel;
  result: FeasibilityResult;
  summary: FeasibilitySummary;
  pose: Pose2D;
  placement: PlacementResult;
  confidence: ReturnType<typeof parcelConfidence>;
  dataNotice: string | null;
  rentRangeLabel: string;
  rentBasisLabel: string;
  disclosureText: string;
  setbacks: SetbackSummary;
  fireHazard: FireHazardSummary;
  permitAuthority: PermitAuthoritySummary;
}

/**
 * Guardrail enforcement: never name data vendors or datasets in the UI
 * (task-list §3). Keeps every factual caveat intact while substituting
 * neutral homeowner-facing descriptions.
 */
const VENDOR_REPLACEMENTS: [RegExp, string][] = [
  [/\bATTOM\b/gi, "Public property records"],
  [/\bRegrid\b/gi, "Public parcel records"],
  [/\bArcGIS\b/gi, "County parcel maps"],
  [/\bCAL\s*FIRE\b/gi, "State wildfire maps"],
  [/\bRealie\b/gi, "County assessor records"],
  [/\bNominatim\b/gi, "Address lookup"],
  [/\bOpenStreetMap\b/gi, "Public map records"],
  [/\bHUD\s+FY\d{4}\s+FMR\b/gi, "Local fair-market rent benchmark"],
  // The shared rent basis reads "HUD fair market rent · <area> · <beds>".
  [/\bHUD\s+fair\s+market\s+rent\b/gi, "Fair market rent benchmark"],
  [/\bHUD\b/gi, "Published housing benchmark"],
  [/\bCensus\s+Bureau\b/gi, "Municipal boundary records"],
  [/\bFEMA\/ORNL\s+USA\s+Structures\b/gi, "Public building footprints"],
  [/\bGoogle\s+Maps\s+Platform\b/gi, "Address lookup"],
];

export function sanitizeUserCopy(text: string): string {
  let cleaned = text;
  for (const [pattern, replacement] of VENDOR_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  return cleaned.replace(/\s{2,}/g, " ").trim();
}

export function describeFireHazard(parcel: AnyParcel): FireHazardSummary {
  const hazard = parcelFireHazard(parcel);
  if (!hazard || hazard.zone === "unknown") {
    return {
      status: "review",
      badge: "Not checked",
      label: "Wildfire zone not confirmed",
      detail:
        "Fire hazard maps did not confirm this lot. Check local wildfire hazard maps before permitting a backyard home.",
    };
  }

  if (hazard.zone === "none") {
    return {
      status: "clear",
      badge: "Clear",
      label: "Not in a mapped fire hazard zone",
      detail:
        "Checked hazard maps did not place this lot inside a mapped wildfire severity zone. Confirm local fire code rules before building.",
    };
  }

  const label = fireZoneLabel(hazard.zone) ?? "Mapped";
  const area =
    hazard.responsibility === "SRA"
      ? "State Responsibility Area"
      : hazard.responsibility === "LRA"
        ? "Local Responsibility Area"
        : null;

  // A mapped fire zone adds requirements; it does not block a backyard home, so it is
  // a review item. Setbacks stay with the shared setback rule (the Setbacks card), not
  // a blanket figure here that could contradict it.
  if (hazard.zone === "very-high" || hazard.zone === "high") {
    return {
      status: "review",
      badge: `${label} fire zone`,
      label: `${label} Fire Hazard Severity Zone`,
      detail: `${area ? `${area}. ` : ""}Expect ignition-resistant exterior materials, defensible space and fire access review. Confirm local fire rules with the building department.`,
    };
  }

  return {
    status: "review",
    badge: `${label} fire zone`,
    label: `${label} Fire Hazard Severity Zone`,
    detail: `${area ? `${area}. ` : ""}Confirm wildfire building material and access standards with the local building department.`,
  };
}

export function describePermitAuthority(parcel: AnyParcel): PermitAuthoritySummary {
  const authority =
    "permitAuthority" in parcel ? parcel.permitAuthority : undefined;

  if (!authority) {
    return {
      status: "review",
      badge: "Verify locally",
      title: "Permitting jurisdiction not confirmed",
      detail:
        "Confirm whether an incorporated city or the county planning department issues permits for this lot.",
    };
  }

  const basisNote =
    authority.basis === "parcel-record"
      ? "Matched from the parcel's published jurisdiction record."
      : "Estimated from municipal boundary lines — confirm if the lot sits near a city border.";

  if (authority.kind === "city") {
    return {
      status: "clear",
      badge: "City",
      title: `City of ${authority.name}`,
      detail: `${basisNote} Submit backyard home permit plans to the city building department.`,
    };
  }

  const community = authority.community ? ` (${authority.community})` : "";
  return {
    status: "review",
    badge: "County",
    title: `Unincorporated ${authority.name} County${community}`,
    detail: `County land — even if the mailing address lists a nearby city. ${basisNote}`,
  };
}

export function describeSetbacks(
  parcel: AnyParcel,
  config: ADUConfig,
): SetbackSummary {
  const setbacks = aduSetbacks(parcel, config);
  const note = aduSetbackNote(setbacks.rule);
  const confidence = parcelConfidence(parcel);
  return {
    front: setbacks.front,
    rear: setbacks.rear,
    side: setbacks.side,
    note: note ? sanitizeUserCopy(note) : null,
    estimated: confidence.regulationsEstimated,
  };
}

export function isPresetParcel(parcel: AnyParcel): parcel is ParcelPreset {
  return "expectedRent" in parcel && !("source" in parcel);
}

export function isEstimatedParcel(parcel: AnyParcel): parcel is EstimatedParcel {
  return "source" in parcel && parcel.source === "estimated";
}

export function buildParcelFeasibilityViewModel(
  parcel: AnyParcel,
  config: ADUConfig,
  assumptions: FinancialAssumptions,
): ParcelFeasibilityViewModel {
  const pose = scenePlacement.getDefaultAduPose(parcel, config);
  const placement = scenePlacement.getScenePlacement(parcel, config, pose);
  const result = calculateFeasibility(parcel, config, assumptions);
  const summary = summarizeFeasibility(parcel, result, config, placement);
  const disclosure = discloseFeasibility(result, false);
  const confidence = parcelConfidence(parcel);
  const rawNotice = parcelDataNotice(parcel);

  // Locked disclosure, as on the web before a Certificate: the rent range only. Build
  // cost, net income and payback (the "Economics" rows) belong to the Certificate,
  // which the native app cannot sell until Play Billing lands (Phase 6). Those rows
  // are "info" status, so dropping them leaves the verdict and readiness unchanged.
  const sanitizedSummary: FeasibilitySummary = {
    ...summary,
    constraints: summary.constraints
      .filter((item) => item.group !== "Economics")
      .map((item) => ({
        ...item,
        detail: sanitizeUserCopy(item.detail),
      })),
  };

  return {
    parcel,
    result,
    summary: sanitizedSummary,
    pose,
    placement,
    confidence,
    dataNotice: rawNotice ? sanitizeUserCopy(rawNotice) : null,
    rentRangeLabel: disclosure.rentLabel,
    rentBasisLabel: sanitizeUserCopy(result.rentBasis || "Modeled estimate"),
    disclosureText:
      "Early planning estimates for a backyard home, not permit approval, a property survey, or guaranteed rental income. Verify parcel lines, setbacks, fire maps, utilities, and fees locally.",
    setbacks: describeSetbacks(parcel, config),
    fireHazard: describeFireHazard(parcel),
    permitAuthority: describePermitAuthority(parcel),
  };
}
