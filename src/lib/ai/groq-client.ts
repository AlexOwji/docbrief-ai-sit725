import { readFile } from "node:fs/promises";
import { join } from "node:path";

interface GroqResponse {
    choices?: {
        message?: {
            content?: string;
        };
    }[];
}

export async function generateAnalysis(
    documentText: string
): Promise<string> {
    const apiKey = process.env.GROQ_API_KEY;
    const model = process.env.GROQ_MODEL;
    const baseUrl = process.env.GROQ_BASE_URL;

    if (!apiKey || !model || !baseUrl) {
        throw new Error("Missing Groq configuration.");
    }

    const template = await readFile(
        join(process.cwd(), "prompts", "summary-prompt.md"),
        "utf8"
    );

    const prompt = template.replace(
        "{{DOCUMENT_TEXT}}",
        () => documentText
    );

    const response = await fetch(
        `${baseUrl.replace(/\/$/, "")}/chat/completions`,
        {
            method: "POST",
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model,
                messages: [
                    {
                        role: "user",
                        content: prompt
                    }
                ],
                response_format: {
                    type: "json_object"
                },
                stream: false
            }),
            signal: AbortSignal.timeout(
                Number(process.env.GROQ_TIMEOUT_MS) || 120000
            )
        }
    );

    if (!response.ok) {
        throw new Error(
            `Groq API request failed: HTTP ${response.status}`
        );
    }

    const result = (await response.json()) as GroqResponse;
    const content = result.choices?.[0]?.message?.content;

    if (!content) {
        throw new Error("Groq returned an empty response.");
    }

    return content;
}
