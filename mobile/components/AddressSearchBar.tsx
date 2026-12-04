import { type ComponentRef, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { StructuredAddressPrediction } from "../lib/api-client";
import type { ParcelLookupApi } from "../lib/parcel/parcel-lookup";
import { evaluateClientInputReadiness } from "../lib/shared-core";
import { THEME } from "../lib/theme";
import { Button } from "./Button";

const chalk = THEME.surfaces.chalk;
const DEBOUNCE_MS = 280;
const MIN_SUGGEST_CHARS = 3;

export interface AddressSearchBarProps {
  api: ParcelLookupApi;
  signedIn: boolean;
  loading: boolean;
  initialValue?: string;
  guestLookupsRemaining: number;
  onSubmitAddress: (query: string, placeId?: string) => void;
}

/**
 * Native address search input with client-side readiness guidance and
 * signed-in debounced autocomplete via `/api/suggest`.
 *
 * Parity with web `AddressSearch.tsx`:
 * - Autocomplete suggestions run only for signed-in users (metered quota).
 * - Guests submit free text directly through the keyless lookup chain.
 * - Every interactive target clears 48dp and preserves dynamic font scaling.
 */
export function AddressSearchBar({
  api,
  signedIn,
  loading,
  initialValue = "",
  guestLookupsRemaining,
  onSubmitAddress,
}: AddressSearchBarProps) {
  const [query, setQuery] = useState(initialValue);
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<StructuredAddressPrediction[]>([]);
  // The text the shown suggestions were fetched for. Rows from an older query are
  // hidden as soon as the input changes, so a tap can't submit a stale place.
  const [suggestionsFor, setSuggestionsFor] = useState("");
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [emptyError, setEmptyError] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const pickedTextRef = useRef("");

  const readiness = useMemo(() => evaluateClientInputReadiness(query), [query]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!signedIn || loading || trimmed.length < MIN_SUGGEST_CHARS || trimmed === pickedTextRef.current) {
      setSuggestions([]);
      setDropdownOpen(false);
      setSuggestLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      setSuggestLoading(true);
      void api
        .suggestAddresses(trimmed, controller.signal)
        .then((response) => {
          if (!active) return;
          const items: StructuredAddressPrediction[] =
            response.predictions && response.predictions.length > 0
              ? response.predictions
              : response.suggestions.map((text) => ({ text }));
          setSuggestions(items);
          setSuggestionsFor(trimmed);
          setDropdownOpen(items.length > 0);
        })
        .catch(() => {
          if (!active) return;
          setSuggestions([]);
          setDropdownOpen(false);
        })
        .finally(() => {
          if (active) setSuggestLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, loading, query, signedIn]);

  const handleSubmit = () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setEmptyError(true);
      inputRef.current?.focus();
      return;
    }
    setEmptyError(false);
    setDropdownOpen(false);
    // Treat submitted text like a pick: the suggestion effect re-runs when `loading`
    // flips back, and must not spend another metered /api/suggest call on it.
    pickedTextRef.current = trimmed;
    Keyboard.dismiss();
    onSubmitAddress(trimmed);
  };

  const handlePickSuggestion = (prediction: StructuredAddressPrediction) => {
    pickedTextRef.current = prediction.text;
    setQuery(prediction.text);
    setEmptyError(false);
    setSuggestions([]);
    setDropdownOpen(false);
    Keyboard.dismiss();
    onSubmitAddress(prediction.text, prediction.placeId);
  };

  const handleClear = () => {
    pickedTextRef.current = "";
    setQuery("");
    setSuggestions([]);
    setDropdownOpen(false);
    setEmptyError(false);
  };

  return (
    <View style={styles.container}>
      <Text nativeID="address-input-label" style={styles.label}>
        Property address
      </Text>
      <View
        style={[
          styles.inputRow,
          focused && styles.inputRowFocused,
          emptyError && styles.inputRowError,
        ]}
      >
        <TextInput
          ref={inputRef}
          accessibilityLabel="Property street address"
          accessibilityLabelledBy="address-input-label"
          accessibilityHint="Enter street number, street name, city, and state to check backyard home feasibility."
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="street-address"
          editable={!loading}
          placeholder="1234 Oak St, San Diego, CA"
          placeholderTextColor={chalk.muted}
          returnKeyType="search"
          style={styles.input}
          value={query}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={handleSubmit}
          onChangeText={(next) => {
            if (next.trim() !== pickedTextRef.current) {
              pickedTextRef.current = "";
            }
            setQuery(next);
            if (emptyError && next.trim().length > 0) {
              setEmptyError(false);
            }
          }}
        />
        {suggestLoading ? (
          <View style={styles.trailingSlot}>
            <ActivityIndicator size="small" color={chalk.muted} />
          </View>
        ) : !loading && query.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear address"
            hitSlop={4}
            onPress={handleClear}
            style={({ pressed }) => [
              styles.clearButton,
              pressed && styles.clearButtonPressed,
            ]}
          >
            <Text aria-hidden style={styles.clearText}>
              ×
            </Text>
          </Pressable>
        ) : null}
      </View>

      {emptyError ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.errorText}>
          ! Enter a street address with city and state first.
        </Text>
      ) : query.trim().length > 0 && !readiness.isCompleteCandidate ? (
        <Text accessibilityLiveRegion="polite" style={styles.hintText}>
          {readiness.summaryLabel}
        </Text>
      ) : null}

      {dropdownOpen && suggestions.length > 0 && suggestionsFor === query.trim() ? (
        <View
          accessibilityRole="list"
          accessibilityLabel="Address suggestions"
          style={styles.dropdown}
        >
          {suggestions.map((item, idx) => (
            <Pressable
              key={item.placeId ?? `${item.text}-${idx}`}
              accessibilityRole="button"
              accessibilityLabel={`Select address ${item.text}`}
              onPress={() => handlePickSuggestion(item)}
              style={({ pressed }) => [
                styles.suggestionRow,
                idx > 0 && styles.suggestionDivider,
                pressed && styles.suggestionPressed,
              ]}
            >
              <Text style={styles.suggestionText}>{item.text}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Button
        label={loading ? "Checking lot…" : "Check this lot"}
        loading={loading}
        accessibilityHint="Looks up parcel boundaries, setbacks, and backyard home feasibility."
        onPress={handleSubmit}
        style={styles.submitButton}
      />

      <Text style={styles.privacyNote}>
        {signedIn
          ? "Address searches check public parcel and zoning records for your lot."
          : `${guestLookupsRemaining} free address ${guestLookupsRemaining === 1 ? "check" : "checks"} left without an account. Your searched address is not stored on this device.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: THEME.spacing.sm,
  },
  label: {
    ...THEME.typography.label,
    color: chalk.ink,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: THEME.minTouchTargetDp,
    borderWidth: 1,
    borderColor: chalk.muted,
    borderRadius: THEME.radii.control,
    backgroundColor: chalk.paper,
    paddingLeft: THEME.spacing.md,
    paddingRight: THEME.spacing.xs,
  },
  inputRowFocused: {
    borderColor: chalk.ink,
    borderWidth: 2,
  },
  inputRowError: {
    borderColor: chalk.status.blocked,
    borderWidth: 2,
  },
  input: {
    flex: 1,
    ...THEME.typography.body,
    color: chalk.ink,
    minHeight: THEME.minTouchTargetDp,
    paddingVertical: THEME.spacing.sm,
  },
  trailingSlot: {
    minWidth: THEME.minTouchTargetDp,
    minHeight: THEME.minTouchTargetDp,
    alignItems: "center",
    justifyContent: "center",
  },
  clearButton: {
    minWidth: THEME.minTouchTargetDp,
    minHeight: THEME.minTouchTargetDp,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: THEME.radii.control,
  },
  clearButtonPressed: {
    backgroundColor: chalk.surface,
  },
  clearText: {
    ...THEME.typography.title,
    color: chalk.muted,
  },
  hintText: {
    ...THEME.typography.micro,
    color: chalk.muted,
  },
  errorText: {
    ...THEME.typography.micro,
    color: chalk.status.blocked,
    fontWeight: "600",
  },
  dropdown: {
    borderWidth: 1,
    borderColor: chalk.ink,
    borderRadius: THEME.radii.surface,
    backgroundColor: chalk.paper,
  },
  suggestionRow: {
    minHeight: THEME.minTouchTargetDp,
    justifyContent: "center",
    paddingHorizontal: THEME.spacing.md,
    paddingVertical: THEME.spacing.sm,
  },
  suggestionDivider: {
    borderTopWidth: 1,
    borderTopColor: chalk.line,
  },
  suggestionPressed: {
    backgroundColor: chalk.surface,
  },
  suggestionText: {
    ...THEME.typography.body,
    color: chalk.ink,
  },
  submitButton: {
    marginTop: THEME.spacing.xs,
  },
  privacyNote: {
    ...THEME.typography.micro,
    color: chalk.muted,
  },
});
