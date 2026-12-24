/**
 * Source ScholyHub — https://scholyhub.com
 *
 * Le site a été refait (Astro) en décembre 2026 :
 *  - plus de pagination : les 244 bourses tiennent sur /scholarships/ ;
 *  - plus de `.sh-listing-card-wrap` : les cartes sont des `.sx-item` avec data-* ;
 *  - les pages de détail ont une nouvelle structure (`.sh-hero`, `.sh-card`, `.sh-benefits`…).
 *
 * Aucune protection anti-robot côté ScholyHub : un GET propre suffit.
 */

import * as cheerio from "cheerio";

import { fetchPage } from "../page-fetcher.mjs";
import { fetchWithBrowser } from "../browser-fallback.mjs";
import { absoluteUrl } from "../http.mjs";
import { cleanText } from "../utils.mjs";
import { DOMAIN_KEYWORDS } from "../config/keywords.mjs";
import { selectScholarshipImage } from "../scholarship-image.mjs";
import { BASE_URL, LISTING_URL, SELECTORS, CARD_DATA } from "./selector.mjs";

const DELAY_MS = Number(process.env.SCHOLYHUB_DELAY_MS ?? 900);

const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

/** "2026-12-18" -> "December 18, 2026" (même format lisible que l'ancien scraper). */
function formatDeadline(iso) {
    if (!iso) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!match) return cleanText(iso);
    const [, year, month, day] = match;
    const monthName = MONTHS[Number(month) - 1];
    if (!monthName) return cleanText(iso);
    return `${monthName} ${Number(day)}, ${year}`;
}

/** « bachelor master phd » (attribut data-levels) -> « Bachelor's, Master's, PhD » */
const LEVEL_LABELS = {
    bachelor: "Bachelor's",
    master: "Master's",
    phd: "PhD",
    other: "Other",
    fellowship: "Fellowship",
    diploma: "Diploma",
    postdoc: "Postdoctoral",
};

function levelsFromAttribute(value) {
    if (!value) return [];
    return value
        .split(/\s+/)
        .filter(Boolean)
        .map((token) => LEVEL_LABELS[token.toLowerCase()] ?? token);
}

function text($, selector) {
    const element = $(selector).first();
    return element.length ? cleanText(element.text()) : null;
}

/** Devine le domaine d'étude à partir du texte (même logique que l'ancienne version). */
function guessDomain(...chunks) {
    const haystack = chunks.filter(Boolean).join(" ").toLowerCase();
    if (!haystack) return null;

    for (const keyword of DOMAIN_KEYWORDS) {
        if (haystack.includes(keyword.toLowerCase())) return keyword;
    }

    const generic = {
        science: "Science",
        engineering: "Engineering",
        business: "Business",
        law: "Law",
        medicine: "Medicine",
        education: "Education",
        arts: "Arts",
        humanities: "Humanities",
        social: "Social Sciences",
    };
    for (const [needle, value] of Object.entries(generic)) {
        if (haystack.includes(needle)) return value;
    }
    return null;
}

/* ------------------------------------------------------------------ */
/* 1. Listing : une seule page, 244 cartes                             */
/* ------------------------------------------------------------------ */

export async function scrapeScholyHubListing() {
    console.log(`Lecture du listing : ${LISTING_URL}`);
    let html = await fetchPage(LISTING_URL, { minDelayMs: DELAY_MS });
    let $ = cheerio.load(html);
    let cards = $(SELECTORS.card);

    if (cards.length === 0) {
        // Page de challenge Cloudflare servie en HTTP 200 (ou HTML inattendu) :
        // on retente avec un vrai navigateur avant de déclarer un échec.
        console.warn("  ↳ Aucune carte dans le HTML reçu, nouvelle tentative via le navigateur…");
        html = await fetchWithBrowser(LISTING_URL, { as: "html" });
        $ = cheerio.load(html);
        cards = $(SELECTORS.card);
    }

    if (cards.length === 0) {
        const preview = html.replace(/\s+/g, " ").slice(0, 300);
        throw new Error(
            "Aucune carte trouvée sur le listing : le site a peut-être encore changé de structure. " +
            `Début du HTML reçu : ${preview}`
        );
    }
    console.log(`${cards.length} cartes trouvées`);

    const seenLinks = new Set();
    const scholarships = [];

    cards.each((_, element) => {
        const card = $(element);
        const link = absoluteUrl(card.find(SELECTORS.cardLink).first().attr("href"), BASE_URL);
        if (!link || seenLinks.has(link)) return;
        seenLinks.add(link);

        const levelsFromTags = card
            .find(SELECTORS.cardLevels)
            .map((__, tag) => cleanText($(tag).text()))
            .get()
            .filter(Boolean);
        // Certaines cartes n'affichent pas de puce de niveau : on retombe sur data-levels.
        const levels = levelsFromTags.length
            ? levelsFromTags
            : levelsFromAttribute(card.attr(CARD_DATA.levels));

        const title = cleanText(card.find(SELECTORS.cardTitle).first().text());

        let fundingType = cleanText(card.find(SELECTORS.cardFunding).first().text()) || null;
        if (!fundingType) {
            // data-full="1" ou attribut vide => financement complet ; data-full="0" => non.
            const full = card.attr(CARD_DATA.full);
            if (full !== undefined && full !== "0") fundingType = "Fully Funded";
        }
        const isoDeadline = card.find(SELECTORS.cardDeadline).first().attr("data-deadline")
            ?? card.attr(CARD_DATA.date)
            ?? null;
        const countryElement = card.find(SELECTORS.cardCountry).first().clone();
        countryElement.find("img").remove();

        scholarships.push({
            title,
            country: cleanText(countryElement.text()) || null,
            university: cleanText(card.find(SELECTORS.cardProvider).first().text()) || null,
            domain: null,
            level: levels.length ? levels.join(", ") : null,
            deadline: formatDeadline(isoDeadline),
            description: null,
            details: null,
            funding_type: fundingType,
            benefits: null,
            requirements: null,
            required_documents: null,
            imageCandidates: [],
            link,
            summary: null,
            apply_link: null,
            official_website: null,
            source: "Scholyhub",
        });
    });

    return scholarships;
}

/* ------------------------------------------------------------------ */
/* 2. Détail : une page par bourse                                      */
/* ------------------------------------------------------------------ */

function parseDetail(html, pageUrl) {
    const $ = cheerio.load(html);

    // --- En-tête ---
    const title = text($, SELECTORS.detailTitle);

    const place = $(SELECTORS.detailPlace).first().clone();
    place.find("img").remove();
    const hostType = cleanText(place.find("span").first().text())?.replace(/^·\s*/, "") ?? null;
    place.find("span").remove();
    const country = cleanText(place.text()) || null;

    const provider = cleanText(text($, SELECTORS.detailProvider)?.replace(/^offered by\s*/i, "")) || null;

    // --- Chips : financement / niveaux / statut ---
    // Le type de financement est parfois une puce sans classe (juste « Partial Funding »),
    // donc on se fie au texte et pas seulement aux classes CSS.
    const chips = $(SELECTORS.detailChips);
    let fundingType = null;
    const levels = [];
    chips.each((_, chip) => {
        const element = $(chip);
        const label = cleanText(element.text());
        if (!label) return;
        const classes = element.attr("class") ?? "";
        if (classes.includes("sh-chip--closed") || classes.includes("sh-chip--dl")) return;

        if (/funded|funding|tuition|scholarship value/i.test(label)) {
            fundingType ??= label;
        } else {
            levels.push(label);
        }
    });

    // --- Échéance ---
    const isoDeadline = $(`${SELECTORS.sideCard} [data-deadline]`).first().attr("data-deadline")
        ?? $(".sh-chips .sh-chip--dl [data-deadline]").first().attr("data-deadline")
        ?? null;
    const deadline = text($, SELECTORS.deadlineDate)
        || text($, SELECTORS.deadlineText)
        || formatDeadline(isoDeadline);

    // --- Éligibilité ---
    const eligibilityNote = text($, SELECTORS.eligibilityNote);
    const eligibilityOfficial = text($, SELECTORS.eligibilityOfficial);

    // --- Contenu ---
    const benefits = $(SELECTORS.benefits)
        .map((_, element) => cleanText($(element).text()))
        .get()
        .filter(Boolean);

    const requirements = $(SELECTORS.requirements)
        .map((_, element) => {
            const item = $(element);
            const label = cleanText(item.find(SELECTORS.requirementLabel).first().text());
            const value = cleanText(item.find(SELECTORS.requirementText).first().text());
            if (label && value) return `${label} : ${value}`;
            return value || label || cleanText(item.text());
        })
        .get()
        .filter(Boolean);

    // --- Liens ---
    const applyLink = absoluteUrl($(SELECTORS.applyButton).first().attr("href"), pageUrl);
    const officialSite = absoluteUrl($(SELECTORS.facts).first().find("dd a").attr("href"), pageUrl);

    // --- Image : la photo pays de la page de détail (le site n'a plus d'image par bourse) ---
    const imageCandidates = [
        $(SELECTORS.heroImage).first().attr("src"),
    ].filter(Boolean);

    // --- Description : reconstruite à partir des faits (le site n'a plus de prose) ---
    const descriptionParts = [
        title,
        fundingType ? `— ${fundingType}` : null,
        levels.length ? `for ${levels.join(" / ")}` : null,
        country ? `in ${country}` : null,
        provider ? `(${provider})` : null,
        eligibilityNote ? `· ${eligibilityNote}` : null,
    ].filter(Boolean);
    const description = cleanText(descriptionParts.join(" "));

    return {
        title,
        description,
        details: eligibilityOfficial || null,
        benefits: benefits.length ? benefits.join(" ; ") : null,
        requirements: requirements.length ? requirements.join(" ; ") : null,
        domain: guessDomain(...benefits, ...requirements, description),
        country,
        hostType,
        university: provider,
        level: levels.length ? levels.join(", ") : null,
        funding_type: fundingType,
        deadline,
        apply_link: applyLink,
        official_website: officialSite ?? applyLink,
        imageCandidates,
    };
}

/**
 * Enrichit les bourses du listing en visitant chaque page de détail.
 * Signature conservée : (scholarships) => scholarships enrichies.
 */
export async function ajoutScholyHubScholarships(scholarships) {
    console.log(`Enrichissement de ${scholarships.length} bourses ScholyHub…`);

    const enriched = [];
    const failures = [];

    for (const [index, scholarship] of scholarships.entries()) {
        const position = `${index + 1}/${scholarships.length}`;
        try {
            const html = await fetchPage(scholarship.link, {
                minDelayMs: DELAY_MS,
                referer: LISTING_URL,
            });
            const detail = parseDetail(html, scholarship.link);

            const image = selectScholarshipImage(
                [...detail.imageCandidates, ...(scholarship.imageCandidates ?? [])],
                scholarship.link
            );

            enriched.push({
                ...scholarship,
                title: detail.title || scholarship.title,
                country: detail.country || scholarship.country,
                university: detail.university || scholarship.university,
                domain: detail.domain || scholarship.domain,
                level: detail.level || scholarship.level,
                deadline: detail.deadline || scholarship.deadline,
                description: detail.description || scholarship.description,
                details: detail.details || scholarship.details,
                funding_type: detail.funding_type || scholarship.funding_type,
                benefits: detail.benefits || scholarship.benefits,
                requirements: detail.requirements || scholarship.requirements,
                required_documents: scholarship.required_documents ?? null,
                image,
                summary: detail.description || scholarship.summary,
                apply_link: detail.apply_link ?? scholarship.apply_link ?? null,
                official_website: detail.official_website ?? scholarship.official_website ?? null,
            });

            console.log(`[${position}] ✓ ${detail.title || scholarship.title}`);
        } catch (error) {
            console.error(`[${position}] ✗ ${scholarship.title || scholarship.link} — ${error.message}`);
            failures.push(scholarship.link);
            // On garde la bourse avec les infos du listing plutôt que de la perdre.
            enriched.push({ ...scholarship, image: selectScholarshipImage(scholarship.imageCandidates, scholarship.link) });
        }
    }

    if (failures.length > 0) {
        console.warn(`${failures.length} page(s) de détail en échec (données du listing conservées).`);
    }
    console.log(`${enriched.length} bourses ScholyHub enrichies`);
    return enriched;
}
