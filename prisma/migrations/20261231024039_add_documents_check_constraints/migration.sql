-- Adds CHECK constraints to the documents table.
--
-- Prisma's schema language cannot describe these rules, so this migration was
-- created empty ("prisma migrate dev --create-only") and written by hand.
-- They repeat the rules the app already checks (pasted-text validation and
-- the AI output contract in docs/ai-contract.md) inside the database itself,
-- so even a bug in the app, a manual SQL insert or a future script cannot
-- store an invalid saved analysis (SRS FR-05, NFR-04).
--
-- Notes for readers:
-- - A CHECK passes when its condition is TRUE *or NULL*. That is why several
--   rules below say "IS NOT NULL" explicitly.
-- - char_length() counts Unicode characters (an emoji counts as 1), the same
--   way the app counts them with Array.from().
-- - "~ '[^[:space:]]'" means "contains at least one non-whitespace
--   character", i.e. the value is not blank.
-- - Prisma does not track CHECK constraints or functions, so they cause no
--   schema drift. To change a rule later, add a new migration that drops and
--   re-creates the constraint; never edit this file after it is pushed.

-- Helper: the SHA-256 fingerprint of a text as 64 lowercase hex characters.
-- It gives exactly the same result as Node's
--   createHash("sha256").update(text, "utf8").digest("hex")
-- which the save API uses to fill source_hash.
--
-- PostgreSQL only promises that functions used in CHECK constraints are
-- "immutable" (same input, same output, forever). The built-in convert_to()
-- is marked "stable" because character set conversions can, in theory, be
-- redefined. Converting to UTF-8 from a UTF-8 database never changes, so it is
-- safe to declare this wrapper IMMUTABLE. The function body is parsed when it
-- is created and every name is schema-qualified, so it also behaves the same
-- during database backups and restores.
CREATE FUNCTION "docbrief_sha256_hex"(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
RETURN pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(input, 'UTF8')), 'hex');

ALTER TABLE "documents"
  -- Title: required, not just spaces, and at most 200 characters so it fits
  -- on a Library card (SRS FR-04, FR-06).
  ADD CONSTRAINT "documents_title_check"
    CHECK (title ~ '[^[:space:]]' AND char_length(title) <= 200),

  -- Where the text came from: only pasted text or an uploaded PDF (SRS FR-01, FR-02).
  ADD CONSTRAINT "documents_source_type_check"
    CHECK (source_type IN ('text', 'pdf')),

  -- A PDF must have a file name and pasted text must not have one ("is it a
  -- PDF?" must equal "is there a file name?"). A file name, when present, is
  -- not blank and at most 255 characters (the usual file system limit).
  -- Only the name is kept, never the PDF itself (SRS FR-05, NFR-05).
  -- This rule deliberately says nothing about other source types, so an
  -- unknown type is reported by documents_source_type_check alone.
  ADD CONSTRAINT "documents_original_filename_check"
    CHECK (
      (source_type = 'pdf') = (original_filename IS NOT NULL)
      AND (
        original_filename IS NULL
        OR (original_filename ~ '[^[:space:]]' AND char_length(original_filename) <= 255)
      )
    ),

  -- The cleaned text: not blank and at most 20,000 characters, the same
  -- limit as MAX_DOCUMENT_CHARACTERS in src/lib/validation/document-text.ts.
  ADD CONSTRAINT "documents_original_text_check"
    CHECK (original_text ~ '[^[:space:]]' AND char_length(original_text) <= 20000),

  -- The fingerprint must really belong to this text, so the duplicate rule
  -- (unique source_hash + title) cannot be fooled by a wrong or stale hash.
  ADD CONSTRAINT "documents_source_hash_check"
    CHECK (source_hash = "docbrief_sha256_hex"(original_text)),

  -- The reviewed summary must not be blank (SRS FR-03, FR-04).
  ADD CONSTRAINT "documents_summary_check"
    CHECK (summary ~ '[^[:space:]]'),

  -- Key points: a simple list (one dimension) of 3 to 5 items, with no
  -- missing (NULL) or empty items. "array_position(..., NULL) IS NULL" means
  -- "NULL does not appear in the list".
  ADD CONSTRAINT "documents_key_points_check"
    CHECK (
      key_points IS NOT NULL
      AND array_ndims(key_points) = 1
      AND cardinality(key_points) BETWEEN 3 AND 5
      AND array_position(key_points, NULL) IS NULL
      AND '' <> ALL (key_points)
    ),

  -- Keywords: the same rules with 3 to 8 items (used by Library search, FR-06).
  ADD CONSTRAINT "documents_keywords_check"
    CHECK (
      keywords IS NOT NULL
      AND array_ndims(keywords) = 1
      AND cardinality(keywords) BETWEEN 3 AND 8
      AND array_position(keywords, NULL) IS NULL
      AND '' <> ALL (keywords)
    ),

  -- Category: exactly one of the five values in SRS FR-03, spelt the same as
  -- DOCUMENT_CATEGORIES in src/lib/ai/types.ts.
  ADD CONSTRAINT "documents_category_check"
    CHECK (category IN ('Lecture notes', 'Journal article', 'Assignment brief', 'Textbook chapter', 'Other'));
