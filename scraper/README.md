# Scraper bourses — ScholyHub & ScholarshipsAds

Collecte les bourses depuis deux sites, enrichit chaque fiche sur sa page de détail,
puis écrit les résultats en JSON.

```bash
npm run scrape:hub   # ScholyHub  -> storage/scholarships.json + storage/scholyhub-state.json
npm run scrape:ads   # ScholarshipsAds -> data/raw-scholarshipsads.json + data/scholarshipsads-final.json
npm test             # tests du delta et des images
```

## Pourquoi ça ne bloque plus

### ScholyHub — https://scholyhub.com

*Le* problème n'était pas l'anti-robot : le site a été refait en **Astro** (décembre 2026)
et l'ancien scraper cherchait des sélecteurs devenus inexistants.

| Avant (WordPress) | Maintenant (Astro) |
| --- | --- |
| `.sh-listing-card-wrap` | `.sx-item` (attributs `data-*`) |
| pagination `/scholarships/page/2/` | tout sur `/scholarships/` (244 bourses) |
| `#sh-about`, `.sh-info-card__body` | `.sh-hero`, `.sh-card`, `ul.sh-benefits`, `ol.sh-reqs` |

Aucune protection anti-robot : un simple `GET` (10 pages d'affilée testées en 200) suffit.
Le site n'a plus d'image ni de description par bourse : l'image utilisée est la photo du
pays (`.sh-hero__bg`) et la description est reconstruite à partir des faits vérifiés.

### ScholarshipsAds — https://www.scholarshipsads.com

Ce site est derrière **Cloudflare**. Les pages `/latest-scholarships?page=N` et l'API
`/data/scholarships` renvoient `403 — Just a moment…` dès qu'on insiste (c'est ce qui
faisait échouer l'ancien scraper à partir de la page 2).

On ne cherche pas à casser le challenge : l'éditeur publie ses données **pour les agents**
(`/robots.txt` → *« AI assistants and agents: start at /llms.txt »*). On utilise donc :

- `/llms-full.txt` → les 263 bourses en **une seule requête** (titre, URL, pays, niveau, deadline, financement) ;
- `/<slug>.md` → chaque fiche en **Markdown** (Key facts, Benefits, Eligibility, Required documents, How to apply).

Ces deux endpoints répondent `200` sans challenge (263 fiches testées). Si un `403` apparaît
quand même, `src/page-fetcher.mjs` bascule sur un Chrome réel (Playwright) qui laisse
Cloudflare terminer son challenge, puis récupère le HTML.

## Architecture

```
src/
  http.mjs               client HTTP poli : en-têtes navigateur, 1 requête/domaine,
                         cookies Cloudflare, retries + backoff, BlockedError
  browser-fallback.mjs   Chrome (Playwright) utilisé seulement si 403/429
  page-fetcher.mjs       HTTP d'abord, navigateur en secours
  sources/
    selector.mjs                    sélecteurs ScholyHub (Astro)
    scholyhub.mjs                   listing + détail ScholyHub (cheerio)
    scholarshipsads/selector.mjs    endpoints + sections Markdown
    scholarshipsads/markdown.mjs    découpage des fiches .md
    scholarshipsads/scholarshipsads.mjs  liste + détail ScholarshipsAds
  scripts/               points d'entrée npm run scrape:hub / scrape:ads
  scholarship-delta.mjs  diff avec l'instantané précédent
  scholarship-image.mjs  choix / normalisation des images
```

Chaque requête est espacée (`SCHOLYHUB_DELAY_MS`, `ADS_DELAY_MS`, 900–1000 ms par défaut) :
les deux sites répondent correctement à ce rythme, et c'est la limite raisonnable pour ne
pas se faire filtrer.

## Variables d'environnement

| Variable | Effet |
| --- | --- |
| `SCHOLYHUB_DELAY_MS` | pause entre deux requêtes ScholyHub (défaut 900) |
| `ADS_DELAY_MS` | pause entre deux requêtes ScholarshipsAds (défaut 1000) |
| `SCRAPER_HEADLESS=false` | affiche le Chrome de secours (défaut : `true`) |

## Champs produits

`title`, `country`, `university`, `domain`, `level`, `deadline`, `description`, `details`,
`funding_type`, `benefits`, `requirements`, `required_documents`, `image`, `link`,
`summary`, `apply_link`, `official_website`, `source`.

## Points connus

- **ScholyHub** ne publie plus de section « documents requis » → `required_documents`
  reste souvent `null` (l'ancien instantané le complète quand la bourse existait déjà).
- **ScholarshipsAds** ne fournit pas d'image dans le Markdown → `image` pointe vers le
  favicon du site officiel (`google.com/s2/favicons`), comme dans les anciennes données.
- Si un site change encore de structure, le scraper échoue explicitement
  (« Aucune carte trouvée… ») au lieu de publier des données vides.
