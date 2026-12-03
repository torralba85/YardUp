"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import {
  getParcelById,
  DEFAULT_PARCEL_ID,
  defaultParcelPreset,
  demoPresets,
  parcelPresets,
  type ADUConfig,
  type FinancialAssumptions,
} from "@/lib/feasibility";
import { formatNumber } from "@/lib/intl-format";
import { buildReportCsv, buildReportHtml, downloadBlob } from "@/lib/report";
import { AIRequestError, requestProjectBrief } from "@/lib/ai-api";
import type { AIProjectBriefResponse } from "@/lib/ai-types";
import {
  buildAIProjectBriefInput,
  createAIProjectBriefKey,
} from "@/lib/ai-project-brief";
import {
  isNonDefaultScenario,
  mergeScenarioPartial,
  parseScenarioParams,
  serializeScenarioParams,
} from "@/lib/scenario-url";
import { useRadioGroup } from "@/components/ui/useRadioGroup";
import {
  calculateScenarioFeasibility,
  createScenarioState,
  describePlanControls,
  evaluatePlanSizing,
  hydrationPose,
  isValidAduConfig,
  isValidFinancialAssumptions,
  isValidPose,
  resolveScenarioForLot,
  restoreScenario,
  scenarioReducer,
  type ProjectBriefState,
} from "@/lib/scenario";
import type { Pose2D } from "@/lib/scene-model";
import type { SavedScenario } from "@/lib/saved-scenarios";
import { useAuth } from "@/lib/auth-context";
import { AuthModal, type AuthModalCloseReason } from "@/components/auth/AuthModal";
import { connectionArea, getMatchedBuilders } from "@/lib/marketplace";
import {
  createConnectionRequest,
  fetchActiveBuilders,
} from "@/lib/marketplace-firestore";
import {
  fetchSavedScenarios,
  saveSavedScenario,
  deleteSavedScenario,
} from "@/lib/scenarios-firestore";
import { ParcelProvider, useParcel } from "@/lib/parcel-context";
import { takeIncomingAddress } from "@/lib/studio-handoff";
import { poseScopeForLot, poseScopeMatchesLot } from "@/lib/pose-scope";
import { certificateKey } from "@/lib/certificate-key";
import { CHECKOUT_CANCELLED, CHECKOUT_RETURN_PARAM } from "@/lib/checkout-return";
import { Select } from "@/components/ui/Field";
import ParcelDataNotice from "./studio/ParcelDataNotice";
import { useCertificateRecovery, type CertificateGrant } from "@/lib/certificate-recovery";
import { certificateSearchAddress } from "@/lib/purchased-certificates";
import StudioShell from "./studio/StudioShell";
import AerialView from "./studio/AerialView";
import AddressSearch, { type AddressSearchResult } from "./studio/AddressSearch";
import FeasibilityInspector from "./studio/FeasibilityInspector";
import ReportPreview from "./studio/ReportPreview";
import CertificatePanel from "./studio/CertificatePanel";
import EmailScenarioLinkCard from "./studio/EmailScenarioLinkCard";
import BuildersPanel from "./studio/BuildersPanel";
import BuilderLeadPanel, {
  type BuilderLeadDraft,
  type BuilderLeadSubmitInput,
  type BuilderLeadSubmitResult,
} from "./studio/BuilderLeadPanel";
import PermitGuidePanel from "./studio/PermitGuidePanel";
import InspirationGalleryPanel from "./studio/InspirationGalleryPanel";
import { PreapprovedPlansSection } from "./studio/PreapprovedPlansPanel";
import {
  normalizePlanReference,
  planScopeForLot,
} from "@/lib/preapproved-plans";
import { describePlacement } from "@/lib/scene-placement";
import BeforeAfterBoard from "./studio/BeforeAfterBoard";
import {
  configForInspirationItem,
  type InspirationItem,
} from "@/lib/inspiration-data";
import { useMediaQuery } from "@/lib/use-media-query";
import MobileHeader from "./studio/mobile/MobileHeader";
import MobileJourney from "./studio/mobile/journey/MobileJourney";
import FindStep from "./studio/mobile/journey/FindStep";
import ShapeStep, { MODEL_STAGE_ID } from "./studio/mobile/journey/ShapeStep";
import CheckStep from "./studio/mobile/journey/CheckStep";
import ActStep from "./studio/mobile/journey/ActStep";
import FineTuneDrawer from "./studio/mobile/journey/FineTuneDrawer";
import {
  deriveJourneySteps,
  prevJourneyStep,
  type MobileJourneyStep,
} from "@/lib/mobile-journey";
import { useJourneyHistory } from "@/lib/use-journey-history";
import { useBuilderMatches } from "@/lib/use-builder-matches";
// ── Redesign: guided-spine studio ───────────────────────────────────────────
import FeasibilityVerdictBand from "./studio/FeasibilityVerdictBand";
import ConstraintsPanel from "./studio/ConstraintsPanel";
import { Button } from "./ui/Button";
import StudioPreview from "./studio/StudioPreview";
import { discloseFeasibility } from "@/lib/feasibility-disclosure";
import { Skeleton } from "./ui/Skeleton";
import { STUDIO_STEPS, deriveStepStates, type StudioStep } from "@/lib/studio-steps";
import { AlertCircle, ArrowRight, ImageOff, RefreshCw, Search } from "lucide-react";
import { summarizeFeasibility } from "@/lib/feasibility-verdict";
import { hasCertificatePurchaseIntent } from "@/lib/certificate-purchase-intent";
import { hasAgentPassRedeemIntent } from "@/lib/agent-pass";
import {
  trackFeasibilityResultViewed,
  trackAduDesignCommitted,
  trackPreapprovedPlanSelected,
  trackScenarioSaved,
  trackReportOpened,
  trackBuilderConnectionSubmitted,
  trackPartnerReferralSubmitted,
  mapFeasibilityVerdict,
  mapParcelSource,
  getLotSizeBucket,
  getAduSqftBucket,
  getBuilderMatchBucket,
  extractStateCode,
  type AuthPromptSource,
} from "@/lib/analytics/events";
import {
  PARTNER_NETWORKS,
  availablePartnerNetwork,
  buildPartnerReferralHandoff,
  isPartnerPhoneVerificationEnabled,
} from "@/lib/partner-referrals";
import { createFirebasePhoneVerifier } from "@/lib/phone-verification-client";
import { PHONE_RECAPTCHA_CONTAINER_ID } from "@/components/studio/PhoneVerificationField";
import { submitPartnerReferral } from "@/lib/partner-referral-api";

import { getSplatSceneForParcel } from "@/lib/splat-registry";
import SplatCalibrationPanel from "./studio/SplatCalibrationPanel";
import type { SplatTransform } from "@/lib/splat-scene";
import type { SplatLayerStatus } from "./studio/GaussianSplatLayer";

/** The scene render modes users can switch between via {@link SceneViewToggle}. */
type SceneViewMode = "3d" | "scan" | "aerial" | "neighborhood" | "terrain";
const SCENE_VIEW_MODES: readonly SceneViewMode[] = ["3d", "scan", "aerial", "neighborhood", "terrain"];

function parseStepParam(raw: string | null): StudioStep | null {
  if (!raw) return null;
  return STUDIO_STEPS.find((step) => step.id === raw)?.id ?? null;
}

function parseViewModeParam(raw: string | null): SceneViewMode | null {
  if (!raw) return null;
  return (SCENE_VIEW_MODES as readonly string[]).includes(raw) ? (raw as SceneViewMode) : null;
}

const ParcelTerrainPreview = dynamic(() => import("./studio/ParcelTerrainPreview"), { ssr: false });

const CesiumNeighborhoodView = dynamic(() => import("./studio/CesiumNeighborhoodView"), {
  ssr: false,
});

const ParcelScene = dynamic(() => import("./ParcelScene"), {
  ssr: false,
  loading: () => (
    <div
      className="relative h-full min-h-[460px] overflow-hidden bg-lot-ink"
      aria-label="Loading parcel scene"
      role="status"
    >
      <div className="absolute inset-0 motion-safe:animate-pulse bg-lot-ink/40" />
      <div className="absolute left-5 bottom-5 right-5 flex flex-col gap-3">
        <Skeleton className="h-3 w-32 bg-lot-surface-dark" />
        <Skeleton className="h-2.5 w-56 bg-lot-line-dark" />
      </div>
    </div>
  ),
});

/**
 * Top-level studio orchestrator. Owns the active parcel/config/assumptions
 * state, keeps it in sync with the shareable URL ({@link parseScenarioParams} /
 * {@link serializeScenarioParams}), runs {@link calculateFeasibility} on every
 * change, and wires up reports, saved scenarios, and the connect-with-builders
 * flow. Renders the desktop {@link StudioShell} spine or the mobile studio shell.
 *
 * @param demoChosen - The visitor already picked the demo lot in the URL before
 *   the studio opened (the native app's onboarding), so the mobile journey
 *   starts at the Earn reveal instead of asking them to find a lot again.
 */
export default function FeasibilityStudio({ demoChosen = false, nativeShell = false, initialScenario }: { demoChosen?: boolean; nativeShell?: boolean; initialScenario?: SavedScenario } = {}) {
  const initialPreset = defaultParcelPreset;
  return (
    <ParcelProvider initialPreset={initialPreset}>
      <FeasibilityStudioInner demoChosen={demoChosen} nativeShell={nativeShell} initialScenario={initialScenario} />
    </ParcelProvider>
  );
}

function FeasibilityStudioInner({ demoChosen, nativeShell, initialScenario }: { demoChosen: boolean; nativeShell: boolean; initialScenario?: SavedScenario }) {
  const { user, checkoutUser, loading: authLoading, sendVerification, refreshProfile } = useAuth();
  // `refreshProfile` reloads the same User object in place, so re-render to read
  // its new `emailVerified` (the builder form unlocks a partner send on it).
  const [, rereadUser] = useReducer((n: number) => n + 1, 0);
  const checkEmailVerification = useCallback(async () => {
    await refreshProfile();
    rereadUser();
    return Boolean(user?.emailVerified);
  }, [refreshProfile, user]);
  // One verifier for the session; only built when the phone check is on.
  const phoneVerifier = useMemo(
    () => (isPartnerPhoneVerificationEnabled() ? createFirebasePhoneVerifier(PHONE_RECAPTCHA_CONTAINER_ID) : undefined),
    [],
  );
  const activeCheckoutUser = checkoutUser ?? user;
  const {
    parcel: liveParcel,
    parcelMode,
    parcelError,
    parcelLoading,
    targetAddress,
    isRealAddressFlow,
    retryLookup,
    selectionVersion,
    authRequired,
    clearAuthRequired,
    searchParcel,
    searchByAddress,
    resetToPreset,
    restoreLiveParcel,
  } = useParcel();
  const [scenarioState, dispatchScenario] = useReducer(scenarioReducer, undefined, createScenarioState);
  const [hydratedFromUrl, setHydratedFromUrl] = useState(false);
  const [pendingAddressQuery, setPendingAddressQuery] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  // Guided spine: one active step drives the whole desktop studio (replaces the
  // old activeNav + studioTab two-navigation matrix).
  const [activeStep, setActiveStep] = useState<StudioStep>(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.has("cert") || p.get("step") === "certificate" || hasCertificatePurchaseIntent() || hasAgentPassRedeemIntent()) {
        return "certificate";
      }
      const parsedStep = parseStepParam(p.get("step"));
      if (parsedStep) return parsedStep;
    }
    return "feasibility";
  });
  // Steps the visitor has opened, so the rail never shows a skipped step as
  // done. A lot is always loaded on desktop, so "lot" starts complete.
  const [visitedSteps, setVisitedSteps] = useState<ReadonlySet<StudioStep>>(
    () => new Set<StudioStep>(["lot", activeStep]),
  );
  if (!visitedSteps.has(activeStep)) {
    setVisitedSteps(new Set(Array.from(visitedSteps).concat(activeStep)));
  }
  // Focus target for the active step body — moved to on step change so keyboard
  // and screen-reader users land on the new content, not back at the rail.
  const stepBodyRef = useRef<HTMLDivElement | null>(null);
  // Bumped by the "Change address" action to focus the studio search.
  const [addressFocusSignal, setAddressFocusSignal] = useState(0);
  const [reportAutoFocus, setReportAutoFocus] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [deleteNotice, setDeleteNotice] = useState<string | null>(null);
  const [savingScenario, setSavingScenario] = useState(false);
  const [builderLeadOpen, setBuilderLeadOpen] = useState(false);
  const [savedScenarios, setSavedScenarios] = useState<SavedScenario[]>([]);
  const [authPrompt, setAuthPrompt] = useState<{
    open: boolean;
    source: AuthPromptSource;
    resumeSave: boolean;
  } | null>(null);

  const [generatedConcepts, setGeneratedConcepts] = useState<InspirationItem[]>([]);
  const [activeConcept, setActiveConcept] = useState<InspirationItem | null>(null);
  const [isBoardOpen, setIsBoardOpen] = useState(false);
  const [styleMatchKey, setStyleMatchKey] = useState(0);
  const [projectBriefState, setProjectBriefState] = useState<ProjectBriefState | null>(null);
  const projectBriefRequestRef = useRef<{
    key: string;
    id: symbol;
    promise: Promise<AIProjectBriefResponse>;
  } | null>(null);

  const handleGenerationComplete = (concept: {
    photoUrl: string;
    conceptUrl: string;
    styleName: string;
    matchPercentage: number;
    traits: string[];
  }) => {
    const newConcept: InspirationItem = {
      id: `style-match-${Date.now()}`,
      title: `Matched ${concept.styleName} Concept`,
      style: concept.styleName,
      sqft: 600,
      width: 20,
      length: 30,
      roof: "gable",
      finish: "lap",
      tags: ["style-matched", concept.styleName.toLowerCase()],
      summary: `A custom ADU concept style-matched to your home (${concept.matchPercentage}% match).`,
      budgetBand: "$250k - $400k",
      imagePath: concept.conceptUrl,
      isStyleMatched: true,
      photoUrl: concept.photoUrl,
      matchPercentage: concept.matchPercentage,
      traits: concept.traits,
      isAttached: false,
    };
    setGeneratedConcepts((prev) => [newConcept, ...prev]);
    setActiveConcept(newConcept);
    setIsBoardOpen(true);
  };

  const handleToggleAttach = (id: string) => {
    setGeneratedConcepts((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isAttached: !c.isAttached } : c))
    );
    setActiveConcept((prev) =>
      prev && prev.id === id ? { ...prev, isAttached: !prev.isAttached } : prev
    );
  };

  const handleRecast = () => {
    setIsBoardOpen(false);
    setStyleMatchKey((prev) => prev + 1);
  };

  const handleDeleteConcept = (id: string) => {
    setGeneratedConcepts((prev) => prev.filter((c) => c.id !== id));
    if (activeConcept?.id === id) {
      setActiveConcept(null);
      setIsBoardOpen(false);
    }
    setStyleMatchKey((prev) => prev + 1);
  };

  const handleViewComparison = (item: InspirationItem) => {
    setActiveConcept(item);
    setIsBoardOpen(true);
  };

  const activeStyleMatchConcept = useMemo(() => {
    if (activeConcept?.isStyleMatched) {
      return {
        styleName: activeConcept.style,
        matchPercentage: activeConcept.matchPercentage ?? 85,
        traits: activeConcept.traits ?? [],
        conceptUrl: activeConcept.imagePath,
        photoUrl: activeConcept.photoUrl,
      };
    }
    const matched = generatedConcepts.find((c) => c.isStyleMatched);
    if (matched) {
      return {
        styleName: matched.style,
        matchPercentage: matched.matchPercentage ?? 85,
        traits: matched.traits ?? [],
        conceptUrl: matched.imagePath,
        photoUrl: matched.photoUrl,
      };
    }
    return null;
  }, [activeConcept, generatedConcepts]);

  // Load saved scenarios only for authenticated users. Guests should never see
  // or persist prior address state.
  useEffect(() => {
    let cancelled = false;
    if (user) {
      fetchSavedScenarios(user.uid).then((scenarios) => {
        if (!cancelled) setSavedScenarios(scenarios);
      }).catch(() => {
        if (!cancelled) setSavedScenarios([]);
      });
    } else {
      Promise.resolve().then(() => {
        if (!cancelled) setSavedScenarios([]);
      });
    }
    return () => { cancelled = true; };
  }, [user]);

  const presetParcel = getParcelById(scenarioState.parcelId);
  // Context parcel covers both live (Regrid) and estimated (wizard) modes.
  const activeParcel = parcelMode === "preset" ? presetParcel : liveParcel;
  // The 3D scene renders the active parcel's rectangle, so a live address
  // search re-proportions the lot instead of keeping the demo preset's dims.
  // (Estimated wizard parcels borrow their base preset's dimensions, so they
  // render identically to before.)
  const sceneParcel = activeParcel;
  const sceneKey = parcelMode === "preset" ? scenarioState.parcelId : `${activeParcel.address}|${activeParcel.city}`;
  const activeScenario = useMemo(
    () => resolveScenarioForLot(scenarioState, sceneKey, activeParcel),
    [scenarioState, sceneKey, activeParcel],
  );
  const { parcelId, config, pose, assumptions, preapprovedPlan } = activeScenario;

  // Every preset pick goes through ParcelContext too: `select-preset` rewrites
  // the scenario's sceneKey, so dispatching it while the context still holds an
  // estimated or live lot would reset the pose and plan without switching lots.
  const switchToPreset = useCallback(
    (id: string) => {
      const preset = getParcelById(id);
      resetToPreset(preset);
      dispatchScenario({ type: "select-preset", parcel: preset });
    },
    [resetToPreset],
  );
  const setConfig = useCallback(
    (next: ADUConfig) =>
      dispatchScenario({ type: "set-config", config: next }),
    [],
  );
  const setAssumptions = useCallback(
    (next: FinancialAssumptions) =>
      dispatchScenario({ type: "set-assumptions", assumptions: next }),
    [],
  );
  const commitPose = useCallback((next: Pose2D) => {
    dispatchScenario({ type: "commit-pose", pose: next });
  }, []);
  // Only a geocoded (Regrid/fallback) parcel has real lat/lng for AerialView's
  // satellite imagery — demo presets and wizard estimates never do.
  const aerialAvailable = parcelMode === "live" && "lat" in activeParcel;
  // User-controlled scene mode. Seeded once to the conceptual 3D model and
  // never auto-switched afterward —
  // this replaces the old data-driven auto-switch with an explicit toggle.
  const [viewMode, setViewMode] = useState<SceneViewMode>(() => {
    if (typeof window !== "undefined") {
      const parsedView = parseViewModeParam(new URLSearchParams(window.location.search).get("view"));
      if (parsedView) return parsedView;
    }
    return "3d";
  });
  const parcelPresetId = parcelMode === "preset" && "id" in activeParcel ? activeParcel.id : undefined;
  const splatScene = useMemo(() => getSplatSceneForParcel(parcelPresetId), [parcelPresetId]);
  const [userCalibration, setUserCalibration] = useState<{ id: string; transform: SplatTransform } | null>(null);
  const [splatOnly, setSplatOnly] = useState(false);
  // Scan calibration is an internal alignment tool, never shown to public
  // visitors. Opt in per build with NEXT_PUBLIC_SCAN_CALIBRATION=true.
  const scanCalibrationEnabled = process.env.NEXT_PUBLIC_SCAN_CALIBRATION === "true";
  const [showCalibration, setShowCalibration] = useState(false);
  const [scanStatus, setScanStatus] = useState<SplatLayerStatus>({ state: "loading" });
  const calibrationTrigger = useRef<HTMLButtonElement>(null);
  const onScanStatus = useCallback((status: SplatLayerStatus) => setScanStatus(status), []);
  function changeViewMode(mode: SceneViewMode) {
    if (mode === viewMode) return;
    setShowCalibration(false);
    setSplatOnly(false);
    if (mode === "scan") setScanStatus({ state: "loading" });
    setViewMode(mode);
  }
  function closeCalibration() {
    setShowCalibration(false);
    requestAnimationFrame(() => calibrationTrigger.current?.focus());
  }

  const effectiveViewMode: SceneViewMode = viewMode === "scan" && !splatScene ? "3d" : viewMode;
  const activeSplatTransform = splatScene
    ? userCalibration?.id === splatScene.id
      ? userCalibration.transform
      : splatScene.transform
    : undefined;

  const isLookupPending = parcelLoading || Boolean(pendingAddressQuery);
  // The provider preserves the previous parcel on failure. It is not a result
  // for the requested address, so keep all result surfaces behind this guard.
  const isRealAddressActive = isRealAddressFlow &&
    (parcelMode !== "live" || isLookupPending || Boolean(parcelError));
  const displayAddress = isRealAddressActive
    ? (targetAddress ?? pendingAddressQuery ?? "Looking up property…")
    : activeParcel.address;

  const shellAddress = useMemo(() => {
    if (!isRealAddressActive) {
      return { address: activeParcel.address, city: activeParcel.city };
    }
    const raw = displayAddress;
    const commaIndex = raw.indexOf(",");
    if (commaIndex > 0) {
      const street = raw.slice(0, commaIndex).trim();
      const locality = raw.slice(commaIndex + 1).trim();
      const statusSuffix = isLookupPending ? " · Looking up…" : (parcelError ? " · Lookup failed" : "");
      return { address: street, city: `${locality}${statusSuffix}` };
    }
    return {
      address: raw,
      city: isLookupPending ? "Looking up property data…" : (parcelError ? "Lookup failed" : ""),
    };
  }, [isRealAddressActive, activeParcel.address, activeParcel.city, displayAddress, isLookupPending, parcelError]);

  const result = useMemo(
    () => calculateScenarioFeasibility(activeParcel, config, assumptions, pose),
    [assumptions, config, activeParcel, pose],
  );
  const isCompliant = result.zoningStatus === "Compliant";
  // Analytics report the verdict the visitor sees, not the narrower zoning
  // status: a zoning-compliant lot can still render Needs Review or Unlikely.
  const feasibilityStatus = useMemo(
    () => mapFeasibilityVerdict(summarizeFeasibility(activeParcel, result, config, result.placement).verdict),
    [activeParcel, config, result],
  );
  const projectBriefInput = useMemo(
    () => buildAIProjectBriefInput({ parcel: activeParcel, result, config }),
    [activeParcel, config, result],
  );
  const projectBriefKey = useMemo(
    () => createAIProjectBriefKey({ parcel: activeParcel, result, config }),
    [activeParcel, config, result],
  );
  const projectBriefResponse =
    projectBriefState?.key === projectBriefKey ? projectBriefState.data : null;
  // Only the complete tier is recorded into the certificate and its exports;
  // the preview tier exists solely to sell that unlock in the rail panel.
  const projectBrief =
    projectBriefResponse?.tier === "full" ? projectBriefResponse.brief : null;
  const projectBriefSavedAt = projectBrief ? projectBriefState?.savedAt ?? null : null;
  const projectBriefPreview =
    projectBriefResponse?.tier === "preview" ? projectBriefResponse.preview : null;
  const projectBriefLoading =
    projectBriefState?.key === projectBriefKey ? projectBriefState.loading : false;
  const projectBriefError =
    projectBriefState?.key === projectBriefKey ? projectBriefState.error : null;

  const isDesktop = useMediaQuery("(min-width: 1024px)", true);

  const { planInUse, planOutlineFit, planSizeUndo, planPlacementNote } = useMemo(
    () => describePlanControls(activeScenario, activeParcel),
    [activeScenario, activeParcel],
  );
  const planBrowser = (
    <PreapprovedPlansSection
      key={sceneKey}
      parcel={activeParcel}
      layout={isDesktop ? "panel" : "inline"}
      selected={preapprovedPlan}
      onSelect={(reference) => {
        // One placement search: evaluate on the resolved lot view, then apply
        // that exact result, so analytics and state cannot disagree.
        const { nextState, placementOutcome } = evaluatePlanSizing(activeParcel, activeScenario, reference);
        dispatchScenario({ type: "apply-plan", nextState });
        trackPreapprovedPlanSelected({
          jurisdiction_id: reference.jurisdictionId,
          plan_id: reference.planId,
          parcel_mode: parcelMode,
          placement_outcome: placementOutcome,
          auth_state: user ? "signed_in" : "guest",
        });
      }}
      onRemove={() => dispatchScenario({ type: "remove-plan" })}
      model={{
        config,
        fit: describePlacement(result.placement, activeParcel),
        outlineFit: planOutlineFit,
        placementNote: planPlacementNote,
        onSizeToPlan: () => dispatchScenario({ type: "size-to-plan", parcel: activeParcel }),
        onSnapToFit: planInUse && result.placement.status !== "fits" && !planPlacementNote
          ? () => dispatchScenario({ type: "snap-plan-to-fit", parcel: activeParcel })
          : undefined,
        onUndoSize: planSizeUndo ? () => dispatchScenario({ type: "undo-plan-size" }) : undefined,
        onViewModel: () => document.getElementById(MODEL_STAGE_ID)?.scrollIntoView?.({
          block: "start",
          behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        }),
      }}
    />
  );
  // The handed-off address once consumed from session storage. `undefined`
  // means "not consumed yet". A ref (not module state) so it survives Strict
  // Mode's dev-only remount — the second effects pass finds session storage
  // already emptied by the first — while still resetting on a real refresh or
  // back-navigation, which must not re-run the search.
  const incomingAddressRef = useRef<string | null | undefined>(undefined);
  const incomingCertRef = useRef<string | null>(
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("cert")?.trim() ?? null
      : null,
  );

  // ── Mobile five-reveal journey (find → check → shape → act → builders) ──
  // The phone's own screens, in the desktop spine's order and names
  // (2026-11-27). An already-resolved parcel (signed-in handoff) starts at
  // the Rules & fit reveal, where the rent range lands.
  const [journeyStep, setJourneyStep] = useState<MobileJourneyStep>(() => {
    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      if (p.has("cert") || p.get("step") === "certificate" || hasCertificatePurchaseIntent() || hasAgentPassRedeemIntent()) return "act";
    }
    return parcelMode !== "preset" || demoChosen ? "check" : "find";
  });
  // A demo lot counts as the find decision only once the user commits to it.
  const [demoCommitted, setDemoCommitted] = useState(demoChosen);
  const [mobilePresetPicked, setMobilePresetPicked] = useState(false);
  // The URL named a demo lot (a landing or shared link), so the mobile Find
  // CTA keeps that lot rather than switching to the San Diego example.
  const [presetFromLink, setPresetFromLink] = useState(false);
  // Whether the find decision has been made — an address resolved (live or
  // estimated) or a demo lot explicitly committed to. Shared by the journey
  // rail's reachability derivation below and the restore guard just below so
  // the two cannot drift out of agreement with each other.
  const found = parcelMode !== "preset" || demoCommitted;

  // Session-history mirror so the Android back gesture steps back through the
  // journey instead of exiting the TWA. All ~13 setJourneyStep call sites stay
  // untouched — the hook observes the resulting state instead. Disabled on
  // desktop (`enabled: !isDesktop`): desktop never renders the journey and
  // must not observe any of this hook's side effects either — a live address
  // search still flips `journeyStep` from "find" to "check" behind the scenes
  // (the render-phase adjustment below is not itself gated to mobile), and an
  // enabled hook would push a history entry desktop's own Back button would
  // then have to silently consume, with no visible change, before it could
  // actually leave /studio.
  //
  // A step restored by a back/forward press is only applied when it is a
  // completed ("done") step relative to where the journey currently stands —
  // deliberately narrower than "not locked". JourneyRail only ever makes
  // "done" chips clickable (forward travel always happens through each
  // screen's one primary action, never the rail), so tapping an earlier done
  // chip pushes a *new* forward entry, leaving the step the user tapped away
  // from still sitting ahead of it in the stack. Relative to the new
  // position, that abandoned step reads as merely "upcoming" (found is true,
  // so nothing is "locked"), and "upcoming" is reachable going forward but
  // must never become reachable via Back. Do not relax this back to "not
  // locked" — that reopens exactly this hole.
  //
  // "viewed" counts as earlier too: it is a step behind the current one that
  // was opened but not completed (a Certificate looked at but not bought).
  const handleJourneyRestore = useCallback(
    (restored: MobileJourneyStep) => {
      const restoredState = deriveJourneySteps(journeyStep, { found }).find(
        (candidate) => candidate.id === restored,
      )?.state;
      if (restoredState !== "done" && restoredState !== "viewed") return;
      setJourneyStep(restored);
    },
    [journeyStep, found],
  );
  const journeyHistory = useJourneyHistory(journeyStep, handleJourneyRestore, !isDesktop);

  const [fineTuneOpen, setFineTuneOpen] = useState(false);
  // Render-phase adjustment (not an effect): the money reveal must appear
  // immediately after address resolution, so a newly resolved non-demo parcel
  // while on Find advances the journey to Rules & fit in the same pass. Keyed on the
  // parcel itself, not parcelMode: a second lookup after Back stays "live", and
  // keying on the mode left the guest on Find with the new lot already loaded.
  const [prevParcel, setPrevParcel] = useState(liveParcel);
  if (liveParcel !== prevParcel) {
    setPrevParcel(liveParcel);
    if (parcelMode !== "preset" && journeyStep === "find") {
      setJourneyStep("check");
    }
  }

  // Deliberate post-hydration sync from URL: server renders defaults so the
  // static HTML matches first client paint; we then apply URL state once.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const parsed = parseScenarioParams(params);
    const merged = initialScenario ? {
      ...initialScenario,
      config: parsed.config ?? initialScenario.config,
      pose: parsed.pose ?? initialScenario.pose,
      assumptions: parsed.assumptions ?? initialScenario.assumptions,
    } : mergeScenarioPartial(parsed);
    if (parsed.parcelId) setPresetFromLink(true);
    const hydrationParcel = parcelMode === "preset" ? getParcelById(merged.parcelId) : activeParcel;
    const queryPlanMatchesLot = parsed.preapprovedPlanScope
      ? parsed.preapprovedPlanScope === planScopeForLot(hydrationParcel, parcelMode)
      : parcelMode === "preset" && !initialScenario?.liveParcel;
    const restoredPlan = parsed.clearPreapprovedPlan ? undefined
      : queryPlanMatchesLot && parsed.preapprovedPlan ? parsed.preapprovedPlan : initialScenario?.preapprovedPlan;
    // A URL pose holds coordinates for the lot that wrote it. Real lots carry this
    // tab's opaque label (never the address); `parcel` already pins a preset's pose.
    const queryPoseMatchesLot = parsed.poseScope
      ? parcelMode !== "preset" && poseScopeMatchesLot(parsed.poseScope, hydrationParcel, parcelMode)
      : parcelMode === "preset" && !initialScenario?.liveParcel;
    // Explicit placement from the URL or a restored layout takes precedence;
    // otherwise calculate placement from the active parcel (preset or live).
    const explicitPose = (queryPoseMatchesLot ? parsed.pose : undefined) ?? initialScenario?.pose ?? null;
    const certParam = incomingCertRef.current ?? params.get("cert");
    const stepParam = params.get("step");
    const parsedStep = parseStepParam(stepParam);
    const parsedView = parseViewModeParam(params.get("view"));
    const certMatchingPreset = certParam
      ? parcelPresets.find((p) => certificateKey(p) === certParam || p.id === certParam)
      : undefined;
    const targetParcelId = certMatchingPreset?.id ?? merged.parcelId;
    const targetParcel = certMatchingPreset ?? hydrationParcel;
    const targetSceneKey = certMatchingPreset
      ? certMatchingPreset.id
      : parcelMode === "preset"
        ? merged.parcelId
        : sceneKey;
    // Checkout can return to the same preset; only discard its plan and placement when recovery switches lots.
    const recoveryChangesLot = Boolean(certMatchingPreset)
      && planScopeForLot(certMatchingPreset!, "preset") !== planScopeForLot(hydrationParcel, parcelMode);
    const targetPose = hydrationPose(explicitPose, recoveryChangesLot, targetParcel, merged.config);
    dispatchScenario({
      type: "hydrate",
      sceneKey: targetSceneKey,
      parcelId: targetParcelId,
      config: merged.config,
      pose: targetPose,
      assumptions: merged.assumptions,
      preapprovedPlan: recoveryChangesLot ? null : (normalizePlanReference(restoredPlan) ?? null),
    });
    // Landing-hero handoff: the hero stashes the typed address in session
    // storage (never the URL, to keep a guest's address out of history, the
    // Referer header, and analytics). Consume it once here; fall back to a
    // ?q= param so direct /studio?q=<address> links still trigger a search.
    // The auth-gated effect below runs the actual search. Consume only once
    // per component instance: on a Strict Mode re-run the ref replays the
    // value that the first pass already removed from storage.
    if (incomingAddressRef.current === undefined) {
      incomingAddressRef.current = takeIncomingAddress(params);
    }
    const incomingAddress = incomingAddressRef.current;
    // Certificate Recovery owns its Address handoff after observing the Grant.
    // Starting an ordinary lookup here would abandon that return as a new selection.
    if (incomingAddress && !incomingCertRef.current) {
      setPendingAddressQuery(incomingAddress);
    }
    // A restored or shared non-default scenario proves the find decision was
    // already made — start the mobile journey at the Rules & fit reveal instead
    // of the onboarding plate. A pending address handoff owns its own advance
    // (the parcel render adjustment fires when the search resolves).
    if (!incomingAddress && isNonDefaultScenario(parsed)) {
      setDemoCommitted(true);
      setJourneyStep((step) => (step === "find" ? "check" : step));
    }

    if (parsedView) {
      setViewMode(parsedView);
    }

    // A purchase or agent-code claim that went through sign-in reopens the
    // Certificate step, where the panel resumes it.
    if (certParam || stepParam === "certificate" || hasCertificatePurchaseIntent() || hasAgentPassRedeemIntent()) {
      setActiveStep("certificate");
      setDemoCommitted(true);
      setJourneyStep("act");
      if (certMatchingPreset) {
        resetToPreset(certMatchingPreset);
      }
    } else if (parsedStep) {
      setActiveStep(parsedStep);
    }
    setHydratedFromUrl(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Persist external ParcelContext changes into Scenario state once initial URL hydration finishes.
  useEffect(() => {
    if (hydratedFromUrl && scenarioState.sceneKey !== sceneKey) {
      dispatchScenario({ type: "sync-lot", sceneKey, parcel: activeParcel });
    }
  }, [hydratedFromUrl, scenarioState.sceneKey, sceneKey, activeParcel]);

  // Run the handed-off address search only after Firebase auth resolves —
  // at mount `user` is still null even for signed-in users, so searching
  // immediately would drop the ID token and 401 against the parcel APIs.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (authLoading || !pendingAddressQuery) return;
    void searchByAddress(pendingAddressQuery);
    setPendingAddressQuery(null);
  }, [authLoading, pendingAddressQuery, searchByAddress]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const restoreCertificateParcel = useCallback(async (grant: CertificateGrant, expectedSelectionVersion: number) => {
    if (parcelMode !== "preset") return;
    if (grant.parcelData) {
      restoreLiveParcel(grant.parcelData, expectedSelectionVersion);
    } else {
      const query = certificateSearchAddress(grant);
      if (query) await searchByAddress(query, expectedSelectionVersion);
    }
  }, [parcelMode, restoreLiveParcel, searchByAddress]);
  const certificateRecovery = useCertificateRecovery({
    uid: activeCheckoutUser?.uid,
    certKey: certificateKey(activeParcel),
    ready: hydratedFromUrl && !authLoading,
    hydrated: hydratedFromUrl,
    onRestore: restoreCertificateParcel,
    selectionVersion,
  });

  const certificateUnlocked = certificateRecovery.access.purchased;
  const desktopDisclosure = discloseFeasibility(result, certificateUnlocked);

  const emailScenario: SavedScenario | null = parcelMode === "live" && !parcelLoading && "source" in activeParcel && activeParcel.source !== "estimated"
    ? { version: 2, heightConvention: "wall", id: "email-layout", name: "My 3D lot layout", createdAt: new Date().toISOString(), parcelId, config, pose, assumptions, liveParcel: activeParcel, ...(preapprovedPlan ? { preapprovedPlan } : {}) }
    : null;
  const hasSavedActiveAddress = savedScenarios.some((scenario) => scenario.liveParcel && certificateKey(scenario.liveParcel) === certificateKey(activeParcel));
  const emailLinkCard = emailScenario && !authLoading && !certificateRecovery.access.loading && !certificateRecovery.access.purchased && !hasSavedActiveAddress
    ? <EmailScenarioLinkCard key={`${sceneKey}|${user?.uid ?? "guest"}`} scenario={emailScenario} initialEmail={user?.email ?? ""} />
    : null;

  useEffect(() => {
    if (!hydratedFromUrl || typeof window === "undefined") return;
    // `serializeScenarioParams` throws on an invalid scenario, which is right for
    // an explicit share action but fatal here: this effect runs on every state
    // change, so a single out-of-range value took down the whole studio through
    // the error boundary rather than just failing to update the URL. Keeping the
    // address bar stale is the correct degradation — the studio stays usable.
    if (!isValidAduConfig(config) || !isValidFinancialAssumptions(assumptions) || !isValidPose(pose)) {
      return;
    }
    const poseScope = parcelMode === "preset" ? undefined : poseScopeForLot(activeParcel, parcelMode);
    const serialized = serializeScenarioParams({ parcelId, config, assumptions, pose, poseScope, version:2, heightConvention:"wall", ...(preapprovedPlan ? { preapprovedPlan, preapprovedPlanScope: planScopeForLot(activeParcel, parcelMode) } : initialScenario?.preapprovedPlan ? { clearPreapprovedPlan: true } : {}) });
    const currentParams = new URLSearchParams(window.location.search);
    const certParam = currentParams.get("cert");
    const layoutParam = initialScenario?.liveParcel && certificateKey(initialScenario.liveParcel) === certificateKey(activeParcel)
      ? currentParams.get("layout") : null;
    const sameInitialParcel = initialScenario?.liveParcel
      ? certificateKey(initialScenario.liveParcel) === certificateKey(activeParcel)
      : initialScenario?.parcelId === parcelId;
    // Certificate Recovery consumes the one-shot return markers after capture.
    const checkoutCancelled = currentParams.get(CHECKOUT_RETURN_PARAM) === CHECKOUT_CANCELLED;
    const nextQuery = [
      serialized,
      ...(activeStep !== "feasibility" && activeStep !== "certificate" ? [`step=${encodeURIComponent(activeStep)}`] : []),
      ...(effectiveViewMode !== "3d" ? [`view=${encodeURIComponent(effectiveViewMode)}`] : []),
      ...(sameInitialParcel && initialScenario?.id === "builder-intake" && /^[A-Za-z0-9_-]{1,128}$/.test(currentParams.get("lead") ?? "") ? [`lead=${encodeURIComponent(currentParams.get("lead")!)}`] : []),
      ...(layoutParam ? [`layout=${encodeURIComponent(layoutParam)}`] : []),
      ...["utm_source", "utm_medium", "utm_campaign"].flatMap((name) => {
        const value = currentParams.get(name);
        return value ? [`${name}=${encodeURIComponent(value)}`] : [];
      }),
      ...(certParam ? [`cert=${encodeURIComponent(certParam)}`] : []),
      ...(checkoutCancelled ? [`${CHECKOUT_RETURN_PARAM}=${CHECKOUT_CANCELLED}`] : []),
    ].join("&");
    const next = `${window.location.pathname}?${nextQuery}`;
    // Preserve the current entry's state — never pass `null` here. This
    // effect only means to rewrite the URL; a null state would also erase
    // the journey hook's lfJourneyStep key (use-journey-history.ts) and
    // Next.js's own router state on this entry, since replaceState's first
    // argument replaces the whole state object, not just the URL.
    window.history.replaceState(window.history.state, "", next);
  }, [activeParcel, activeStep, assumptions, config, effectiveViewMode, hydratedFromUrl, initialScenario, parcelId, pose, preapprovedPlan, parcelMode]);

  // Track feasibility result review once per parcel context when reached
  const reviewedParcelsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const isReviewed = isDesktop ? activeStep !== "lot" : journeyStep !== "find";
    if (!isReviewed) return;

    const parcelKey = `${parcelMode}_${activeParcel.address}_${activeParcel.city}`;
    if (reviewedParcelsRef.current.has(parcelKey)) return;
    reviewedParcelsRef.current.add(parcelKey);

    const summary = summarizeFeasibility(activeParcel, result, config, result.placement);
    const feasibility_status = mapFeasibilityVerdict(summary.verdict);
    const parcel_source = "source" in activeParcel && typeof activeParcel.source === "string"
      ? mapParcelSource(activeParcel.source)
      : parcelMode === "preset"
        ? "preset"
        : "unknown";
    const lot_size_bucket = getLotSizeBucket(activeParcel.lotArea);
    const adu_sqft_bucket = getAduSqftBucket(config.footprint);
    const state_code = extractStateCode(activeParcel);

    trackFeasibilityResultViewed({
      parcel_mode: parcelMode,
      parcel_source,
      feasibility_status,
      lot_size_bucket,
      adu_sqft_bucket,
      auth_state: user ? "signed_in" : "guest",
      state_code,
    });
  }, [activeStep, journeyStep, isDesktop, activeParcel, parcelMode, result, config, user]);

  // Managed focus: when the active step changes, move focus to the new step's
  // body so keyboard/screen-reader users follow the navigation instead of being
  // stranded in the rail. Skipped on the initial mount (no prior step to leave).
  const didMountStep = useRef(false);
  useEffect(() => {
    if (!didMountStep.current) {
      didMountStep.current = true;
      return;
    }
    stepBodyRef.current?.focus();
  }, [activeStep]);

  function resetScenario(): boolean {
    if (!window.confirm("Reset this project? Unsaved changes to your lot, design and assumptions will be discarded.")) return false;
    resetToPreset(defaultParcelPreset);
    dispatchScenario({ type: "reset" });
    setReportOpen(false);
    setBuilderLeadOpen(false);
    setActiveStep("lot");
    setJourneyStep("find");
    journeyHistory.reset();
    setDemoCommitted(false);
    setMobilePresetPicked(false);
    setFineTuneOpen(false);
    setReportAutoFocus(false);
    setProjectBriefState(null);
    return true;
  }

  function handleStepSelect(id: StudioStep) {
    if (activeStep === "design" && (id === "certificate" || id === "builders")) {
      const summary = summarizeFeasibility(activeParcel, result, config, result.placement);
      trackAduDesignCommitted({
        adu_sqft_bucket: getAduSqftBucket(config.footprint),
        roof_style: config.roof,
        finish: config.finish,
        feasibility_status: mapFeasibilityVerdict(summary.verdict),
      });
    }
    setActiveStep(id);
  }

  function handleMobilePresetSelect(presetId: string) {
    setMobilePresetPicked(true);
    switchToPreset(presetId);
  }

  // Route to the address search from anywhere: land on the "Your Lot" step
  // (where the search leads) and focus it.
  function handleChangeAddress() {
    setActiveStep("lot");
    setAddressFocusSignal((n) => n + 1);
  }

  function handleGenerateReport(projectBriefUnavailableError?: string) {
    if (!certificateUnlocked) {
      setActiveStep("certificate");
      setJourneyStep("act");
      return;
    }
    if (projectBriefUnavailableError) {
      setProjectBriefState((current) => ({
        key: projectBriefKey,
        data: current?.key === projectBriefKey ? current.data : null,
        loading: false,
        error: projectBriefUnavailableError,
      }));
    }
    const summary = summarizeFeasibility(activeParcel, result, config, result.placement);
    trackReportOpened({
      feasibility_status: mapFeasibilityVerdict(summary.verdict),
      has_ai_brief: Boolean(projectBrief),
      auth_state: user ? "signed_in" : "guest",
    });
    setReportOpen(true);
    setReportAutoFocus(true);
  }

  const handleGenerateProjectBrief = useCallback(
    (idToken: string): Promise<AIProjectBriefResponse> => {
      const existingRequest = projectBriefRequestRef.current;
      if (existingRequest?.key === projectBriefKey) return existingRequest.promise;

      const requestKey = projectBriefKey;
      const requestInput = projectBriefInput;
      const existingData = projectBriefState?.key === requestKey ? projectBriefState.data : null;
      const savedAt = projectBriefState?.key === requestKey ? projectBriefState.savedAt : undefined;
      setProjectBriefState({ key: requestKey, data: existingData, loading: true, error: null, savedAt });

      const requestId = Symbol("project-brief-request");
      const promise = requestProjectBrief(requestInput, idToken)
        .then((data) => {
          if (projectBriefRequestRef.current?.id === requestId) {
            setProjectBriefState((current) => current?.key === requestKey
              ? { key: requestKey, data, loading: false, error: null } : current);
          }
          return data;
        })
        .catch((err: unknown) => {
          const message =
            err instanceof AIRequestError
              ? err.userMessage
              : "Property notes are unavailable right now. Please try again.";
          if (projectBriefRequestRef.current?.id === requestId) {
            setProjectBriefState((current) => current?.key === requestKey
              ? { key: requestKey, data: existingData, loading: false, error: message, savedAt } : current);
          }
          throw err;
        })
        .finally(() => {
          if (projectBriefRequestRef.current?.id === requestId) {
            projectBriefRequestRef.current = null;
          }
        });

      projectBriefRequestRef.current = { key: requestKey, id: requestId, promise };
      return promise;
    },
    [projectBriefInput, projectBriefKey, projectBriefState],
  );

  const handleRetryProjectBrief = useCallback(async () => {
    if (!activeCheckoutUser) return;
    try {
      const idToken = await activeCheckoutUser.getIdToken();
      await handleGenerateProjectBrief(idToken);
    } catch {
      // Error state is captured inside handleGenerateProjectBrief
    }
  }, [activeCheckoutUser, handleGenerateProjectBrief]);

  const openSignup = useCallback(
    (source: AuthPromptSource, resumeSave = false) => {
      setAuthPrompt({ open: true, source, resumeSave });
    },
    [],
  );

  async function handleSaveScenario(authenticatedUid?: string) {
    if (typeof window === "undefined") return;
    if (savingScenario) return;
    const userId = authenticatedUid ?? user?.uid;
    if (!userId) {
      setSaveNotice("Create a free account to save");
      openSignup("save_scenario", true);
      return;
    }

    const entry: Omit<SavedScenario, "id" | "createdAt"> = {
      version:2, heightConvention:"wall", pose,
      name: `${activeParcel.address} - ${config.footprint} sf`,
      parcelId,
      config,
      assumptions,
    };
    if (
      parcelMode === "live" &&
      "source" in activeParcel &&
      (activeParcel.source === "regrid" ||
        activeParcel.source === "county-gis" ||
        activeParcel.source === "fallback")
    ) {
      entry.liveParcel = activeParcel;
    }
    if (preapprovedPlan) entry.preapprovedPlan = preapprovedPlan;
    if (projectBrief) {
      entry.projectBrief = projectBrief;
    }
    if (activeStyleMatchConcept) {
      entry.styleMatchConcept = activeStyleMatchConcept;
    }

    setSavingScenario(true);
    setSaveNotice(null);
    try {
      const created = await saveSavedScenario(userId, entry);
      setSavedScenarios((prev) => [created, ...prev]);
      setSaveNotice("Saved");
      const summary = summarizeFeasibility(activeParcel, result, config, result.placement);
      trackScenarioSaved({
        parcel_mode: parcelMode,
        feasibility_status: mapFeasibilityVerdict(summary.verdict),
      });
    } catch {
      setSaveNotice("Could not save. Try again.");
    } finally {
      setSavingScenario(false);
      setTimeout(() => setSaveNotice(null), 2000);
    }
  }

  const guestLimitPromptActive = authRequired && !user;
  const visibleAuthPrompt =
    authPrompt ??
    (guestLimitPromptActive
      ? { open: true, source: "guest_limit" as const, resumeSave: false }
      : null);

  function handleStudioAuthenticated(authenticatedUser: { uid: string }) {
    if (visibleAuthPrompt?.resumeSave) {
      void handleSaveScenario(authenticatedUser.uid);
    }
    setAuthPrompt(null);
  }

  const handleStudioAuthClose = useCallback(
    (reason: AuthModalCloseReason) => {
      if (reason === "dismissed" && guestLimitPromptActive) {
        clearAuthRequired();
      }
      setAuthPrompt(null);
    },
    [clearAuthRequired, guestLimitPromptActive],
  );

  function handleLoadScenario(id: string) {
    if (typeof window === "undefined") return;
    if (!user) return;
    const scenario = savedScenarios.find((s) => s.id === id);
    if (!scenario) return;
    const restored = restoreScenario(scenario);
    // A request started for the previous study cannot overwrite this saved snapshot.
    projectBriefRequestRef.current = null;
    if (restored.liveParcel) restoreLiveParcel(restored.liveParcel);
    else resetToPreset(restored.preset);
    dispatchScenario({ type: "restore", restored });
    setProjectBriefState(restored.briefState);
    setGeneratedConcepts(restored.concept ? [restored.concept] : []);
    setActiveConcept(restored.concept);
    setIsBoardOpen(false);
  }

  async function handleDeleteScenario(id: string) {
    if (typeof window === "undefined") return;
    if (!user) return;
    const name = savedScenarios.find((scenario) => scenario.id === id)?.name ?? "this concept";
    if (!window.confirm(`Delete saved concept “${name}”? This cannot be undone.`)) return;
    try {
      await deleteSavedScenario(user.uid, id);
      setSavedScenarios((prev) => prev.filter((s) => s.id !== id));
    } catch {
      setDeleteNotice("Could not delete. Try again.");
      setTimeout(() => setDeleteNotice(null), 2000);
    }
  }

  async function handleShareLink() {
    if (typeof window === "undefined") return;
    const href = window.location.href;
    try {
      await navigator.clipboard.writeText(href);
      setShareNotice("Link copied");
    } catch {
      setShareNotice(href);
    }
    setTimeout(() => setShareNotice(null), 2500);
  }

  const builderMatches = useBuilderMatches(Boolean(user), activeParcel, builderLeadOpen);
  // The same check the connect form makes, so the Builders step never closes
  // a door the form would open.
  const builderPartner = availablePartnerNetwork({
    parcel: activeParcel,
    parcelState: connectionArea(activeParcel)?.state ?? "",
    result,
  });
  // Kept here, not in the form, so closing it or leaving the step loses nothing.
  const [builderLeadDraft, setBuilderLeadDraft] = useState<BuilderLeadDraft | null>(null);
  // Builders counts as done only once a request is sent, never for a visit.
  const [sentBuilderLeads, setSentBuilderLeads] = useState<ReadonlySet<string>>(() => new Set());
  const activeLeadKey = JSON.stringify([user?.uid, certificateKey(activeParcel)]);
  const builderLeadSent = sentBuilderLeads.has(activeLeadKey);
  const leadDraft = builderLeadDraft ?? { name: user?.displayName || "", email: user?.email || "", phone: "", message: "" };
  // The connect button remounts when the form closes; hand focus back to it.
  const connectTriggerRef = useRef<HTMLButtonElement>(null);
  const refocusConnectRef = useRef(false);
  useEffect(() => {
    if (builderLeadOpen || !refocusConnectRef.current) return;
    refocusConnectRef.current = false;
    connectTriggerRef.current?.focus();
  }, [builderLeadOpen]);

  function closeBuilderLead() {
    refocusConnectRef.current = true;
    setBuilderLeadOpen(false);
  }

  async function handleBuilderLeadSubmit(
    input: BuilderLeadSubmitInput,
  ): Promise<BuilderLeadSubmitResult> {
    if (!user) {
      throw new Error("Sign in before connecting with builders.");
    }

    if (input.network !== "lotfoundry") {
      const partner = PARTNER_NETWORKS[input.network];
      const referral = await submitPartnerReferral({
        partnerId: partner.id,
        handoff: buildPartnerReferralHandoff(input.contact, input.snapshot, input.smsConsent),
      });
      setBuilderLeadDraft(null);
      // A resubmit returns the existing referral; it isn't a new one.
      if (!referral.duplicate) {
        const summary = summarizeFeasibility(activeParcel, result, config, result.placement);
        trackPartnerReferralSubmitted({
          partner_id: partner.id,
          feasibility_status: mapFeasibilityVerdict(summary.verdict),
          adu_sqft_bucket: getAduSqftBucket(config.footprint),
          state_code: extractStateCode({ state: input.snapshot.parcelState, city: input.snapshot.parcelCity }),
        });
      }
      return {
        partnerName: partner.name,
        referralId: referral.referralId,
        status: referral.status,
        duplicate: referral.duplicate,
      };
    }

    const builders = await fetchActiveBuilders();
    const matchedBuilders = getMatchedBuilders(
      builders,
      input.snapshot.parcel,
    );

    if (matchedBuilders.length === 0) {
      throw new Error("No local builders are registered for this area yet.");
    }

    await createConnectionRequest({
      ownerUid: user.uid,
      ownerContact: input.contact,
      snapshot: input.snapshot,
      matchedBuilderIds: matchedBuilders.map((builder) => builder.id),
      ownerVerified: Boolean(user.emailVerified),
    });
    setBuilderLeadDraft(null);
    setSentBuilderLeads(previous => new Set(previous).add(activeLeadKey));

    const summary = summarizeFeasibility(activeParcel, result, config, result.placement);
    trackBuilderConnectionSubmitted({
      builder_match_bucket: getBuilderMatchBucket(matchedBuilders.length),
      feasibility_status: mapFeasibilityVerdict(summary.verdict),
      adu_sqft_bucket: getAduSqftBucket(config.footprint),
      state_code: extractStateCode({ state: input.snapshot.parcelState, city: input.snapshot.parcelCity }),
    });

    return { matchedCount: matchedBuilders.length };
  }

  function downloadReport() {
    const html = buildReportHtml({
      parcel: activeParcel,
      config,
      result,
      projectBrief: projectBrief ?? undefined,
      projectBriefSavedAt,
      styleMatchConcept: activeStyleMatchConcept,
    });
    downloadBlob("lotfoundry-certificate-of-feasibility.html", html, "text/html");
  }

  function exportCsv() {
    const csv = buildReportCsv({
      parcel: activeParcel,
      config,
      result,
      projectBrief: projectBrief ?? undefined,
      projectBriefSavedAt,
      styleMatchConcept: activeStyleMatchConcept,
    });
    downloadBlob("lotfoundry-concept-feasibility-report.csv", csv, "text/csv");
  }

  const sceneNode =
    effectiveViewMode === "terrain" ? (
      <ParcelTerrainPreview parcel={activeParcel} config={config} pending={isRealAddressActive} />
    ) : effectiveViewMode === "neighborhood" ? (
      isRealAddressActive ? (
        parcelError ? (
          <div
            role="alert"
            data-testid="neighborhood-lookup-error"
            className="flex h-full min-h-[460px] flex-col items-center justify-center gap-3 bg-lot-chalk p-8 text-center"
          >
            <AlertCircle size={28} className="text-status-blocked" aria-hidden="true" />
            <p className="font-display text-sm font-semibold text-lot-ink">Could not load neighborhood view</p>
            <p className="max-w-[36ch] text-xs text-lot-stone">{parcelError}</p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
              <Button variant="secondary" onClick={() => changeViewMode("3d")}>Return to 3D model</Button>
              <Button variant="primary" onClick={() => void retryLookup()}>Retry lookup</Button>
            </div>
          </div>
        ) : (
          <div
            role="status"
            data-testid="neighborhood-loading"
            className="flex h-full min-h-[460px] flex-col items-center justify-center gap-3 bg-lot-chalk p-8 text-center"
          >
            <RefreshCw className="motion-safe:animate-spin text-lot-orange-ink" size={28} aria-hidden="true" />
            <p className="font-display text-sm font-semibold text-lot-ink">Loading property for Neighborhood 3D…</p>
            <p className="text-xs text-lot-stone">
              {displayAddress !== "Looking up property…"
                ? `Looking up satellite and 3D imagery for ${displayAddress}…`
                : "Looking up property data…"}
            </p>
            <div className="mt-2">
              <Button variant="secondary" size="xs" onClick={() => changeViewMode("3d")}>Return to 3D model</Button>
            </div>
          </div>
        )
      ) : (
        <CesiumNeighborhoodView
          parcel={activeParcel}
          config={config}
          pose={pose}
          placement={result.placement}
          onReturnToModel={() => setViewMode("3d")}
        />
      )
    ) : effectiveViewMode === "aerial" ? (
      aerialAvailable ? (
        <AerialView
          parcel={activeParcel as import("@/lib/parcel-types").LiveParcelData}
          config={config}
          pose={pose}
          onReturnToModel={()=>setViewMode("3d")}
          isCompliant={isCompliant}
        />
      ) : (
        <div
          role="status"
          className="flex h-full flex-col items-center justify-center gap-3 bg-lot-ink p-8 text-center"
        >
          <ImageOff size={28} className="text-lot-stone-on-dark" aria-hidden="true" />
          <p className="lf-body max-w-[28ch] text-lot-stone-on-dark">
            Aerial view requires a real address. Search your address from the Lot step to see satellite imagery.
          </p>
          <Button variant="secondary" onClick={()=>setViewMode("3d")}>Return to 3D model</Button>
          <Button variant="secondary" onClick={()=>{setJourneyStep("find");handleChangeAddress();}}>Search an address</Button>
        </div>
      )
    ) : (
      <div className="relative flex h-full w-full min-h-0 flex-col">
        {effectiveViewMode === "scan" && splatScene && (
          <div className="shrink-0 border-b border-lot-line bg-lot-chalk px-3 py-2 text-xs text-lot-ink">
            <p>{splatScene.captureLabel}. Visual context only; placement uses the estimated model.</p>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
              <p role="status" aria-live="polite">
                {scanStatus.state === "loading" ? "Loading sample scan…" : scanStatus.state === "error"
                  ? "Scan unavailable. Return to the 3D model to continue."
                  : "Sample scan loaded. Alignment and source scale are unverified."}
              </p>
              <Button size="xs" variant="secondary" onClick={() => changeViewMode("3d")}>Return to 3D model</Button>
            </div>
          </div>
        )}
        <div className="relative min-h-0 flex-1">
          {isRealAddressActive ? (
            parcelError ? (
              <div
                role="alert"
                data-testid="property-lookup-error"
                className="flex h-full min-h-[460px] flex-col items-center justify-center gap-3 bg-lot-ink p-8 text-center"
              >
                <AlertCircle size={28} className="text-status-blocked-on-dark" aria-hidden="true" />
                <p className="font-display text-sm font-semibold text-lot-chalk">Could not load property data</p>
                <p className="max-w-[36ch] text-xs text-lot-stone-on-dark">{parcelError}</p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="primary"
                    className="focus-visible:ring-lot-chalk focus-visible:ring-offset-lot-ink"
                    onClick={() => void retryLookup()}
                  >
                    Retry lookup
                  </Button>
                  <Button
                    variant="secondary"
                    className="focus-visible:ring-lot-chalk focus-visible:ring-offset-lot-ink"
                    onClick={() => switchToPreset(DEFAULT_PARCEL_ID)}
                  >
                    Explore demo lot
                  </Button>
                </div>
              </div>
            ) : (
              <div
                role="status"
                data-testid="property-loading"
                className="flex h-full min-h-[460px] flex-col items-center justify-center gap-3 bg-lot-ink p-8 text-center"
              >
                <RefreshCw className="motion-safe:animate-spin text-lot-chalk" size={28} aria-hidden="true" />
                <p className="font-display text-sm font-semibold text-lot-chalk">Looking up property data…</p>
                <p className="text-xs text-lot-stone-on-dark">
                  {displayAddress !== "Looking up property…"
                    ? `Resolving property boundary and zoning for ${displayAddress}…`
                    : "Retrieving parcel geometry…"}
                </p>
              </div>
            )
          ) : (
            <ParcelScene
              analysisUnlocked={certificateUnlocked}
              onUnlockCertificate={() => {
                setActiveStep("certificate");
                setJourneyStep("act");
              }}
              parcel={sceneParcel}
              config={config}
              isCompliant={isCompliant}
              remainingCapacity={result.remainingCapacity}
              capacityBasis={result.capacityBasis}
              flowLayout={!isDesktop}
              pose={pose}
              onPoseCommit={commitPose}
              scanMode={effectiveViewMode === "scan"}
              splatScene={splatScene}
              scanTransform={activeSplatTransform}
              splatOnly={splatOnly}
              onScanStatus={onScanStatus}
            />
          )}
        {scanCalibrationEnabled && effectiveViewMode === "scan" && splatScene && activeSplatTransform && (
          <div className={`absolute right-0 top-0 z-(--z-index-scene) max-h-full max-w-full ${showCalibration ? "w-full overflow-y-auto overscroll-contain sm:w-80 md:w-96" : "p-3"}`}>
            {showCalibration ? (
              <SplatCalibrationPanel
                scene={splatScene}
                transform={activeSplatTransform}
                onChangeTransform={(next) => setUserCalibration({ id: splatScene.id, transform: next })}
                onResetTransform={() => setUserCalibration(null)}
                splatOnly={splatOnly}
                onToggleSplatOnly={setSplatOnly}
                onClose={closeCalibration}
              />
            ) : (
              <Button
                type="button"
                size="xs"
                variant="secondary"
                ref={calibrationTrigger}
                aria-expanded={false}
                onClick={() => setShowCalibration(true)}
              >
                Calibrate Scan
              </Button>
            )}
          </div>
        )}
        </div>
      </div>
    );

  if (!isDesktop) {
    // The five-reveal journey (issue #130): one decision and one payoff per
    // screen, with the advanced inspector behind an optional fine-tune drawer.
    // Viewing a step is completing it, except the two that ask for something:
    // the Certificate (bought) and Builders (a request sent).
    const journeyCompleted = new Set<MobileJourneyStep>(["find", "check", "shape"]);
    if (certificateUnlocked) journeyCompleted.add("act");
    if (builderLeadSent) journeyCompleted.add("builders");
    const journeySteps = deriveJourneySteps(journeyStep, { found, completed: journeyCompleted });
    const previousStep = prevJourneyStep(journeyStep);
    const mobileParcelName = isRealAddressActive
      ? displayAddress
      : `${activeParcel.address}, ${activeParcel.city}`;

    let stepContent: ReactNode;
    if (isRealAddressActive && journeyStep !== "find") {
      stepContent = (
        <SceneViewport
          sceneNode={sceneNode}
          viewMode={effectiveViewMode}
          onViewModeChange={changeViewMode}
          flowLayout
        />
      );
    } else if (journeyStep === "find") {
      stepContent = (
        <FindStep
          onSelect={(found) => searchParcel(found.lat, found.lng, found.formattedAddress)}
          onSubmitText={(query) => searchByAddress(query)}
          parcelLoading={parcelLoading}
          parcelError={parcelError}
          selectedPresetId={parcelMode === "preset" && (presetFromLink || demoCommitted || mobilePresetPicked) ? parcelId : null}
          presetChosen={presetFromLink}
          onPresetSelect={handleMobilePresetSelect}
          onReveal={() => {
            setDemoCommitted(true);
            setJourneyStep("check");
          }}
        />
      );
    } else if (journeyStep === "check") {
      stepContent = (
        <CheckStep
          certificateUnlocked={certificateUnlocked}
          parcel={activeParcel}
          parcelName={mobileParcelName}
          result={result}
          config={config}
          estimated={parcelMode !== "live"}
          onFineTune={() => setFineTuneOpen(true)}
          onContinue={() => setJourneyStep("shape")}
          onCreateAccount={!user ? () => openSignup("post_result") : undefined}
          emailLinkCard={emailLinkCard}
        />
      );
    } else if (journeyStep === "shape") {
      stepContent = (
        <ShapeStep
          certificateUnlocked={certificateUnlocked}
          planBrowser={planBrowser}
          config={config}
          onConfigChange={setConfig}
          result={result}
          scene={
            <SceneViewport
              sceneNode={sceneNode}
              viewMode={effectiveViewMode}
              onViewModeChange={changeViewMode}
              flowLayout
            />
          }
          onFineTune={() => setFineTuneOpen(true)}
          onContinue={() => {
            const summary = summarizeFeasibility(activeParcel, result, config, result.placement);
            trackAduDesignCommitted({
              adu_sqft_bucket: getAduSqftBucket(config.footprint),
              roof_style: config.roof,
              finish: config.finish,
              feasibility_status: mapFeasibilityVerdict(summary.verdict),
            });
            setJourneyStep("act");
          }}
        />
      );
    } else if (journeyStep === "builders") {
      // The connect form takes over the Builders screen as a focused
      // destination — never content appended below the journey.
      stepContent = builderLeadOpen ? (
        <BuilderLeadPanel
          open
          draft={leadDraft}
          onDraftChange={setBuilderLeadDraft}
          parcelKey={parcelId}
          parcel={activeParcel}
          config={config}
          assumptions={assumptions}
          result={result}
          signedIn={Boolean(user)}
          matches={builderMatches}
          onClose={closeBuilderLead}
          onSubmit={handleBuilderLeadSubmit}
          onRequestSignIn={() => openSignup("builder_connect")}
          accountEmail={user?.emailVerified ? user.email : null}
          onSendVerification={sendVerification}
          onCheckVerification={checkEmailVerification}
          accountPhone={user?.phoneNumber ?? null}
          phoneVerifier={phoneVerifier}
        />
      ) : (
        <BuildersPanel
          parcelCity={activeParcel.city}
          parcelState={"state" in activeParcel ? String(activeParcel.state) : undefined}
          parcelCounty={"county" in activeParcel ? String(activeParcel.county) : undefined}
          feasibilityStatus={feasibilityStatus}
          onConnect={() => setBuilderLeadOpen(true)}
          connectRef={connectTriggerRef}
          partnerName={builderPartner?.name}
        />
      );
    } else {
      stepContent = (
        <ActStep
          parcelName={mobileParcelName}
          certificate={
            <CertificatePanel
              emailLinkCard={emailLinkCard}
              recovery={certificateRecovery}
              parcel={activeParcel}
              result={result}
              feasibilityStatus={feasibilityStatus}
              parcelName={mobileParcelName}
              eyebrow="Certificate of Feasibility"
              onOpenCertificate={handleGenerateReport}
              onSearchAddress={() => setJourneyStep("find")}
              projectBrief={projectBrief}
              projectBriefSavedAt={projectBriefSavedAt}
              projectBriefPreview={projectBriefPreview}
              projectBriefLoading={projectBriefLoading}
              projectBriefError={projectBriefError}
              onGenerateProjectBrief={handleGenerateProjectBrief}
            />
          }
          onSaveScenario={() => void handleSaveScenario()}
          savingScenario={savingScenario}
          saveNotice={saveNotice}
          onShare={() => void handleShareLink()}
          shareNotice={shareNotice}
          onContinue={() => setJourneyStep("builders")}
        />
      );
    }

    return (
      <>
        <MobileJourney
          pageScroll={!nativeShell}
          header={
            <MobileHeader
              address={
                isRealAddressActive
                  ? shellAddress.address
                  : found || presetFromLink || mobilePresetPicked
                    ? activeParcel.address
                    : "Choose a lot or demo"
              }
              estimated={parcelMode === "estimated"}
              onReset={resetScenario}
            />
          }
          steps={journeySteps}
          onBack={previousStep ? () => window.history.back() : undefined}
          onStepSelect={setJourneyStep}
        >
          {!isRealAddressActive && parcelMode === "preset" && journeyStep !== "find" && (
            <div
              data-testid="demo-mode-banner"
              className="flex flex-wrap items-center justify-between gap-2 border-b border-lot-line bg-lot-surface px-5 py-2.5 text-xs text-lot-ink"
            >
              <span className="font-semibold">
                Demo lot: {activeParcel.city.replace(/\s+\d{5}$/, "")}
              </span>
              <Button type="button" variant="primary" size="xs" onClick={() => setJourneyStep("find")}>
                Check my lot
              </Button>
            </div>
          )}
          {stepContent}
        </MobileJourney>
        <FineTuneDrawer open={fineTuneOpen && !isRealAddressActive} onClose={() => setFineTuneOpen(false)}>
          <FeasibilityInspector
            initialStep={2}
            designOnly={!certificateUnlocked}
            showWarnings={certificateUnlocked}
            parcelId={parcelId}
            config={config}
            assumptions={assumptions}
            result={result}
            onParcelChange={switchToPreset}
            onConfigChange={setConfig}
            onAssumptionsChange={setAssumptions}
            onReset={resetScenario}
            onGenerateReport={() => {
              setFineTuneOpen(false);
              setJourneyStep("act");
            }}
            onSaveScenario={handleSaveScenario}
            savingScenario={savingScenario}
            saveNotice={saveNotice}
          />
        </FineTuneDrawer>
        {reportOpen && certificateUnlocked && !isRealAddressActive && (
          <ReportPreview
            parcel={activeParcel}
            parcelName={mobileParcelName}
            result={result}
            config={config}
            feasibilityStatus={feasibilityStatus}
            projectBrief={projectBrief}
              projectBriefSavedAt={projectBriefSavedAt}
            projectBriefLoading={projectBriefLoading}
            projectBriefError={projectBriefError}
            styleMatchConcept={activeStyleMatchConcept}
            onRetryProjectBrief={activeCheckoutUser ? handleRetryProjectBrief : undefined}
            onClose={() => setReportOpen(false)}
            onDownload={downloadReport}
            onExportCsv={exportCsv}
            onShare={handleShareLink}
            onConnectBuilders={() => {
              // The connect form lives on the Builders screen — close the
              // report and land there with the form open.
              setReportOpen(false);
              setJourneyStep("builders");
              setBuilderLeadOpen(true);
            }}
            shareNotice={shareNotice}
            autoFocus={reportAutoFocus}
          />
        )}
        <AuthModal
          isOpen={visibleAuthPrompt?.open === true}
          initialMode="sign-up"
          analyticsSurface="studio"
          analyticsSource={visibleAuthPrompt?.source ?? "unknown"}
          onAuthenticated={handleStudioAuthenticated}
          onClose={handleStudioAuthClose}
        />
      </>
    );
  }

  const parcelName = isRealAddressActive
    ? displayAddress
    : `${activeParcel.address}, ${activeParcel.city}`;
  // Whether the user has resolved their own address (live Regrid / wizard
  // estimate) vs. the default demo preset — drives the "Your Lot" value teaser.
  const parcelResolved = parcelMode !== "preset" && !isRealAddressActive;
  // P1 keeps the whole journey explorable on any loaded lot (presets included);
  // the paid preconditions (certificate purchase, builder charge) are enforced
  // at those actions in later phases, not as navigation locks.
  // A visit completes the exploring steps; the Certificate needs a purchase and
  // Builders a sent request before the rail shows them done.
  const completedSteps = new Set<StudioStep>(["lot", "feasibility", "design"]);
  if (certificateUnlocked) completedSteps.add("certificate");
  if (builderLeadSent) completedSteps.add("builders");
  const steps = deriveStepStates(activeStep, { hasParcel: true, visited: visitedSteps, completed: completedSteps });
  const currentStepMeta = STUDIO_STEPS.find((s) => s.id === activeStep)!;
  // Project context follows the lot step; detailed figures open on demand.
  const showsVerdictBand = activeStep !== "lot";

  return (
    <>
    <StudioShell
      steps={steps}
      onStepSelect={handleStepSelect}
      parcelAddress={shellAddress.address}
      parcelCity={shellAddress.city}
      onChangeAddress={handleChangeAddress}
      onReset={resetScenario}
      savedScenarios={savedScenarios}
      onLoadScenario={handleLoadScenario}
      onDeleteScenario={handleDeleteScenario}
      deleteNotice={deleteNotice}
    >
      <section
        ref={stepBodyRef}
        tabIndex={-1}
        aria-label={currentStepMeta.label}
        // min-h-0: without it the step grew to its tallest pane and `main`
        // clipped the overflow, so neither pane could scroll to its last controls.
        className="flex min-h-0 flex-1 flex-col outline-none"
      >
        {!isRealAddressActive && parcelMode === "preset" && activeStep !== "lot" && (
          <div
            data-testid="demo-mode-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-lot-line bg-lot-surface px-6 py-2.5 text-xs text-lot-ink"
          >
            <span className="font-semibold">
              Demo lot: {activeParcel.city.replace(/\s+\d{5}$/, "")}
            </span>
            {(activeStep !== "feasibility" || certificateUnlocked) && (
              // The one action that matters on a demo is a real button, not a small text link.
              <Button type="button" variant="primary" size="xs" onClick={handleChangeAddress}>
                Check my lot
              </Button>
            )}
          </div>
        )}
        {showsVerdictBand && certificateUnlocked && !isRealAddressActive && (
          <FeasibilityVerdictBand
            parcel={activeParcel}
            result={result}
            config={config}
            eyebrow={activeParcel.city}
            onCreateAccount={!user ? () => openSignup("post_result") : undefined}
          />
        )}

        {isRealAddressActive && activeStep !== "lot" ? (
          <SceneSection
            sceneNode={sceneNode}
            viewMode={effectiveViewMode}
            onViewModeChange={changeViewMode}
          />
        ) : activeStep === "lot" ? (
          <LotStep
            parcelNotice={!isRealAddressActive && <ParcelDataNotice parcel={activeParcel} />}
            parcelId={parcelId}
            onPresetChange={switchToPreset}
            sceneNode={sceneNode}
            viewMode={effectiveViewMode}
            onViewModeChange={changeViewMode}
            hasScan={Boolean(splatScene)}
            hasParcel={parcelResolved}
            monthlyRent={desktopDisclosure.rentLabel}
            addressFocusSignal={addressFocusSignal}
            parcelLoading={parcelLoading}
            parcelError={parcelError}
            onSelect={(found) => searchParcel(found.lat, found.lng, found.formattedAddress)}
            onSubmitText={(query) => searchByAddress(query)}
            onContinue={() => setActiveStep("feasibility")}
          />
        ) : activeStep === "feasibility" ? (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <SceneSection
                sceneNode={sceneNode}
                viewMode={effectiveViewMode}
                onViewModeChange={changeViewMode}
                hasScan={Boolean(splatScene)}
              />
              {certificateUnlocked && <PermitGuidePanel address={parcelName} />}
            </div>
            {desktopDisclosure.unlocked ? <ConstraintsPanel
              parcel={activeParcel}
              result={result}
              config={config}
              assumptions={assumptions}
              onAssumptionsChange={setAssumptions}
              onViewCertificate={() => setActiveStep("certificate")}
              projectBriefResponse={projectBriefResponse}
              projectBriefLoading={projectBriefLoading}
              projectBriefError={projectBriefError}
              onGenerateProjectBrief={handleGenerateProjectBrief}
              addressFocusSignal={addressFocusSignal}
            /> : <div className="min-h-0 w-full shrink-0 space-y-4 overflow-y-auto p-5 lg:w-[384px]">
              <AddressSearch
                onSelect={(found) => searchParcel(found.lat, found.lng, found.formattedAddress)}
                onSubmitText={searchByAddress}
                autoFocusSignal={addressFocusSignal}
                showPrivacyNote
              />
              {parcelLoading && <p role="status" className="text-xs text-lot-stone">Looking up property data…</p>}
              {parcelError && <p role="alert" className="text-xs text-status-blocked">{parcelError}</p>}
              <ParcelDataNotice parcel={activeParcel} />
              <StudioPreview result={result} onUnlock={() => setActiveStep("certificate")} stickyCta />
              <Button fullWidth variant="secondary" rightIcon={<ArrowRight size={16} />} onClick={() => setActiveStep("design")}>Next: design your backyard home</Button>
              {!user && <Button fullWidth variant="secondary" onClick={() => openSignup("post_result")}>Save this property — free account</Button>}
              {emailLinkCard}
            </div>}
          </div>
        ) : activeStep === "design" ? (
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <SceneSection
                sceneNode={sceneNode}
                viewMode={effectiveViewMode}
                onViewModeChange={changeViewMode}
                hasScan={Boolean(splatScene)}
              />
              {planBrowser}
              <details className="group border-t border-lot-line bg-lot-chalk">
                <summary className="flex min-h-14 cursor-pointer items-center justify-between px-6 text-sm font-semibold text-lot-ink motion-safe:transition-colors hover:bg-lot-surface focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-lot-orange-ink">
                  Browse designs
                  <span aria-hidden="true" className="group-open:rotate-45">+</span>
                </summary>
                <InspirationGalleryPanel
                  parcel={activeParcel}
                  config={config}
                  generatedConcepts={generatedConcepts}
                  onGenerationComplete={handleGenerationComplete}
                  onViewComparison={handleViewComparison}
                  styleMatchKey={styleMatchKey}
                  onApply={(item) => setConfig(configForInspirationItem(item, config))}
                />
              </details>
            </div>
            <FeasibilityInspector
              designOnly
              showWarnings={certificateUnlocked}
              parcelId={parcelId}
              config={config}
              assumptions={assumptions}
              result={result}
              onParcelChange={switchToPreset}
              onConfigChange={setConfig}
              onAssumptionsChange={setAssumptions}
              onReset={resetScenario}
              onGenerateReport={() => setActiveStep("certificate")}
              onSaveScenario={handleSaveScenario}
              savingScenario={savingScenario}
              saveNotice={saveNotice}
            />
          </div>
        ) : activeStep === "certificate" ? (
          <div className="flex-1 overflow-y-auto">
            <CertificatePanel
              emailLinkCard={emailLinkCard}
              recovery={certificateRecovery}
              parcel={activeParcel}
              result={result}
              feasibilityStatus={feasibilityStatus}
              parcelName={parcelName}
              onOpenCertificate={handleGenerateReport}
              onSearchAddress={handleChangeAddress}
              projectBrief={projectBrief}
              projectBriefSavedAt={projectBriefSavedAt}
              projectBriefPreview={projectBriefPreview}
              projectBriefLoading={projectBriefLoading}
              projectBriefError={projectBriefError}
              onGenerateProjectBrief={handleGenerateProjectBrief}
            />
          </div>
        ) : builderLeadOpen ? (
          // The connect form takes over the Builders step, as it does the Act
          // screen on mobile. Rendered after this section, it sat outside every
          // scrolling pane and the locked `main` clipped Submit off the screen.
          <div className="flex-1 overflow-y-auto">
            <BuilderLeadPanel
              open
              draft={leadDraft}
              onDraftChange={setBuilderLeadDraft}
              parcelKey={parcelId}
              parcel={activeParcel}
              config={config}
              assumptions={assumptions}
              result={result}
              signedIn={Boolean(user)}
              matches={builderMatches}
              onClose={closeBuilderLead}
              onSubmit={handleBuilderLeadSubmit}
              onRequestSignIn={() => openSignup("builder_connect")}
              accountEmail={user?.emailVerified ? user.email : null}
              onSendVerification={sendVerification}
              onCheckVerification={checkEmailVerification}
              accountPhone={user?.phoneNumber ?? null}
              phoneVerifier={phoneVerifier}
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <BuildersPanel
              parcelCity={activeParcel.city}
              parcelState={"state" in activeParcel ? String(activeParcel.state) : undefined}
              parcelCounty={"county" in activeParcel ? String(activeParcel.county) : undefined}
              feasibilityStatus={feasibilityStatus}
              onConnect={() => setBuilderLeadOpen(true)}
              connectRef={connectTriggerRef}
              partnerName={builderPartner?.name}
            />
          </div>
        )}
      </section>

      {reportOpen && certificateUnlocked && !isRealAddressActive && (
        <ReportPreview
          parcel={activeParcel}
          parcelName={parcelName}
          result={result}
          config={config}
          feasibilityStatus={feasibilityStatus}
          projectBrief={projectBrief}
              projectBriefSavedAt={projectBriefSavedAt}
          projectBriefLoading={projectBriefLoading}
          projectBriefError={projectBriefError}
          styleMatchConcept={activeStyleMatchConcept}
          onRetryProjectBrief={activeCheckoutUser ? handleRetryProjectBrief : undefined}
          onClose={() => setReportOpen(false)}
          onDownload={downloadReport}
          onExportCsv={exportCsv}
          onShare={handleShareLink}
          onConnectBuilders={() => {
            // The form lives in the Builders step; left open, the report
            // would cover it and the button would seem to do nothing.
            setReportOpen(false);
            setActiveStep("builders");
            setBuilderLeadOpen(true);
          }}
          shareNotice={shareNotice}
          autoFocus={reportAutoFocus}
        />
      )}
      {activeConcept && (
        <BeforeAfterBoard
          isOpen={isBoardOpen}
          onClose={() => setIsBoardOpen(false)}
          beforePhotoUrl={activeConcept.photoUrl || ""}
          afterConceptUrl={activeConcept.imagePath}
          styleName={activeConcept.style}
          matchPercentage={activeConcept.matchPercentage || 91}
          styleTraits={activeConcept.traits || []}
          lotSizeInfo={`${formatNumber(activeParcel.lotArea || 5200)} sf lot`}
          isAttached={!!activeConcept.isAttached}
          onToggleAttach={() => handleToggleAttach(activeConcept.id)}
          onRecast={handleRecast}
          onDelete={() => handleDeleteConcept(activeConcept.id)}
        />
      )}
    </StudioShell>
    <AuthModal
      isOpen={authPrompt?.open === true}
      initialMode="sign-up"
      analyticsSurface="studio"
      analyticsSource={authPrompt?.source ?? "unknown"}
      onClose={handleStudioAuthClose}
    />
    </>
  );
}

/** Canvas viewport shared by desktop and mobile studio layouts. */
function SceneViewport({
  sceneNode,
  viewMode,
  onViewModeChange,
  hasScan = false,
  flowLayout = false,
}: {
  sceneNode: React.ReactNode;
  viewMode: SceneViewMode;
  onViewModeChange: (mode: SceneViewMode) => void;
  hasScan?: boolean;
  flowLayout?: boolean;
}) {
  return (
    <div data-testid="scene-viewport" className={`relative flex flex-1 flex-col ${flowLayout ? (viewMode === "3d" || viewMode === "scan" ? "h-auto min-h-0" : "h-[58dvh] min-h-[500px]") : (viewMode === "3d" || viewMode === "scan" ? "h-auto min-h-0" : "min-h-[clamp(460px,65dvh,700px)]")}`}>
      <SceneViewToggle mode={viewMode} onChange={onViewModeChange} hasScan={hasScan} />
      <div className="flex min-h-0 flex-1 flex-col">{sceneNode}</div>
    </div>
  );
}

/** Shared parcel-scene panel used by the working studio steps. */
function SceneSection({
  sceneNode,
  viewMode,
  onViewModeChange,
  hasScan = false,
}: {
  sceneNode: React.ReactNode;
  viewMode: SceneViewMode;
  onViewModeChange: (mode: SceneViewMode) => void;
  hasScan?: boolean;
}) {
  return (
    // The stage grows into whatever height its column leaves free, so the model
    // fills the workspace instead of leaving chalk below it. Content that
    // follows (permit guide, design gallery) shrinks it back to the floor. The
    // floor is explicit on desktop: the scene's percentage heights make the
    // automatic (content) minimum circular, and the stage would never shrink.
    <section
      id={MODEL_STAGE_ID}
      aria-label="Parcel massing scene"
      className="lf-entrance flex flex-1 shrink-0 flex-col border-b border-lot-line bg-lot-ink lg:min-h-[clamp(480px,72dvh,720px)] lg:border-b-0 lg:border-r"
    >
      <SceneViewport
        sceneNode={sceneNode}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
        hasScan={hasScan}
      />
    </section>
  );
}

/** Floating 3D/Aerial lens switch kept visually inside the parcel canvas. */
function SceneViewToggle({
  mode,
  onChange,
  hasScan = false,
}: {
  mode: SceneViewMode;
  onChange: (mode: SceneViewMode) => void;
  hasScan?: boolean;
}) {
  const options: SceneViewMode[] = ["3d"];
  if (hasScan) options.push("scan");
  options.push("neighborhood", "aerial", "terrain");

  const { groupProps, getRadioProps } = useRadioGroup({
    value: mode,
    onChange,
    values: options,
  });

  return (
    <div
      className="pointer-events-auto flex flex-wrap shrink-0 items-center gap-1 border-b border-lot-line bg-lot-chalk px-2 py-1"
      aria-label="Parcel view"
      {...groupProps}
    >
      <Button
        type="button"
        size="xs"
        variant={mode === "3d" ? "selected" : "ghost"}
        {...getRadioProps("3d")}
        className={`h-11 px-3.5 focus-visible:ring-offset-lot-chalk ${
          mode === "3d" ? "" : "text-lot-ink hover:bg-lot-stone-soft"
        }`}
      >
        3D model
      </Button>
      {hasScan && (
        <Button
          type="button"
          size="xs"
          variant={mode === "scan" ? "selected" : "ghost"}
          {...getRadioProps("scan")}
          className={`h-11 px-3.5 focus-visible:ring-offset-lot-chalk ${
            mode === "scan" ? "" : "text-lot-ink hover:bg-lot-stone-soft"
          }`}
        >
          Scan{" "}
          <span className="ml-1 rounded-control bg-lot-ink px-1 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-lot-chalk">
            Beta
          </span>
        </Button>
      )}
      <Button
        type="button"
        size="xs"
        variant={mode === "neighborhood" ? "selected" : "ghost"}
        {...getRadioProps("neighborhood")}
        className={`h-11 px-3.5 focus-visible:ring-offset-lot-chalk ${
          mode === "neighborhood" ? "" : "text-lot-ink hover:bg-lot-stone-soft"
        }`}
      >
        Neighborhood
      </Button>
      <Button
        type="button"
        size="xs"
        variant={mode === "aerial" ? "selected" : "ghost"}
        {...getRadioProps("aerial")}
        className={`h-11 px-3.5 focus-visible:ring-offset-lot-chalk ${
          mode === "aerial" ? "" : "text-lot-ink hover:bg-lot-stone-soft"
        }`}
      >
        Aerial
      </Button>
      <Button type="button" size="xs" variant={mode === "terrain" ? "selected" : "ghost"} {...getRadioProps("terrain")} className="h-11 px-3.5 focus-visible:ring-offset-lot-chalk">
        Terrain
      </Button>
    </div>
  );
}

/** Props for {@link LotStep}. */
interface LotStepProps {
  parcelNotice?: ReactNode;
  parcelId: string;
  onPresetChange: (id: string) => void;
  sceneNode: React.ReactNode;
  viewMode: SceneViewMode;
  onViewModeChange: (mode: SceneViewMode) => void;
  hasScan?: boolean;
  hasParcel: boolean;
  monthlyRent: string;
  addressFocusSignal: number;
  parcelLoading: boolean;
  parcelError: string | null;
  onSelect: (found: AddressSearchResult) => void;
  onSubmitText: (query: string) => void;
  onContinue: () => void;
}

/**
 * Step 1 — the value hook. The address search leads (survey instrument), the
 * parcel renders below, and once a lot resolves the income figure appears with a
 * one-tap path onward to Feasibility & Rules.
 */
function LotStep({
  parcelNotice,
  parcelId,
  onPresetChange,
  sceneNode,
  viewMode,
  onViewModeChange,
  hasScan = false,
  hasParcel,
  monthlyRent,
  addressFocusSignal,
  parcelLoading,
  parcelError,
  onSelect,
  onSubmitText,
  onContinue,
}: LotStepProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="border-b border-lot-line bg-lot-chalk px-6 py-8 lg:px-10">
        <p className="lf-kicker text-lot-orange-ink">Step 1 · Your Lot</p>
        <h2 className="lf-section-heading mt-2 text-lot-ink">Start with your address.</h2>
        <p className="lf-body mt-2 max-w-[60ch] text-lot-stone">
          We&rsquo;ll check available parcel records and market rents. Local zoning and setbacks may need confirmation.
        </p>
        <div className="mt-5 max-w-xl">
          <AddressSearch onSelect={onSelect} onSubmitText={onSubmitText} autoFocusSignal={addressFocusSignal} showPrivacyNote />
          {parcelLoading && (
            <div role="status" aria-live="polite" className="mt-2 flex items-center gap-2 rounded-none border border-lot-line bg-lot-surface px-3 py-2 text-xs text-lot-stone">
              <span aria-hidden="true" className="block h-3.5 w-3.5 motion-safe:animate-spin rounded-full border-2 border-lot-line border-t-lot-orange" />
              Looking up property data…
            </div>
          )}
          {parcelError && (
            <div
              role="alert"
              className="mt-2 flex items-start gap-2 rounded-none border border-status-blocked/40 bg-status-blocked-soft p-3 text-xs text-status-blocked"
            >
              <Search size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              {parcelError}
            </div>
          )}
        </div>
        <details className="mt-4 max-w-xl border-y border-lot-line">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-lot-ink motion-safe:transition-colors hover:text-lot-orange-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-lot-orange-ink">Try a sample property</summary>
          <label className="block pb-4 text-sm text-lot-stone">
            Sample Property
            <Select name="parcelPreset" autoComplete="off" value={parcelId} onChange={(event) => onPresetChange(event.target.value)} className="mt-2 block">
              {demoPresets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name} ({formatNumber(preset.lotArea)} sf)</option>)}
            </Select>
          </label>
        </details>
        {parcelNotice}
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            {hasParcel && <div>
              <p className="lf-kicker-dense text-lot-stone">If built</p>
              <p className="mt-0.5 font-display text-xl font-semibold tabular-nums text-lot-ink">{monthlyRent}<span className="ml-2 text-sm font-normal">/mo</span></p>
            </div>}
            <Button variant="commit" rightIcon={<ArrowRight size={16} />} onClick={onContinue}>
              Continue to rules &amp; fit
            </Button>
          </div>
      </div>
      <SceneSection sceneNode={sceneNode} viewMode={viewMode} onViewModeChange={onViewModeChange} hasScan={hasScan} />
    </div>
  );
}
