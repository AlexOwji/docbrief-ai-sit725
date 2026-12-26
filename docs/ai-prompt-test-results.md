# DocBrief AI – AI Prompt Test Results

## Test Configuration

- Provider: Groq Cloud
- Model: openai/gpt-oss-20b
- API: Groq Chat Completions
- Prompt: prompts/summary-prompt.md
- Test date: 25 December 2026

The prompt was tested using three synthetic documents.
API credentials were loaded from .env.local and are not
included in this report.

## Final Test Results

| Test | Expected category | Actual category | Key points | Keywords | Result |
|------|-------------------|-----------------|------------|----------|--------|
| Lecture notes | Lecture notes | Lecture notes | 4 | 6 | Pass |
| Journal article | Journal article | Journal article | 5 | 6 | Pass |
| Assignment brief | Assignment brief | Assignment brief | 5 | 5 | Pass |

All three final responses were successfully parsed as JSON.
The required output fields were present, and the array counts
were within the specified ranges.

## Accuracy Review

The lecture notes response correctly described the purpose
and main levels of software testing.

The journal article response preserved the study results,
sample size and limitations.

The final assignment brief response correctly identified
the required frontend, backend, database, add/delete
operations and submission requirements.

## Issues and Improvements

During initial testing, the assignment response incorrectly
generalised the add/delete requirements as full CRUD.

The prompt was revised to:
- Preserve the exact scope of requirements.
- Avoid unsupported assumptions.
- Prefer keywords found in the source document.
- Apply accuracy rules to summaries, key points and keywords.

The final assignment test no longer contained the CRUD error.

## Limitations

These were manual reviews using three small synthetic documents.
Results do not prove accuracy for every document.

Runtime validation and automated error handling will be
implemented in later Sprint 1 tasks.

## Conclusion

The prompt is suitable for initial MVP integration.

No RAG framework, additional AI services or automated
accuracy-scoring system is required.
