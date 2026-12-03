/**
 * Chula Vista ADU jurisdiction content.
 *
 * Primary sources: City of Chula Vista Ordinance No. 3592 (adopted April 15,
 * 2025, repealing former CVMC §§ 19.58.022 and 19.58.023 so the city defers
 * directly to California Government Code §§ 66314–66323), Development Services
 * ADU program materials, and council-authorized preapproved standard plans.
 * Figures verified against those publications; unsourced totals are omitted.
 *
 * @module adu/ca/chula-vista
 */
import type { JurisdictionContent } from "@/lib/adu/types";

export const chulaVista: JurisdictionContent = {
  state: "ca",
  stateName: "California",
  city: "Chula Vista",
  slug: "chula-vista",
  county: "San Diego County",
  asOf: "2026-11-13",
  published: "2026-09-18",
  metaTitle: "Chula Vista ADU Rules (2026): Size, Setbacks & Permits",
  metaDescription:
    "Chula Vista ADU rules follow state law (Ord. 3592): up to 1,200 sq ft detached, 4 ft setbacks, preapproved plans & flat review fee. Check your lot.",
  introAnswer: [
    "Yes. Chula Vista allows at least one detached ADU plus one junior ADU on virtually every single-family lot. In April 2025, Ordinance No. 3592 repealed Chula Vista's standalone ADU/JADU municipal code sections (former CVMC §§ 19.58.022–19.58.023) so the city defers directly to California state ADU law (Gov. Code §§ 66314–66323), allowing detached units up to 1,200 square feet with 4-foot side and rear setbacks under ministerial review.",
    "Chula Vista's standout feature is its homeowner toolkit: the city used a regional housing-acceleration grant to develop preapproved ADU standard plans, and council authorized a flat building-permit review fee for those standard plans, making Chula Vista one of the cheapest and most predictable permitting paths in the county.",
    "Two practical rules to know up front: under state law (Gov. Code §§ 66315, 66333(g)), ADUs and JADUs created under state ADU rules cannot be rented for terms under 30 days, and eastern hillside lots can trigger geotechnical review that adds meaningful cost before design even starts.",
  ],
  metaSizeNote: "up to 1,200 sq ft under state law, with preapproved plans",
  metaSetbackNote: "4 ft side and rear for detached ADUs",
  metaParkingNote: "max 1 space, waived near transit and for conversions",
  glance: [
    { label: "Max size — detached", value: "Up to 1,200 sq ft under state standards (Ord. 3592)", note: "At least 850 sq ft (studio/1BR) and 1,000 sq ft (2+ BR) must be allowed; an 800 sq ft interior-space unit is exempt from coverage, FAR, and front-setback blocks" },
    { label: "Max size — attached", value: "50% of primary home or 850 sq ft (0–1 BR) / 1,000 sq ft (2+ BR), up to 1,200 sq ft", note: "Capped at the primary dwelling's height limit or 25 ft under state law, whichever is lower" },
    { label: "Max size — JADU", value: "500 sq ft, within existing or proposed space" },
    { label: "Max height — detached", value: "16 ft; 18 ft within ½-mile walk of major transit or beside a 2-story home", note: "+2 ft to match primary dwelling roof pitch" },
    { label: "Rear and side setbacks", value: "4 ft minimum side and rear for detached ADUs" },
    { label: "Front setback", value: "Per underlying zone requirement", note: "Cannot be enforced if it prevents an 800 sq ft detached ADU meeting 4 ft side/rear setbacks (Gov. Code § 66321(b)(3))" },
    { label: "Parking required", value: "Max 1 space per ADU", note: "Waived within ½-mile walk of transit, in historic districts, for conversions, and for attached units" },
    { label: "Owner-occupancy", value: "Never required for standard ADUs", note: "New ADUs under state law may not be rented for terms under 30 days; JADUs require owner-occupancy only if sanitation is shared" },
    { label: "Lot-size minimum", value: "None — prohibited by state law" },
    { label: "Approval type & timeline", value: "Ministerial, 60-day decision on a complete application", note: "Standard-plan submittals carry a flat-fee building review" },
  ],
  cityDiffers: [
    {
      heading: "The rulebook: Ordinance 3592 deferral to state law and standard plans",
      paragraphs: [
        "In April 2025 the Chula Vista City Council adopted Ordinance No. 3592, repealing former Municipal Code sections 19.58.022 and 19.58.023 so the city regulates ADUs and JADUs directly under California Government Code sections 66314–66323 rather than maintaining a separate local ADU text. That eliminates local-versus-state drift: detached units up to 1,200 square feet, four-foot side and rear setbacks, no minimum lot size, 16- to 18-foot detached heights, and 60-day ministerial review apply directly from state statute.",
        "The program worth understanding is the preapproved standard-plan set. In 2023 the council directed staff to use a San Diego Association of Governments housing-acceleration grant to build homeowner tools for ADU construction, and the resulting standard plans are the centerpiece: pick a city-reviewed design and the building-permit review collapses toward a flat-fee verification instead of a full custom plan check. Council separately authorized amending the Master Fee Schedule to establish that flat review fee for standard-plan ADUs. The exact dollar figure moves with the fee schedule, so confirm it with Development Services, though the flat, predictable structure itself is the point.",
        "One income limit stays firm under the state-law framework: ADUs permitted under Gov. Code § 66315 and JADUs under § 66333(g) must be leased for terms longer than 30 days. Chula Vista does not allow new ADUs permitted under these rules to operate as short-term vacation rentals, so underwrite the unit as a long-term rental or family housing.",
      ],
    },
    {
      heading: "Hillsides, the bayfront, and demolition timing",
      paragraphs: [
        "Chula Vista's topography is the practical complication. The city's eastern growth areas sit on hillsides where lots can require geotechnical engineering reports and specialized foundations, commonly a five-figure addition to project cost that arrives before design is even finished. If your lot is east of the 805 or visibly sloped, get the soils question answered during feasibility, not during plan check.",
        "Near the bay, a different overlay logic applies: bayfront and tidelands-adjacent areas can involve port and coastal review beyond the city's own permit. Most established residential neighborhoods in western Chula Vista (Castle Park, Hilltop, and Bonita-adjacent areas) sit outside those complications and follow the standard ministerial path.",
        "A small but useful code detail: a demolition permit for a detached garage being replaced by an ADU must be reviewed with the ADU application and issued at the same time. Garage conversions are among the cheapest ADUs to build, and the code anticipates exactly that project, so file both together rather than sequencing them.",
      ],
    },
  ],
  fees: {
    heading: "Cost and fees in Chula Vista",
    paragraphs: [
      "Chula Vista follows the state fee caps (no development impact fees at 750 square feet or less of interior livable space, proportional fees above, and no school fees under 500 square feet, with school and utility fees remaining separate) and adds its most homeowner-friendly feature on top: a flat building-permit review fee for preapproved standard plans. A standard-plan unit of 750 square feet or less is close to the minimum fee exposure California law allows anywhere.",
      "Custom designs pay standard hourly or valuation-based plan-check rates instead of the flat fee, which is one more reason to at least price the standard plans before commissioning custom drawings. Hillside lots should separately budget for geotechnical work, which is a consultant cost, not a city fee, and often exceeds the permit fees themselves.",
    ],
    bullets: [
      "Standard-plan building review: flat fee per the Master Fee Schedule (confirm current figure with Development Services)",
      "Custom-plan review: standard plan-check rates",
      "Development impact fees: exempt at 750 sq ft or less; proportional above",
      "School fees: exempt under 500 sq ft; district fees apply above",
      "Utility connections: confirm capacity and connection charges with the serving providers",
    ],
  },
  processIntro:
    "Chula Vista processes ADUs ministerially through Development Services with a 60-day decision clock. The standard-plan path is the fastest version of that process the city offers.",
  processSteps: [
    {
      title: "Check lot character",
      detail:
        "Confirm the lot is not on a hillside requiring geotechnical review and not in a bayfront or coastal-review area. Standard flat lots in established neighborhoods follow the simplest path.",
    },
    {
      title: "Choose standard plan or custom",
      detail:
        "Review the city's preapproved ADU standard plans first. A fitting standard plan earns flat-fee review; go custom only if the lot or household needs something the catalog lacks.",
    },
    {
      title: "Prepare the application",
      detail:
        "Site plan, floor plans, elevations, structural and energy compliance, plus soils reports for hillside lots. If replacing a garage, include the demolition permit in the same application package.",
    },
    {
      title: "File with Development Services",
      detail:
        "Submit through the city's permit portal. Track the completeness determination: the city must respond promptly, and the 60-day ministerial clock runs on a complete application.",
    },
    {
      title: "Permit, build, inspect",
      detail:
        "Build under permit with scheduled inspections. Remember the 30-day minimum rental term when planning the unit's use, since nightly rental is not an option for new Chula Vista ADUs.",
    },
  ],
  permitPortal: {
    label: "Chula Vista Development Services — ADU program",
    url: "https://www.chulavistaca.gov/departments/development-services",
  },
  faqs: [
    {
      question: "Can I build an ADU in Chula Vista in 2026?",
      answer:
        "Yes, on virtually every single-family lot: at least one detached ADU plus one junior ADU, approved ministerially. The city's preapproved standard plans make it one of the most predictable permitting paths in San Diego County.",
    },
    {
      question: "Does Chula Vista have preapproved ADU plans?",
      answer:
        "Yes. The city developed a standard-plan catalog with a regional housing-acceleration grant, and council authorized a flat building-permit review fee for those plans. Check Development Services for the current catalog and fee figure.",
    },
    {
      question: "Can I Airbnb a granny flat in Chula Vista?",
      answer:
        "No. ADUs and JADUs permitted under California state ADU rules (Gov. Code §§ 66315, 66333(g)) cannot be rented for terms under 30 days. Plan for a long-term tenant or family use.",
    },
    {
      question: "What are the setback rules for a casita in Chula Vista?",
      answer:
        "Detached ADUs observe a minimum 4-foot side and rear setback; front setbacks follow the underlying zone but cannot block an 800-square-foot detached ADU (Gov. Code § 66321(b)(3)). Garage conversions keep their existing setbacks even where those are nonconforming.",
    },
    {
      question: "How big can a back house be in Chula Vista?",
      answer:
        "The city must allow at least 850 square feet for a studio or one-bedroom and 1,000 for two or more bedrooms, with an 800-square-foot interior-space unit exempt from coverage and lot-size limits. The standard-plan catalog shows the common sizes the city expects.",
    },
    {
      question: "How long does ADU approval take in Chula Vista?",
      answer:
        "A ministerial decision is due within 60 days of a complete application. Standard-plan submittals move fastest because most design review is already done; hillside soils review is the common delay.",
    },
    {
      question: "Do I need extra parking for an in-law unit in Chula Vista?",
      answer:
        "At most one space, and none at all within a half-mile walk of transit, in historic districts, for garage conversions, or for attached units. Replacement parking for converted garages is never required.",
    },
  ],
  neighbors: ["san-diego", "imperial-beach", "san-diego-county"],
  sources: [
    {
      label: "City of Chula Vista — Ordinance No. 3592 (repealing CVMC 19.58.022–.023, deferring to state law)",
      url: "https://www.chulavistaca.gov/departments/development-services",
    },
    {
      label: "Cal. Gov. Code §§ 66314–66323 (State ADU Standards)",
      url: "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=GOV&sectionNum=66314",
    },
    {
      label: "California HCD ADU Handbook (March 2026)",
      url: "https://www.hcd.ca.gov/sites/default/files/docs/policy-and-research/adu-handbook-update.pdf",
    },
  ],
};
