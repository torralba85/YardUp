import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ApiClientError } from "../api-client";
import { useAuth } from "../auth/AuthProvider";
import { apiClient } from "../auth/native-session";
import {
  GUEST_LOOKUP_LIMIT,
  buildEstimatedParcel,
  defaultAduConfig,
  defaultFinancialAssumptions,
  type ADUConfig,
  type FinancialAssumptions,
  type ParcelPreset,
} from "../shared-core";
import {
  buildParcelFeasibilityViewModel,
  type AnyParcel,
  type ParcelFeasibilityViewModel,
  type ParcelMode,
} from "./feasibility-presentation";
import {
  createHydratedGuestLookupStore,
  type HydratedGuestLookupStore,
} from "./guest-store";
import {
  ParcelLookupError,
  classifyLookupError,
  resolveParcelFromAddress,
  type GeocodedFallbackLocation,
  type ParcelLookupApi,
  type ParcelLookupErrorKind,
} from "./parcel-lookup";

export const GUEST_LIMIT_MESSAGE =
  `You've used your ${GUEST_LOOKUP_LIMIT} free address checks. Sign in with Google to check more addresses and get address autocomplete.`;

export interface LastLookupRequest {
  query: string;
  placeId?: string;
}

export interface ParcelContextValue {
  parcel: AnyParcel | null;
  parcelMode: ParcelMode;
  viewModel: ParcelFeasibilityViewModel | null;
  aduConfig: ADUConfig;
  assumptions: FinancialAssumptions;
  loading: boolean;
  error: string | null;
  errorKind: ParcelLookupErrorKind | null;
  errorRetryable: boolean;
  geocodedFallback: GeocodedFallbackLocation | null;
  guestLookupsRemaining: number;
  guestStoreHydrated: boolean;
  authRequired: boolean;
  lastQuery: string | null;
  api: ParcelLookupApi;
  searchAddress(query: string, placeId?: string): Promise<boolean>;
  retryLastLookup(): Promise<boolean>;
  applyEstimatedFallback(): boolean;
  selectPreset(preset: ParcelPreset): void;
  clearError(): void;
  clearParcel(): void;
  setAduConfig(next: ADUConfig): void;
  setAssumptions(next: FinancialAssumptions): void;
}

const ParcelContext = createContext<ParcelContextValue | undefined>(undefined);

const defaultGuestStore = createHydratedGuestLookupStore(AsyncStorage);

export interface ParcelProviderProps {
  children: ReactNode;
  api?: ParcelLookupApi;
  guestStore?: HydratedGuestLookupStore;
}

/**
 * Native parcel & feasibility workspace state.
 *
 * Parity with web `ParcelProvider`:
 * - Guests get `GUEST_LOOKUP_LIMIT` (3) real address lookups persisted locally
 *   (count only, never the searched address). Failed lookups never consume a try.
 * - Signing in resets the guest counter so a member who signs out is never stuck.
 * - Generation counters cancel stale in-flight lookups on re-search, preset pick or clear.
 *   A guest lookup still in flight when the user signs in never spends a try.
 */
export function ParcelProvider({
  children,
  api = apiClient,
  guestStore = defaultGuestStore,
}: ParcelProviderProps) {
  const { status, user } = useAuth();
  const signedIn = status === "signed-in" && Boolean(user);

  const [parcel, setParcel] = useState<AnyParcel | null>(null);
  const [parcelMode, setParcelMode] = useState<ParcelMode>("empty");
  const [aduConfig, setAduConfig] = useState<ADUConfig>(defaultAduConfig);
  const [assumptions, setAssumptions] = useState<FinancialAssumptions>(
    defaultFinancialAssumptions,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<ParcelLookupErrorKind | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(false);
  const [geocodedFallback, setGeocodedFallback] =
    useState<GeocodedFallbackLocation | null>(null);
  const [authRequired, setAuthRequired] = useState(false);
  const [lastQuery, setLastQuery] = useState<string | null>(null);

  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const lastRequestRef = useRef<LastLookupRequest | null>(null);
  // Current auth state for lookups that resolve after it changed (see consume below).
  const signedInRef = useRef(signedIn);

  useEffect(() => {
    signedInRef.current = signedIn;
  }, [signedIn]);

  useEffect(() => {
    void guestStore.hydrate();
  }, [guestStore]);

  const guestLookupsRemaining = useSyncExternalStore(
    guestStore.subscribe,
    () => guestStore.remaining(),
  );
  const guestStoreHydrated = useSyncExternalStore(
    guestStore.subscribe,
    () => guestStore.isHydrated(),
  );

  // Signing in retires the guest allowance in external storage.
  useEffect(() => {
    if (signedIn) {
      guestStore.reset();
    }
  }, [signedIn, guestStore]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const searchAddress = useCallback(
    async (query: string, placeId?: string): Promise<boolean> => {
      const trimmed = query.trim();
      if (!trimmed) {
        setError("Enter a street address with city and state to check a lot.");
        setErrorKind("not-found");
        setErrorRetryable(false);
        return false;
      }

      lastRequestRef.current = { query: trimmed, placeId };
      setLastQuery(trimmed);

      if (!signedIn) {
        await guestStore.hydrate();
        if (!guestStore.canLookup()) {
          setAuthRequired(true);
          setError(GUEST_LIMIT_MESSAGE);
          setErrorKind("auth-required");
          setErrorRetryable(false);
          setGeocodedFallback(null);
          return false;
        }
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const generation = ++generationRef.current;

      setAuthRequired(false);
      setLoading(true);
      setError(null);
      setErrorKind(null);
      setErrorRetryable(false);
      setGeocodedFallback(null);

      try {
        const resolved = await resolveParcelFromAddress({
          api,
          query: trimmed,
          signedIn,
          placeId,
          signal: controller.signal,
        });
        if (generation !== generationRef.current) return false;
        // Consume a guest try only after the lookup resolves cleanly, and not if the user
        // signed in while it was in flight (sign-in has already reset the allowance).
        if (!signedIn && !signedInRef.current) {
          guestStore.consume();
        }
        setParcel(resolved.parcel);
        setParcelMode("live");
        setLastQuery(resolved.resolvedAddress);
        return true;
      } catch (caught) {
        if (generation !== generationRef.current) return false;
        if (caught instanceof ApiClientError && caught.code === "ABORTED") {
          return false;
        }
        const classified = classifyLookupError(caught);
        setError(classified.userMessage);
        setErrorKind(classified.kind);
        setErrorRetryable(classified.retryable);
        if (caught instanceof ParcelLookupError && caught.geocodedFallback) {
          setGeocodedFallback(caught.geocodedFallback);
        }
        if (classified.kind === "auth-required") {
          setAuthRequired(true);
        }
        return false;
      } finally {
        if (generation === generationRef.current) {
          setLoading(false);
        }
      }
    },
    [api, guestStore, signedIn],
  );

  const retryLastLookup = useCallback(async (): Promise<boolean> => {
    const req = lastRequestRef.current;
    if (!req) return false;
    return searchAddress(req.query, req.placeId);
  }, [searchAddress]);

  const applyEstimatedFallback = useCallback((): boolean => {
    if (!geocodedFallback) return false;
    const estimated = buildEstimatedParcel(geocodedFallback);
    setParcel(estimated);
    setParcelMode("estimated");
    setError(null);
    setErrorKind(null);
    setErrorRetryable(false);
    setGeocodedFallback(null);
    return true;
  }, [geocodedFallback]);

  const selectPreset = useCallback((preset: ParcelPreset) => {
    abortRef.current?.abort();
    generationRef.current += 1;
    setLoading(false);
    setError(null);
    setErrorKind(null);
    setErrorRetryable(false);
    setGeocodedFallback(null);
    setAuthRequired(false);
    setParcel(preset);
    setParcelMode("preset");
    setLastQuery(`${preset.address}, ${preset.city}`);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setErrorKind(null);
    setErrorRetryable(false);
    setGeocodedFallback(null);
    setAuthRequired(false);
  }, []);

  const clearParcel = useCallback(() => {
    abortRef.current?.abort();
    generationRef.current += 1;
    setLoading(false);
    setParcel(null);
    setParcelMode("empty");
    setError(null);
    setErrorKind(null);
    setErrorRetryable(false);
    setGeocodedFallback(null);
  }, []);

  const viewModel = useMemo(
    () =>
      parcel ? buildParcelFeasibilityViewModel(parcel, aduConfig, assumptions) : null,
    [parcel, aduConfig, assumptions],
  );

  const effectiveAuthRequired = !signedIn && authRequired;
  const effectiveErrorKind =
    signedIn && errorKind === "auth-required" ? null : errorKind;
  const effectiveError =
    signedIn && errorKind === "auth-required" ? null : error;

  const value = useMemo<ParcelContextValue>(
    () => ({
      parcel,
      parcelMode,
      viewModel,
      aduConfig,
      assumptions,
      loading,
      error: effectiveError,
      errorKind: effectiveErrorKind,
      errorRetryable,
      geocodedFallback,
      guestLookupsRemaining,
      guestStoreHydrated,
      authRequired: effectiveAuthRequired,
      lastQuery,
      api,
      searchAddress,
      retryLastLookup,
      applyEstimatedFallback,
      selectPreset,
      clearError,
      clearParcel,
      setAduConfig,
      setAssumptions,
    }),
    [
      parcel,
      parcelMode,
      viewModel,
      aduConfig,
      assumptions,
      loading,
      effectiveError,
      effectiveErrorKind,
      errorRetryable,
      geocodedFallback,
      guestLookupsRemaining,
      guestStoreHydrated,
      effectiveAuthRequired,
      lastQuery,
      api,
      searchAddress,
      retryLastLookup,
      applyEstimatedFallback,
      selectPreset,
      clearError,
      clearParcel,
    ],
  );

  return <ParcelContext.Provider value={value}>{children}</ParcelContext.Provider>;
}

export function useParcel(): ParcelContextValue {
  const value = useContext(ParcelContext);
  if (!value) throw new Error("useParcel must be used within a ParcelProvider");
  return value;
}
