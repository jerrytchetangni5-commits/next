import fs from "fs-extra";

import { scrapeScholyHubListing, ajoutScholyHubScholarships } from "../sources/scholyhub.mjs";
import { saveToJson } from "../exporter.mjs";
import { createScholarshipSnapshot, findNewOrChangedScholarships } from "../scholarship-delta.mjs";

async function main() {
    console.log("Collecte des bourses ScholyHub");

    // 1. Listing (une seule page depuis la refonte Astro du site)
    const allScholarships = await scrapeScholyHubListing();
    console.log(`${allScholarships.length} bourses brutes collectées`);
    if (allScholarships.length === 0) {
        throw new Error("Aucune bourse n'a été collectée; aucune donnée ne sera publiée.");
    }

    // 2. Enrichissement sur chaque page de détail
    const enrichedData = await ajoutScholyHubScholarships(allScholarships);
    console.log(`${enrichedData.length} bourses enrichies`);

    // 3. Delta par rapport à l'instantané précédent
    const statePath = "storage/scholyhub-state.json";
    const previousData = await fs.pathExists(statePath)
        ? await fs.readJson(statePath)
        : [];
    if (!Array.isArray(previousData)) {
        throw new Error(`L'instantané précédent est invalide: ${statePath}`);
    }

    const snapshot = createScholarshipSnapshot(enrichedData, previousData);
    const changedData = findNewOrChangedScholarships(snapshot, previousData);

    await saveToJson(statePath, snapshot);
    await saveToJson("storage/scholarships.json", changedData);
    console.log(`${changedData.length} bourses nouvelles ou modifiées`);
    console.log(`${snapshot.length} bourses enregistrées dans ${statePath}`);
    console.log(`${changedData.length} bourses sauvegardées dans storage/scholarships.json`);
    console.log("Scraping des bourses terminé.");
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
