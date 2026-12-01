import test from "node:test";
import assert from "node:assert/strict";
import {
    createScholarshipSnapshot,
    findNewOrChangedScholarships,
} from "../src/scholarship-delta.mjs";

test("unchanged scholarships are omitted from the delta", () => {
    const previous = [{ link: "https://example.com/a", title: "A", country: "France" }];

    assert.deepEqual(findNewOrChangedScholarships(previous, previous), []);
});

test("new scholarships and changed fields are included in the delta", () => {
    const previous = [{ link: "https://example.com/a", title: "A" }];
    const current = [
        { link: "https://example.com/a", title: "A updated" },
        { link: "https://example.com/b", title: "B" },
    ];

    assert.deepEqual(findNewOrChangedScholarships(current, previous), current);
});

test("property ordering alone does not count as a change", () => {
    const previous = [{ link: "https://example.com/a", title: "A", country: "France" }];
    const current = [{ country: "France", title: "A", link: "https://example.com/a" }];

    assert.deepEqual(findNewOrChangedScholarships(current, previous), []);
});

test("snapshot keeps prior records missing from a partial crawl and preserves unavailable values", () => {
    const previous = [
        { link: "https://example.com/a", title: "A", details: "Existing details" },
        { link: "https://example.com/b", title: "B" },
    ];
    const current = [{ link: "https://example.com/a", title: "A", details: null }];

    assert.deepEqual(createScholarshipSnapshot(current, previous), [
        { link: "https://example.com/a", title: "A", details: "Existing details" },
        previous[1],
    ]);
});

test("invalid records without a link fail explicitly", () => {
    assert.throws(
        () => findNewOrChangedScholarships([{ title: "No link" }], []),
        /doit avoir un lien/
    );
});
