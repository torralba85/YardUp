/**
 * Pure domain boundary shared between the web app (`lib/`) and the native
 * Android app (`mobile/`).
 *
 * Every re-exported module here has been audited to have zero DOM, Next.js,
 * browser-only storage, or Firebase Web SDK runtime requirements so Metro and
 * strict mobile TypeScript compile and execute it directly.
 */

export * from "../../lib/adu-mesh-data";
export * from "../../lib/adu-setbacks";
export * from "../../lib/address-validation";
export * from "../../lib/certificate-pricing";
export * from "../../lib/commerce/products";
export * from "../../lib/design-tokens";
export * from "../../lib/estimated-parcel";
export * from "../../lib/feasibility";
export * from "../../lib/feasibility-disclosure";
export * from "../../lib/feasibility-verdict";
export * from "../../lib/fire-hazard";
export * from "../../lib/geocode-api";
export * from "../../lib/guest-lookup";
export * from "../../lib/legal-consent";
export * from "../../lib/parcel-confidence";
export * from "../../lib/parcel-geometry";
export * from "../../lib/parcel-terrain";
export type {
  ExistingBuildingGeometry,
  FireHazardZone,
  GeoJsonPolygon,
  LiveParcelData,
  ParcelDataQuality,
  ParcelEvidenceField,
  ParcelFireHazard,
  ParcelPermitAuthority,
} from "../../lib/parcel-types";
export { enrichStreetAddress } from "../../lib/server/address-match";
export * from "../../lib/placement-validation";
export * from "../../lib/preapproved-plans";
export * from "../../lib/regulations-data";
export * from "../../lib/saved-scenarios";
export * from "../../lib/scene-model";
export * as scenePlacement from "../../lib/scene-placement";
export * as scenarioValidation from "../../lib/scenario-validation";
export * from "../../lib/studio-measurement";
export * from "../../lib/zoning";
