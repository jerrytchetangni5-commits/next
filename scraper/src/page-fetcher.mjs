/**
 * Récupère une page : HTTP d'abord (rapide), navigateur seulement si le site
 * répond 403/429 (challenge Cloudflare).
 */

import { fetchText } from "./http.mjs";
import { fetchWithBrowser } from "./browser-fallback.mjs";

export async function fetchPage(url, options = {}) {
    try {
        return await fetchText(url, options);
    } catch (error) {
        if (!error.blocked) throw error;
        console.warn(`  ↳ Blocage détecté sur ${url}, bascule sur le navigateur…`);
        return fetchWithBrowser(url, { as: "html" });
    }
}
