import { readFileSync } from "node:fs";
import { generateAnalysis } from "../src/lib/ai/groq-client.ts";

const documentText = readFileSync(
    "tests/fixtures/sample-lecture.txt",
    "utf8"
);

const result = await generateAnalysis(documentText);

console.log("Groq client response:");
console.log(result);
