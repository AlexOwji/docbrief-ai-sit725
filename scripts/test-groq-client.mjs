import { readFileSync } from "node:fs";
import { analyseDocument } from "../src/lib/ai/analyse-document.ts";

const documentText = readFileSync(
    "tests/fixtures/sample-lecture.txt",
    "utf8"
);

const analysis = await analyseDocument(documentText);

console.log("Validated Groq response:");
console.log(JSON.stringify(analysis, null, 2));

console.log("\nIntegration test: PASS");
