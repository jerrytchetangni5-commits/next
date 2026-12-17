/**
 * Scraping ScholarshipsAds via les endpoints publics pour agents.
 *
 * On n'essaie pas de passer Cloudflare : le site expose lui-même
 *  - /llms-full.txt  : la liste complète des bourses en une requête ;
 *  - /<slug>.md      : chaque fiche en Markdown (Key facts, Benefits, Eligibility…).
 * Ces URL répondent 200 sans challenge, contrairement à /latest-scholarships?page=N.
 */

import { fetchText, absoluteUrl } from "../../http.mjs";

import { cleanText } from "../../utils.mjs";
import { BASE_URL, ENDPOINTS, MD_SECTIONS } from "./selector.mjs";
import {
    splitMarkdown,
    sectionLines,
    linesToText,
    parseKeyFacts,
    proseLines,
    stripMarkdown,
    truncateSentence,
} from "./markdown.mjs";

const DELAY_MS = Number(process.env.ADS_DELAY_MS ?? 1000);

/* ------------------------------------------------------------------ */
/* 1. Liste complète : /llms-full.txt                                  */
/* ------------------------------------------------------------------ */

const LLMS_LINE = /^\s*-\s*\[(?<title>.+?)]\((?<url>https?:\/\/[^)]+)\)\s*(?:-\s*(?<rest>.*))?$/;

function parseFactLine(rest) {
    const facts = {};
    if (!rest) return facts;

    for (const chunk of rest.split(";")) {
        const segment = chunk.trim();
        if (!segment) continue;
        const withColon = /^(host|level|country|deadline|funding)\s*:\s*(.+)$/i.exec(segment);
        if (withColon) {
            facts[withColon[1].toLowerCase()] = stripMarkdown(withColon[2]);
            continue;
        }
        const deadline = /^deadline\s+(.+)$/i.exec(segment);
        if (deadline) facts.deadline = stripMarkdown(deadline[1]);
    }

    return facts;
}

export function parseLlmsFull(text, baseUrl = BASE_URL) {
    const scholarships = [];
    const seen = new Set();

    for (const line of text.split(/\r?\n/)) {
        const match = LLMS_LINE.exec(line);
        if (!match?.groups) continue;

        const link = absoluteUrl(match.groups.url, baseUrl);
        if (!link || seen.has(link)) continue;
        seen.add(link);

        const facts = parseFactLine(match.groups.rest);

        scholarships.push({
            title: stripMarkdown(match.groups.title),
            country: facts.country ?? null,
            university: facts.host ?? null,
            domain: null,
            level: facts.level ?? null,
            deadline: facts.deadline ?? null,
            description: null,
            details: null,
            funding_type: facts.funding ?? null,
            benefits: null,
            requirements: null,
            required_documents: null,
            image: null,
            link,
            summary: null,
            apply_link: null,
            official_website: null,
            source: "ScholarshipsAds",
        });
    }

    return scholarships;
}

/** Scrape le listing (une seule requête vers /llms-full.txt). */
export async function scrapeScholarshipsAds() {
    console.log(`Lecture de ${ENDPOINTS.allScholarships}`);
    const text = await fetchText(ENDPOINTS.allScholarships, { minDelayMs: DELAY_MS });

    const scholarships = parseLlmsFull(text);
    if (scholarships.length === 0) {
        throw new Error("Le fichier llms-full.txt ne contient aucune bourse exploitable.");
    }

    console.log(`${scholarships.length} bourses ScholarshipsAds listées`);
    return scholarships;
}

/* ------------------------------------------------------------------ */
/* 2. Détail : /<slug>.md                                              */
/* ------------------------------------------------------------------ */

/**
 * Le champ « Funding » des fiches .md est parfois très descriptif
 * (« Paid role; salary and benefits set by host nonprofit… »).
 * On le ramène aux trois valeurs utilisées par l'application.
 */
export function normalizeFunding(...values) {
    const normalize = (value) => {
        const lower = (value ?? "").toLowerCase();
        if (/fully[- ]funded|full funding|full scholarship/.test(lower)) return "Fully Funded";
        if (/full tuition/.test(lower)) return "Full Tuition Fee";
        if (/partial|partly|part of the costs/.test(lower)) return "Partial Funding";
        if (/not stated|not specified|unknown/.test(lower)) return "Not stated";
        return null;
    };

    for (const value of values) {
        const result = normalize(value);
        if (result) return result;
    }

    // Aucune catégorie reconnue (ex. « Paid role; salary… ») : on garde le texte court.
    const descriptive = values.find((value) => typeof value === "string" && value.trim() !== "");
    return descriptive ? truncateSentence(descriptive, 120) : null;
}

/** Le site n'expose pas d'image : on dérive un favicon du site officiel (comme l'ancien scraper). */
function faviconFor(url) {
    if (!url) return null;
    try {
        const host = new URL(url).hostname;
        return `https://www.google.com/s2/favicons?domain=${host}&sz=128`;
    } catch {
        return null;
    }
}

export function markdownUrl(link) {
    return link.endsWith(ENDPOINTS.markdownSuffix) ? link : `${link}${ENDPOINTS.markdownSuffix}`;
}

export function parseScholarshipMarkdown(markdown) {
    const { title, intro, sections } = splitMarkdown(markdown);
    const keyFactLines = sectionLines(sections, MD_SECTIONS.keyFacts);
    const facts = parseKeyFacts(keyFactLines);

    // L'introduction suit la liste des faits clés, dans la même section.
    const introText = linesToText([...intro, ...proseLines(keyFactLines)]);
    const subjects = facts.subjects
        ? facts.subjects.split(/,\s*/).map((value) => cleanText(value)).filter(Boolean)
        : [];

    return {
        title,
        description: truncateSentence(introText, 300),
        details: introText,
        benefits: linesToText(sectionLines(sections, MD_SECTIONS.benefits)),
        requirements: linesToText(sectionLines(sections, MD_SECTIONS.eligibility)),
        required_documents: linesToText(sectionLines(sections, MD_SECTIONS.documents)),
        how_to_apply: linesToText(sectionLines(sections, MD_SECTIONS.howToApply)),
        selection: linesToText(sectionLines(sections, MD_SECTIONS.selection)),
        level: facts.level ?? null,
        country: facts.country ?? null,
        funding_type: normalizeFunding(facts.funding),
        deadline: facts.deadline ?? null,
        university: facts.host ?? null,
        subjects: subjects.length ? subjects : null,
        domain: subjects.length ? subjects[0] : null,
        apply_link: facts["official application page"]
            ? absoluteUrl(facts["official application page"], BASE_URL)
            : null,
        official_website: facts["official application page"]
            ? absoluteUrl(facts["official application page"], BASE_URL)
            : null,
    };
}

/**
 * Enrichit chaque bourse avec sa fiche Markdown.
 * Signature conservée : (scholarships) => scholarships enrichies.
 */
export async function enrichScholarshipsAds(scholarships) {
    console.log(`Enrichissement de ${scholarships.length} bourses ScholarshipsAds…`);

    const results = [];
    const failures = [];

    for (const [index, scholarship] of scholarships.entries()) {
        const position = `${index + 1}/${scholarships.length}`;
        try {
            const markdown = await fetchText(markdownUrl(scholarship.link), {
                minDelayMs: DELAY_MS,
                headers: { Accept: "text/markdown, text/plain, */*" },
                referer: ENDPOINTS.llms,
            });
            const detail = parseScholarshipMarkdown(markdown);

            results.push({
                ...scholarship,
                title: detail.title || scholarship.title,
                country: detail.country || scholarship.country,
                university: detail.university || scholarship.university,
                domain: detail.domain || scholarship.domain,
                subjects: detail.subjects ?? null,
                level: detail.level || scholarship.level,
                deadline: detail.deadline || scholarship.deadline,
                description: detail.description || scholarship.description,
                details: detail.details || scholarship.details,
                funding_type: normalizeFunding(detail.funding_type, scholarship.funding_type),
                benefits: detail.benefits || scholarship.benefits,
                requirements: detail.requirements || scholarship.requirements,
                required_documents: detail.required_documents || scholarship.required_documents,
                how_to_apply: detail.how_to_apply ?? null,
                selection: detail.selection ?? null,
                summary: detail.description || scholarship.summary,
                apply_link: detail.apply_link ?? scholarship.apply_link ?? null,
                official_website: detail.official_website ?? scholarship.official_website ?? null,
                image: faviconFor(detail.apply_link ?? scholarship.apply_link ?? scholarship.link),
            });

            console.log(`[${position}] ✓ ${detail.title || scholarship.title}`);
        } catch (error) {
            console.error(`[${position}] ✗ ${scholarship.title} — ${error.message}`);
            failures.push({ link: scholarship.link, error: error.message });
            results.push(scholarship);
        }
    }

    const tolerance = Math.max(5, Math.ceil(scholarships.length * 0.05));
    if (failures.length > tolerance) {
        throw new Error(
            `Enrichissement trop incomplet : ${failures.length} échec(s) sur ${scholarships.length} `
            + `(tolérance ${tolerance}). Aucune donnée ne sera publiée.`
        );
    }
    if (failures.length > 0) {
        console.warn(`${failures.length} fiche(s) non enrichie(s) : données du listing conservées.`);
    }

    console.log(`${results.length} bourses ScholarshipsAds enrichies`);
    return results;
}
