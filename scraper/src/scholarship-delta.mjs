function sortObjectKeys(value) {
    if (Array.isArray(value)) {
        return value.map(sortObjectKeys);
    }

    if (value && typeof value === "object") {
        return Object.keys(value)
            .sort()
            .reduce((sorted, key) => {
                sorted[key] = sortObjectKeys(value[key]);
                return sorted;
            }, {});
    }

    return value;
}

function scholarshipLink(scholarship) {
    if (typeof scholarship?.link !== "string" || scholarship.link.trim() === "") {
        throw new Error("Chaque bourse doit avoir un lien pour être comparée.");
    }

    return scholarship.link.trim();
}

export function createScholarshipSnapshot(current, previous) {
    if (!Array.isArray(current) || !Array.isArray(previous)) {
        throw new Error("Les instantanés de bourses doivent être des tableaux.");
    }

    const previousByLink = new Map(
        previous.map((scholarship) => [scholarshipLink(scholarship), scholarship])
    );
    const currentLinks = new Set();
    const snapshot = current.map((scholarship) => {
        const link = scholarshipLink(scholarship);
        currentLinks.add(link);

        const oldScholarship = previousByLink.get(link);
        if (!oldScholarship) {
            return scholarship;
        }

        const merged = { ...oldScholarship, ...scholarship };
        for (const [key, value] of Object.entries(merged)) {
            if ((value === null || value === "") && oldScholarship[key] != null) {
                merged[key] = oldScholarship[key];
            }
        }

        return merged;
    });

    for (const scholarship of previous) {
        if (!currentLinks.has(scholarshipLink(scholarship))) {
            snapshot.push(scholarship);
        }
    }

    return snapshot;
}

export function findNewOrChangedScholarships(current, previous) {
    if (!Array.isArray(current) || !Array.isArray(previous)) {
        throw new Error("Les instantanés de bourses doivent être des tableaux.");
    }

    const previousByLink = new Map(
        previous.map((scholarship) => [
            scholarshipLink(scholarship),
            JSON.stringify(sortObjectKeys(scholarship)),
        ])
    );

    return current.filter((scholarship) => {
        const link = scholarshipLink(scholarship);
        const previousData = previousByLink.get(link);

        return previousData === undefined
            || previousData !== JSON.stringify(sortObjectKeys(scholarship));
    });
}
