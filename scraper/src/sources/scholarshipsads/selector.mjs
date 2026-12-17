/**
 * Source ScholarshipsAds — https://www.scholarshipsads.com
 *
 * Ce site est derrière Cloudflare. Les pages HTML `/latest-scholarships?page=N`
 * et l'API `/data/scholarships` déclenchent un challenge (« Just a moment… », HTTP 403)
 * dès qu'on insiste, mais l'éditeur publie volontairement ses données pour les agents :
 *
 *   /robots.txt      -> « AI assistants and agents: start at /llms.txt »
 *   /llms-full.txt   -> une ligne par bourse (263 bourses, titre, URL, pays, niveau, deadline, financement)
 *   /<slug>.md       -> la page de la bourse en Markdown (Key facts, Benefits, Eligibility,
 *                       Required documents, How to apply…)
 *
 * On utilise donc ces endpoints ouverts au lieu d'attaquer les pages protégées.
 */

export const BASE_URL = "https://www.scholarshipsads.com";

export const ENDPOINTS = {
    /** Toutes les bourses en une requête. */
    allScholarships: `${BASE_URL}/llms-full.txt`,
    /** Documentation pour les agents. */
    llms: `${BASE_URL}/llms.txt`,
    /** Version Markdown d'une page : `${url}.md` */
    markdownSuffix: ".md",
};

/** Titres de sections rencontrés dans les fichiers .md (en minuscules). */
export const MD_SECTIONS = {
    keyFacts: "key facts",
    benefits: "benefits",
    eligibility: "eligibility",
    documents: "required documents",
    howToApply: "how to apply",
    selection: "selection criteria",
    duration: "duration",
    nationalities: "eligible nationalities",
    subjects: "subjects",
    level: "study level",
    faq: "faqs",
};

/**
 * Sélecteurs de la page HTML — utilisés uniquement en secours si le Markdown
 * n'est pas disponible (page rendue par le navigateur).
 */
export const SELECTORS = {
    mainContent: ".scholarship-item",
    pageTitle: ".title-heading h1",
    countryBadge: ".icon-map",
    university: ".icon-place",
    domain: ".icon-book",
    level: ".icon-Bachelor2",
    deadline: ".icon-calendar",
    fundingType: ".icon-dollor",
    description: ".entry-content p:first-of-type",
    details: ".entry-content",
    applyButton: "a[href*='apply'], a[href*='postuler'], .apply-btn a",
    officialWebsiteButton: "a[href*='http']",
};
