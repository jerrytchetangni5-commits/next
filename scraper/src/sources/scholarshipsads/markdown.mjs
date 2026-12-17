/**
 * Découpage des fichiers Markdown de ScholarshipsAds.
 *
 * Forme d'un fichier /<slug>.md :
 *
 *   # Titre de la bourse
 *   Source: https://…
 *   Last updated: 3 November 2026
 *   <paragraphes d'introduction>
 *   ## Key facts
 *   - Level: Masters, PhD
 *   - Country: Germany
 *   ...
 *   ## Benefits
 *   ...
 *   ## Eligibility
 *   ...
 *   ## Required documents
 *   ...
 *   ## How to apply
 *   ...
 */

import { cleanText } from "../../utils.mjs";

const IGNORED_PREFIXES = ["source:", "last updated:"];

/** Supprime les marqueurs Markdown (**gras**, [texte](url), `code`, _italique_). */
export function stripMarkdown(value) {
    if (!value) return null;
    return cleanText(
        value
            .replace(/!\[[^\]]*]\([^)]*\)/g, "")            // images
            .replace(/\[([^\]]*)]\([^)]*\)/g, "$1")         // liens -> texte
            .replace(/[*_`>]/g, "")                         // gras / italique / code / citation
            .replace(/^\s*[-•]\s+/, "")                     // puce en début de ligne
            .replace(/\s*\n\s*/g, " ")
    );
}

/**
 * Découpe un Markdown en { title, intro, sections }.
 * @returns {{ title: string|null, intro: string[], sections: Map<string, string[]> }}
 */
export function splitMarkdown(markdown) {
    const lines = (markdown ?? "").split(/\r?\n/);

    let title = null;
    const intro = [];
    const sections = new Map();

    let currentHeading = null;
    let currentLines = null;

    for (const line of lines) {
        const heading = /^##\s+(.*)$/.exec(line);
        if (heading) {
            if (currentHeading) sections.set(currentHeading, currentLines);
            currentHeading = heading[1].trim().toLowerCase();
            currentLines = [];
            continue;
        }

        if (!currentHeading) {
            const h1 = /^#\s+(.*)$/.exec(line);
            if (h1) {
                title ??= cleanText(h1[1]);
                continue;
            }
            const trimmed = line.trim();
            if (!trimmed) continue;
            if (IGNORED_PREFIXES.some((prefix) => trimmed.toLowerCase().startsWith(prefix))) continue;
            intro.push(trimmed);
            continue;
        }

        currentLines.push(line);
    }

    if (currentHeading) sections.set(currentHeading, currentLines);

    return { title, intro, sections };
}

/** Récupère les lignes d'une section par son titre (insensible à la casse). */
export function sectionLines(sections, heading) {
    for (const [key, lines] of sections.entries()) {
        if (key === heading) return lines;
    }
    return [];
}

/** Convertit des lignes Markdown en texte plat : puces jointes par « ; ». */
export function linesToText(lines) {
    if (!Array.isArray(lines) || lines.length === 0) return null;

    const paragraphs = [];
    const items = [];

    for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith("---")) continue;

        if (line.startsWith("#")) {
            paragraphs.push(stripMarkdown(line.replace(/^#+\s*/, "")) + ".");
        } else if (/^[-*•]\s+/.test(line)) {
            items.push(stripMarkdown(line));
        } else {
            paragraphs.push(stripMarkdown(line));
        }
    }

    // Le texte courant reste de la prose (joint par des espaces), les puces sont
    // séparées par « ; » pour rester lisibles sur une seule ligne.
    const paragraphText = cleanText(paragraphs.filter(Boolean).join(" "));
    const itemText = items.filter(Boolean).join(" ; ");
    const text = cleanText([paragraphText, itemText].filter(Boolean).join(" "));
    return text || null;
}

/** « - Level: Masters, PhD » -> { level: "Masters, PhD", ... } */
export function parseKeyFacts(lines) {
    const facts = {};
    for (const raw of lines) {
        const match = /^\s*[-*]\s*([^:]+):\s*(.+)$/.exec(raw);
        if (!match) continue;
        const key = match[1].trim().toLowerCase();
        const value = stripMarkdown(match[2]);
        if (value) facts[key] = value;
    }
    return facts;
}

/**
 * L'introduction des fiches se trouve juste après la liste « Key facts »,
 * dans la même section : on récupère les lignes qui ne sont pas des puces.
 */
export function proseLines(lines) {
    if (!Array.isArray(lines)) return [];
    return lines.filter((line) => {
        const trimmed = line.trim();
        return trimmed !== "" && !/^[-*•]\s/.test(trimmed) && !trimmed.startsWith("---");
    });
}

/** Coupe proprement un texte à la phrase la plus proche de `maxLength`. */
export function truncateSentence(value, maxLength = 300) {
    if (!value) return null;
    const text = cleanText(value);
    if (text.length <= maxLength) return text;

    const cut = text.slice(0, maxLength);
    const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
    if (lastStop > maxLength * 0.5) return `${cut.slice(0, lastStop + 1).trim()}`;
    return `${cut.replace(/\s+\S*$/, "")}…`;
}
