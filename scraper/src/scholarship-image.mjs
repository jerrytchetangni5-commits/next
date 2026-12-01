function isGenericIcon(url) {
    const hostname = url.hostname.toLowerCase();
    const pathname = url.pathname.toLowerCase();

    if (
        (hostname === "google.com" || hostname.endsWith(".google.com"))
        && pathname === "/s2/favicons"
    ) {
        return true;
    }

    return /(?:^|\/)(?:favicon(?:-\d+x\d+)?|apple-touch-icon(?:-\d+x\d+)?)(?:\.[^/]*)?$/i.test(pathname);
}

function getAttribute(tag, name) {
    const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
    return match?.slice(1).find((value) => value !== undefined) ?? null;
}

export function selectScholarshipImage(candidates, baseUrl) {
    const values = Array.isArray(candidates) ? candidates : [candidates];

    for (const candidate of values) {
        if (typeof candidate !== "string" || candidate.trim() === "") continue;

        try {
            const url = baseUrl
                ? new URL(candidate.trim(), baseUrl)
                : new URL(candidate.trim());

            if (!["http:", "https:"].includes(url.protocol) || isGenericIcon(url)) {
                continue;
            }

            return url.href;
        } catch {
            continue;
        }
    }

    return null;
}

export function normalizeScholarshipImage(image, baseUrl) {
    return selectScholarshipImage([image], baseUrl);
}

export function extractOpenGraphImage(html, pageUrl) {
    const candidates = [];

    for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
        const property = (getAttribute(tag, "property") || getAttribute(tag, "name") || "").toLowerCase();
        if (!["og:image", "og:image:secure_url", "twitter:image", "twitter:image:src"].includes(property)) {
            continue;
        }

        const content = getAttribute(tag, "content");
        if (content) candidates.push(content.replace(/&amp;/gi, "&"));
    }

    return selectScholarshipImage(candidates, pageUrl);
}

export async function fetchOfficialScholarshipImage(pageUrl, officialWebsite) {
    const page = new URL(pageUrl);
    const official = new URL(officialWebsite);

    if (
        page.protocol !== "https:"
        || official.protocol !== "https:"
        || page.hostname !== official.hostname
        || page.username
        || page.password
        || official.username
        || official.password
        || page.pathname === "/"
    ) {
        return null;
    }

    const response = await fetch(page.href, {
        headers: { Accept: "text/html" },
        redirect: "error",
        signal: AbortSignal.timeout(8_000),
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    if (!response.headers.get("content-type")?.toLowerCase().includes("text/html")) {
        throw new Error("La page officielle ne renvoie pas de HTML");
    }

    const html = await response.text();
    if (html.length > 1_000_000) {
        throw new Error("La page officielle dépasse la limite de taille autorisée");
    }

    return extractOpenGraphImage(html, page.href);
}
