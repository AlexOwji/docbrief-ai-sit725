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

The API returns a JSON object containing an error message.

Example: Empty or whitespace-only text (HTTP 400)

```json
{
  "error": "Text must not be empty."
}
```

Example: Text exceeds 20,000 characters (HTTP 400)

```json
{
  "error": "Text must be 20,000 characters or fewer."
}
```

Example: Invalid AI response (HTTP 502)

```json
{
  "error": "Unable to generate a valid analysis."
}
```

HTTP status codes:
- 400: Invalid document text
- 502: Invalid response or failure from the AI service
- 504: AI service timeout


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

