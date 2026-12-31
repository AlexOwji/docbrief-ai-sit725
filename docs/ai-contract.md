# DocBrief AI – AI API Contract

Related SRS: FR-03, FR-08 and Section 4.4.

## Endpoint

POST /api/analyse

This is the proposed endpoint name, to be confirmed with the team.

## Request

The frontend sends document text; the server validates it before calling the AI service.

Example:

{
  "text": "Software testing helps developers identify defects. Unit testing checks individual functions. Integration testing checks components working together. Automated testing helps detect regressions."
}

Rules:
- text must be a string containing at least one non-whitespace character.
- Empty or whitespace-only text must return HTTP 400.
- Maximum accepted text length: 20,000 characters.
- Input validation occurs on the server.

### How the text is checked

Validation is implemented in `src/lib/validation/document-text.ts`
(`validateDocumentText`) and the request body is read with
`src/lib/http/json-body.ts` (`readJsonBody`). The same module can be used in
the browser, so the Analyse page character counter applies identical rules.

1. The request must be sent as JSON (`Content-Type: application/json`), be no
   larger than 256 KB and contain a JSON object.
2. `text` must be a string. A missing field, number, null, array or object is
   rejected.
3. The text is cleaned before it is checked or sent to the AI:
   - Windows/old Mac line endings, PDF page breaks and vertical tabs become `\n`
   - invisible control characters are removed (tabs and newlines are kept);
     this includes NUL, which PostgreSQL cannot store
   - broken emoji halves are replaced with `�`
   - Unicode NFC normalisation is applied (e.g. "e" + accent becomes "é")
   - leading and trailing whitespace is trimmed
4. The cleaned text must not be empty.
5. The cleaned text must be no longer than 20,000 characters, counted as
   Unicode code points. This matches PostgreSQL `char_length`, so an emoji
   counts as 1 character (JavaScript's `.length` would count it as 2).

The cleaned text, not the original, is what gets sent to the AI and later
saved.

## Successful Response

{
  "summary": "Software testing helps identify defects and improve software reliability.",
  "keyPoints": [
    "Unit testing checks individual functions.",
    "Integration testing checks components working together.",
    "Automated testing helps detect regressions."
  ],
  "keywords": [
    "Software testing",
    "Unit testing",
    "Integration testing",
    "Automated testing"
  ],
  "category": "Lecture notes"
}

## Response Rules

- summary: non-empty string
- keyPoints: array containing 3 to 5 non-empty strings
- keywords: array containing 3 to 8 non-empty strings
- category: exactly one permitted category

Permitted categories:
- Lecture notes
- Journal article
- Assignment brief
- Textbook chapter
- Other


## Error Response

The API returns a JSON object containing an error message. Errors are built
with `toErrorResponse` in `src/lib/http/errors.ts`, which also adds:

- `code`: a stable, machine-readable value (e.g. `TEXT_EMPTY`). The frontend
  should display `error` and may use `code` for logic; tests should check
  `code` rather than the wording.
- `details`: only for errors about specific fields, a list of
  `{ "field": "...", "message": "..." }`.

Unexpected server errors never expose internal details; they return a generic
message with HTTP 500 and are logged on the server.

Example: Empty or whitespace-only text (HTTP 400)

```json
{
  "error": "Text must not be empty.",
  "code": "TEXT_EMPTY"
}
```

Example: Text exceeds 20,000 characters (HTTP 400)

```json
{
  "error": "Text must be 20,000 characters or fewer.",
  "code": "TEXT_TOO_LONG"
}
```

Example: text is missing or not a string (HTTP 400)

```json
{
  "error": "Text must be a string.",
  "code": "TEXT_NOT_STRING"
}
```

Example: Invalid AI response (HTTP 502)

```json
{
  "error": "Unable to generate a valid analysis.",
  "code": "UPSTREAM_ERROR"
}
```

HTTP status codes:
- 400: Invalid document text, or a malformed request body
  (`EMPTY_BODY`, `INVALID_ENCODING`, `INVALID_JSON`, `INVALID_BODY`)
- 413: Request body larger than 256 KB (`PAYLOAD_TOO_LARGE`)
- 415: Request not sent as JSON (`UNSUPPORTED_MEDIA_TYPE`)
- 500: Unexpected server error (`INTERNAL_ERROR`)
- 502: Invalid response or failure from the AI service (`UPSTREAM_ERROR`)
- 504: AI service timeout (`UPSTREAM_TIMEOUT`)


## Important Behaviour

- Groq Cloud is called only from the server.
- API credentials must never be sent to the browser.
- The AI output is a draft requiring user review.
- Generating an analysis does not automatically save it.
- Invalid AI output must not be reported as successful.
- The frontend may use a mock response during development.

## Integration Notes

The frontend should use the exact response field names:
summary, keyPoints, keywords and category.

The database team can store these fields after the user
reviews and approves the generated analysis.

Runtime response validation will be implemented in a
separate Sprint 1 task.

