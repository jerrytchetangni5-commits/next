/**
 * Sélecteurs ScholyHub — site refait en Astro (décembre 2026).
 *
 * Ancienne version (WordPress) : `.sh-listing-card-wrap` + pagination
 *   https://scholyhub.com/scholarships/page/2/
 * Nouvelle version (Astro) : tout est sur /scholarships/ (244 bourses),
 *   chaque carte est un `.sx-item` avec des attributs data-*,
 *   chaque bourse a sa page /scholarships/<slug>/.
 */

export const BASE_URL = "https://scholyhub.com";
export const LISTING_URL = `${BASE_URL}/scholarships/`;

export const SELECTORS = {
    // --- Page de listing (une seule page, pas de pagination) ---
    card: ".sx-item",
    cardLink: "a.card",
    cardTitle: ".card__name",
    cardProvider: ".card__by",
    cardCountry: ".card__country",
    cardDeadline: ".card__foot [data-deadline], .days[data-deadline]",
    cardFoot: ".card__foot",
    cardFunding: ".card__meta .tag--full, .card__meta .tag--part",
    cardLevels: ".card__meta .tag--lv",

    // --- Page de détail ---
    hero: "section.sh-hero",
    detailTitle: "h1",
    detailPlace: ".sh-hero__place",
    detailProvider: ".sh-hero__by",
    detailChips: ".sh-chips .sh-chip",
    detailChecked: ".sh-hero__checked",
    heroImage: "img.sh-hero__bg",

    sideCard: ".sh-card",
    deadlineDate: ".sh-card__date",
    deadlineText: ".sh-card__text",
    deadlineIso: ".sh-card__dl [data-deadline]",
    applyButton: "a#sh-apply",
    facts: ".sh-card__facts div",

    eligibilitySection: "section.sh-elig",
    eligibilityNote: "section.sh-elig .sh-sec__head p",
    eligibilityOfficial: "section.sh-elig details.src q",

    benefits: "ul.sh-benefits li strong",
    requirements: "ol.sh-reqs li",
    requirementLabel: ".sh-reqs__label",
    requirementText: "strong",

    howWeChecked: "section.sh-how",
    lastChecked: ".sh-card__facts",
};

/** Attributs data-* présents sur chaque carte de listing. */
export const CARD_DATA = {
    name: "data-name",
    title: "data-title",
    levels: "data-levels",
    country: "data-country",
    date: "data-date",
    full: "data-full",
    closed: "data-closed",
};
