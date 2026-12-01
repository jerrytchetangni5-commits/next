import test from "node:test";
import assert from "node:assert/strict";
import {
    extractOpenGraphImage,
    normalizeScholarshipImage,
    selectScholarshipImage,
} from "../src/scholarship-image.mjs";
import {
    createScholarshipSnapshot,
    findNewOrChangedScholarships,
} from "../src/scholarship-delta.mjs";

test("a specific image is preferred over a Google favicon", () => {
    assert.equal(
        selectScholarshipImage([
            "https://www.google.com/s2/favicons?domain=cddrl.fsi.stanford.edu&sz=128",
            "https://images.example.org/fisher-family-fellows.jpg",
        ]),
        "https://images.example.org/fisher-family-fellows.jpg"
    );
});

test("relative specific image URLs are resolved against the scholarship page", () => {
    assert.equal(
        normalizeScholarshipImage("/images/fisher-family-fellows.jpg", "https://scholyhub.com/scholarships/fisher"),
        "https://scholyhub.com/images/fisher-family-fellows.jpg"
    );
});

test("invalid and generic icon URLs are not treated as scholarship images", () => {
    assert.equal(
        selectScholarshipImage([
            "https://www.google.com/s2/favicons?domain=cddrl.fsi.stanford.edu&sz=128",
            "javascript:alert(1)",
        ]),
        null
    );
});

test("the scholarship page Open Graph image is selected over its favicon", () => {
    const html = `
        <meta property="og:image" content="https://images.example.org/fisher-family-fellows.jpg?x=1&amp;y=2">
        <meta property="og:image:secure_url" content="https://www.google.com/s2/favicons?domain=example.org">
    `;

    assert.equal(
        extractOpenGraphImage(html, "https://scholyhub.com/scholarships/fisher"),
        "https://images.example.org/fisher-family-fellows.jpg?x=1&y=2"
    );
});

test("snapshot replaces an old favicon when no specific image is found", () => {
    const link = "https://scholyhub.com/scholarships/fisher-family-fellows/";
    const previous = [{
        link,
        title: "Fisher Family Summer Fellows",
        image: "https://www.google.com/s2/favicons?domain=cddrl.fsi.stanford.edu&sz=128",
    }];
    const current = [{ ...previous[0], image: null }];
    const snapshot = createScholarshipSnapshot(current, previous);

    assert.deepEqual(snapshot[0].image, null);
    assert.deepEqual(findNewOrChangedScholarships(snapshot, previous), snapshot);
});
