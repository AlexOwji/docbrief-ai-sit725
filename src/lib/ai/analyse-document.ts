import { generateAnalysis } from "./groq-client.ts";
import { parseAnalysis } from "./parse-analysis.ts";
import type { AnalyseResponse } from "./types.ts";

export async function analyseDocument(
    documentText: string
): Promise<AnalyseResponse> {
    const rawResponse = await generateAnalysis(documentText);

    return parseAnalysis(rawResponse);
}
