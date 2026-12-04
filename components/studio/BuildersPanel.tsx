"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import { Hammer, MapPin } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { AuthModal } from "@/components/auth/AuthModal";
import { Button } from "@/components/ui/Button";
import { StatusChip } from "@/components/ui/StatusChip";
import { fetchActiveBuilders } from "@/lib/marketplace-firestore";
import { getMatchedBuilders } from "@/lib/marketplace";
import type { BuilderDirectoryProfile } from "@/lib/marketplace-types";
import {
  trackBuilderMatchesViewed,
  getBuilderMatchBucket,
  extractStateCode,
  type FeasibilityStatus,
} from "@/lib/analytics/events";

/** Props for {@link BuildersPanel}. */
export interface BuildersPanelProps {
  /** The active parcel's `"City, ST"` string, used for service-area matching. */
  parcelCity: string;
  parcelState?: string;
  parcelCounty?: string;
  /** Open the connect-with-builders flow (the existing BuilderLeadPanel). */
  onConnect: () => void;
  /** Feasibility status of the current scenario. */
  feasibilityStatus?: FeasibilityStatus;
  /** The connect button, so focus can return to it when the form closes. */
  connectRef?: Ref<HTMLButtonElement>;
  /**
   * A partner network that serves this lot (flag-gated, see
   * `lib/partner-referrals.ts`). Connecting stays open without LotFoundry
   * builders, because the form can send the project to the partner instead.
   */
  partnerName?: string;
}

/**
 * Step 5 — the Builders destination. Shows the matched local builders for the
 * active parcel (company, license-information marker, service areas — never contact info,
 * which stays behind the paid referral), an honest zero-state when none serve
 * the area yet, and a sign-in prompt for guests. The connect CTA hands off to
 * the existing {@link BuilderLeadPanel} flow, which creates the referral that
 * builders pay to unlock.
 */
export default function BuildersPanel({
  parcelCity,
  parcelState,
  parcelCounty,
  onConnect,
  feasibilityStatus = "unknown",
  connectRef,
  partnerName,
}: BuildersPanelProps) {
  const { user } = useAuth();
  const [builders, setBuilders] = useState<BuilderDirectoryProfile[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [authOpen, setAuthOpen] = useState(false);
  const hasTrackedParcelRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user || builders === null) return;
    if (hasTrackedParcelRef.current === parcelCity) return;
    hasTrackedParcelRef.current = parcelCity;

    const matchedList = getMatchedBuilders(builders, { city: parcelCity, state: parcelState, county: parcelCounty });
    const stateCode = extractStateCode({ city: parcelCity });

    trackBuilderMatchesViewed({
      builder_match_bucket: getBuilderMatchBucket(matchedList.length),
      state_code: stateCode,
      feasibility_status: feasibilityStatus,
    });
  }, [user, builders, parcelCity, parcelState, parcelCounty, feasibilityStatus]);

  useEffect(() => {
    let cancelled = false;
    // Intentional sync reset: clear any prior identity's list before the guest
    // branch renders or a re-fetch begins (mirrors the URL-hydration pattern).
    /* eslint-disable-next-line react-hooks/set-state-in-effect */
    setBuilders(null);
    setLoadError(false);
    if (!user) return;
    fetchActiveBuilders()
      .then((all) => {
        if (!cancelled) setBuilders(all);
      })
      .catch(() => {
        if (!cancelled) {
          setBuilders([]);
          setLoadError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, reloadNonce]);

  const loading = Boolean(user) && builders === null;
  const matched = builders ? getMatchedBuilders(builders, { city: parcelCity, state: parcelState, county: parcelCounty }) : [];
  const noneMatched = Boolean(user) && builders !== null && matched.length === 0;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="text-center">
        <p className="lf-kicker text-lot-orange-ink">Step 5 · Builders</p>
        <h2 className="lf-section-heading mt-2 text-lot-ink">Connect with local builders.</h2>
        <p className="lf-body mx-auto mt-2 max-w-md text-lot-stone">
          Share your concept with registered builders in your area. They may reach out with quotes and next steps.
        </p>
      </div>

      {!user ? (
        <div className="flex flex-col items-center gap-3 rounded-none border border-lot-line bg-lot-chalk p-6 text-center">
          {/* Guests get one action, "Connect with builders" below: the form keeps
              what they type and asks them to sign in when they send. A second
              primary "Sign in" button here competed with it (2026-11-27 audit). */}
          <p className="lf-body-sm text-lot-stone">
            Fill in the short form below and sign in when you send it. It&apos;s free, and what you type is kept.
          </p>
          <Button variant="ghost" size="sm" onClick={() => setAuthOpen(true)} className="text-lot-orange-ink underline underline-offset-4 hover:bg-transparent hover:text-lot-ink">
            Already have an account? Sign in to see matched builders
          </Button>
        </div>
      ) : loading ? (
        <div
          role="status"
          aria-busy="true"
          className="flex items-center justify-center gap-2 rounded-none border border-lot-line bg-lot-chalk p-6 text-sm text-lot-stone"
        >
          <span aria-hidden="true" className="block h-4 w-4 motion-safe:animate-spin rounded-full border-2 border-lot-line border-t-lot-orange" />
          Finding builders near you…
        </div>
      ) : noneMatched ? (
        <div
          role={loadError ? "alert" : "status"}
          aria-live={loadError ? undefined : "polite"}
          className="rounded-none border border-lot-line bg-lot-surface p-6 text-center"
        >
          <p className="text-sm font-semibold text-lot-ink">
            {loadError
              ? "Couldn't load registered builders."
              : `No ${partnerName ? "LotFoundry " : ""}builders are registered for ${parcelCity} yet.`}
          </p>
          <p className="lf-body-sm mt-1 text-lot-stone">
            {loadError
              ? "Check your connection and try loading the directory again."
              : partnerName
                ? `You can send your project to ${partnerName}, an independent contractor-matching service that serves this area.`
                : "Use your Certificate brief and 12-item scope checklist to compare quotes from any local contractor, or save this concept and check back as builders join."}
          </p>
          {loadError ? (
            <div className="mt-4">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setReloadNonce((n) => n + 1)}
              >
                Try again
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <p className="text-center lf-kicker text-lot-stone">
            {matched.length} builder{matched.length === 1 ? "" : "s"} serve{matched.length === 1 ? "s" : ""}{" "}
            {parcelCity}
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {matched.map((b) => (
              <li key={b.id} className="rounded-none border border-lot-line bg-lot-chalk p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words text-sm font-semibold text-lot-ink">{b.companyName}</span>
                  {b.licensed ? (
                    <StatusChip status="clear" label="License provided" size="sm" className="shrink-0" />
                  ) : null}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {(b.serviceAreas || []).slice(0, 3).map((area) => (
                    <span
                      key={area.key}
                      className="inline-flex items-center gap-1 rounded-none border border-lot-line bg-lot-surface px-1.5 py-0.5 font-sans text-[11px] text-lot-stone"
                    >
                      <MapPin size={10} aria-hidden />
                      {area.scope === "state" ? "Entire state" : area.county ? `${area.county} County` : area.city}, {area.state}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="flex flex-col items-center gap-2.5">
        <Button
          variant="commit"
          size="lg"
          leftIcon={<Hammer size={17} />}
          onClick={onConnect}
          ref={connectRef}
          disabled={Boolean(user) && !partnerName && (loading || noneMatched)}
        >
          Connect with builders
        </Button>
        <p className="lf-caption text-center text-lot-stone">
          Free for homeowners — builders pay LotFoundry for the introduction, never you. Builder registration and license information are not guarantees of licensing, insurance, qualifications, availability, or work quality.{" "}
          {partnerName
            ? `Your contact details are only shared with the builders or partner you choose; ${partnerName} may pay LotFoundry a referral fee that doesn't change what you pay.`
            : "Your contact details are only shared with builders you choose to hear from."}
        </p>
      </div>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
