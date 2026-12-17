/**
 * Client HTTP "poli" utilisé par les deux scrapers.
 *
 * Pourquoi pas un navigateur : les deux sites servent leur HTML complet côté serveur.
 * Un simple GET bien formé (en-têtes réalistes, cookies conservés, un appel à la fois,
 * pauses entre les requêtes) suffit — et expose beaucoup moins de signaux qu'un Chrome
 * piloté, donc beaucoup moins de chances de déclencher un challenge Cloudflare.
 *
 * Ce module apporte :
 *  - des en-têtes de navigateur cohérents ;
 *  - une file d'attente par domaine (une requête à la fois, avec délai minimum) ;
 *  - un pot de cookies minimal (Cloudflare en pose, on les renvoie) ;
 *  - des retries avec backoff exponentiel + jitter ;
 *  - une BlockedError explicite quand le site répond 403/429 (challenge), pour que
 *    l'appelant puisse basculer sur le navigateur en secours.
 */

const DEFAULT_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export const USER_AGENT = DEFAULT_UA;

export class BlockedError extends Error {
    constructor(url, status) {
        super(`Requête bloquée (HTTP ${status}) : ${url}`);
        this.name = "BlockedError";
        this.url = url;
        this.status = status;
        this.blocked = true;
    }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** État par domaine : prochaine disponibilité de la file. */
const hostQueues = new Map();

async function throttle(host, minDelayMs) {
    const now = Date.now();
    const state = hostQueues.get(host) ?? { next: 0 };
    const wait = Math.max(0, state.next - now);
    state.next = Math.max(now, state.next) + minDelayMs;
    hostQueues.set(host, state);
    if (wait > 0) await sleep(wait);
}

/** Pot de cookies minimal : par domaine, nom -> valeur. */
const cookieJar = new Map();

function cookieHeader(host) {
    const jar = cookieJar.get(host);
    if (!jar || jar.size === 0) return null;
    return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function storeCookies(host, response) {
    const raw =
        typeof response.headers.getSetCookie === "function"
            ? response.headers.getSetCookie()
            : [];
    if (raw.length === 0) return;

    const jar = cookieJar.get(host) ?? new Map();
    for (const line of raw) {
        const [pair] = line.split(";");
        const index = pair.indexOf("=");
        if (index <= 0) continue;
        jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
    cookieJar.set(host, jar);
}

function buildHeaders(url, { referer, extra = {} } = {}) {
    const headers = {
        "User-Agent": DEFAULT_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7",
        "Accept-Language": "en-US,en;q=0.9,fr;q=0.8",
        "Cache-Control": "max-age=0",
        "Upgrade-Insecure-Requests": "1",
        "sec-ch-ua": '"Chromium";v="131", "Not_A Brand";v="24", "Google Chrome";v="131"',
        "sec-ch-ua-mobile": "?0",
        "sec-ch-ua-platform": '"Windows"',
        "sec-fetch-dest": "document",
        "sec-fetch-mode": "navigate",
        "sec-fetch-site": referer ? "same-origin" : "none",
        "sec-fetch-user": "?1",
        ...extra,
    };

    if (referer) headers.Referer = referer;

    const cookie = cookieHeader(new URL(url).hostname);
    if (cookie) headers.Cookie = cookie;

    return headers;
}

/**
 * GET texte (HTML, Markdown, JSON...) avec retries.
 * @throws {BlockedError} si le site renvoie 403/429 après tous les essais.
 */
export async function fetchText(url, options = {}) {
    const {
        minDelayMs = 1200,
        retries = 3,
        timeoutMs = 45_000,
        referer,
        headers = {},
    } = options;

    const host = new URL(url).hostname;
    let lastError = null;

    for (let attempt = 0; attempt <= retries; attempt += 1) {
        await throttle(host, minDelayMs);

        try {
            const response = await fetch(url, {
                headers: buildHeaders(url, { referer, extra: headers }),
                redirect: "follow",
                signal: AbortSignal.timeout(timeoutMs),
            });
            storeCookies(host, response);

            if (response.ok) {
                const body = await response.text();
                if (body && body.length > 0) return body;
                lastError = new Error(`Réponse vide : ${url}`);
            } else if (response.status === 403 || response.status === 429) {
                lastError = new BlockedError(url, response.status);
            } else {
                lastError = new Error(`HTTP ${response.status} : ${url}`);
            }
        } catch (error) {
            lastError = error;
        }

        if (attempt < retries) {
            const backoff = 2_000 * 2 ** attempt + Math.floor(Math.random() * 800);
            console.warn(
                `  ↳ ${lastError.message} — nouvel essai dans ${Math.round(backoff / 1000)} s`
            );
            await sleep(backoff);
        }
    }

    throw lastError ?? new Error(`Échec de la requête : ${url}`);
}

/** GET JSON. */
export async function fetchJson(url, options = {}) {
    const body = await fetchText(url, {
        ...options,
        headers: { Accept: "application/json", ...(options.headers ?? {}) },
    });
    return JSON.parse(body);
}

/** Résout une URL relative. */
export function absoluteUrl(value, base) {
    if (typeof value !== "string" || value.trim() === "") return null;
    try {
        return new URL(value.trim(), base).href;
    } catch {
        return null;
    }
}
