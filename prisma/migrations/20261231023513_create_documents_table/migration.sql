-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "title" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "original_filename" TEXT,
    "original_text" TEXT NOT NULL,
    "source_hash" CHAR(64) NOT NULL,
    "summary" TEXT NOT NULL,
    "key_points" TEXT[],
    "keywords" TEXT[],
    "category" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "documents_created_at_id_idx" ON "documents"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "documents_source_hash_title_key" ON "documents"("source_hash", "title");
