import {
    DOCUMENT_CATEGORIES,
    type AnalyseResponse
} from "./types.ts";

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim().length > 0;
}

function isValidStringArray(
    value: unknown,
    min: number,
    max: number
): value is string[] {
    return Array.isArray(value)
        && value.length >= min
        && value.length <= max
        && value.every(isNonEmptyString);
}

export function parseAnalysis(raw: string): AnalyseResponse {
    let parsed: unknown;

    try {
        parsed = JSON.parse(raw);
    } catch {
        throw new Error("Invalid AI response: not valid JSON.");
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Invalid AI response: expected an object.");
    }

    const data = parsed as Record<string, unknown>;

    if (!isNonEmptyString(data.summary)) {
        throw new Error("Invalid AI response: summary.");
    }

    if (!isValidStringArray(data.keyPoints, 3, 5)) {
        throw new Error("Invalid AI response: keyPoints.");
    }

    if (!isValidStringArray(data.keywords, 3, 8)) {
        throw new Error("Invalid AI response: keywords.");
    }

    if (!DOCUMENT_CATEGORIES.some(c => c === data.category)) {
        throw new Error("Invalid AI response: category.");
    }

    return {
        summary: data.summary,
        keyPoints: data.keyPoints,
        keywords: data.keywords,
        category: data.category as AnalyseResponse["category"]
    };
}
