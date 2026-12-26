import { readFileSync } from "node:fs";

const apiKey = process.env.GROQ_API_KEY;
const model = process.env.GROQ_MODEL;
const baseUrl = process.env.GROQ_BASE_URL;

if (!apiKey || !model || !baseUrl) {
    throw new Error("Missing Groq environment variables.");
}

const template = readFileSync(
    "prompts/summary-prompt.md",
    "utf8"
);

const fixture = process.argv[2] || "tests/fixtures/sample-lecture.txt";

const document = readFileSync(fixture, "utf8");

console.log("Test document:", fixture);

const prompt = template.replace(
    "{{DOCUMENT_TEXT}}",
    () =>document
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
        signal: AbortSignal.timeout(120000)
    }
);

if (!response.ok) {
    const errorDetails = await response.text();
    throw new Error(
        `Groq API failed: HTTP ${response.status}\n${errorDetails}`
    );
}

const result = await response.json();
const analysis = JSON.parse(
    result.choices[0].message.content
);

console.log("Model:", model);
console.log(JSON.stringify(analysis, null, 2));

console.log("\n--- Test Results ---");
console.log("Summary:", Boolean(analysis.summary));
console.log("Key points:", analysis.keyPoints?.length);
console.log("Keywords:", analysis.keywords?.length);
console.log("Category:", analysis.category);
