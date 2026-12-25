import test from "node:test";
import assert from "node:assert/strict";

import { parseAnalysis } from "../src/lib/ai/parse-analysis.ts";

const valid = {
    summary: "This document introduces software testing.",
    keyPoints: [
        "Unit testing checks individual functions.",
        "Integration testing checks connected components.",
        "System testing checks the application."
    ],
    keywords: [
        "Software testing",
        "Unit testing",
        "Integration testing"
    ],
    category: "Lecture notes"
};

test("accepts valid AI analysis", () => {
    const result = parseAnalysis(JSON.stringify(valid));
    assert.deepEqual(result, valid);
});

test("rejects invalid JSON", () => {
    assert.throws(
        () => parseAnalysis("not valid JSON"),
        /not valid JSON/
    );
});

test("rejects empty summary", () => {
    assert.throws(
        () => parseAnalysis(JSON.stringify({
            ...valid,
            summary: ""
        })),
        /summary/
    );
});

test("rejects too few key points", () => {
    assert.throws(
        () => parseAnalysis(JSON.stringify({
            ...valid,
            keyPoints: ["Only one point"]
        })),
        /keyPoints/
    );
});

test("rejects too many keywords", () => {
    assert.throws(
        () => parseAnalysis(JSON.stringify({
            ...valid,
            keywords: Array(9).fill("keyword")
        })),
        /keywords/
    );
});

test("rejects unknown categories", () => {
    assert.throws(
        () => parseAnalysis(JSON.stringify({
            ...valid,
            category: "Unknown category"
        })),
        /category/
    );
});
