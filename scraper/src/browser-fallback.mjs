/**
 * Secours navigateur : utilisé UNIQUEMENT quand le client HTTP reçoit un 403
 * (challenge Cloudflare « Just a moment… »).
 *
 * On ne cherche pas à casser le challenge : on ouvre la page dans un vrai Chrome
 * comme le ferait un visiteur, on attend que Cloudflare rende la main, puis on
 * récupère le HTML. Un seul contexte, une page à la fois.
 */

import { chromium } from "playwright";
import { USER_AGENT, sleep } from "./http.mjs";

let browserPromise = null;
let activeContexts = 0;

async function getBrowser() {
    if (!browserPromise) {
        browserPromise = chromium.launch({
            headless: process.env.SCRAPER_HEADLESS !== "false",
            args: ["--disable-blink-features=AutomationControlled"],
        });
    }
    return browserPromise;
}

const isChallenge = (title, text) =>
    /just a moment|attention required|checking your browser|un instant/i.test(
        `${title} ${text.slice(0, 400)}`
    );

/**
 * Récupère le contenu d'une URL via un vrai navigateur.
 * @param {string} url
 * @param {{ timeoutMs?: number, as?: "html"|"text" }} options
 */
export async function fetchWithBrowser(url, options = {}) {
    const { timeoutMs = 60_000, as = "html" } = options;

    const browser = await getBrowser();
    const context = await browser.newContext({
        userAgent: USER_AGENT,
        locale: "en-US",
        timezoneId: "Europe/Paris",
        viewport: { width: 1366, height: 900 },
        extraHTTPHeaders: { "Accept-Language": "en-US,en;q=0.9,fr;q=0.8" },
    });
    activeContexts += 1;

    try {
        const page = await context.newPage();
        const response = await page.goto(url, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
        });

        // Laisse Cloudflare terminer son challenge JS si présent.
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const state = await page.evaluate(() => ({
                title: document.title,
                text: document.body?.innerText ?? "",
            }));
            if (!isChallenge(state.title, state.text)) break;
            await sleep(1_500);
        }

        const status = response?.status() ?? 0;
        if (status >= 400) {
            throw new Error(`Le navigateur obtient aussi HTTP ${status} : ${url}`);
        }

        const content = as === "text"
            ? await page.evaluate(() => document.body?.innerText ?? "")
            : await page.content();

        return content;
    } finally {
        await context.close().catch(() => {});
        activeContexts -= 1;
    }
}

export async function closeBrowser() {
    if (browserPromise) {
        const browser = await browserPromise.catch(() => null);
        browserPromise = null;
        if (browser) await browser.close().catch(() => {});
    }
    activeContexts = 0;
}
