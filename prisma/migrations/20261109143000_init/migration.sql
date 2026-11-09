-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('douyin', 'wechat_channels', 'xiaohongshu');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_groups" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '内容品牌',
    "status" TEXT NOT NULL DEFAULT 'active',
    "description" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "account_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_accounts" (
    "id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "platform" "Platform" NOT NULL,
    "platform_uid" TEXT,
    "display_name" TEXT NOT NULL,
    "profile_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "platform_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_profiles" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "positioning" TEXT,
    "audience" JSONB NOT NULL DEFAULT '{}',
    "content_rules" JSONB NOT NULL DEFAULT '{}',
    "writing_rules" JSONB NOT NULL DEFAULT '{}',
    "score_threshold" INTEGER NOT NULL DEFAULT 85,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "account_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_items" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "content_type" TEXT NOT NULL DEFAULT 'video',
    "topic_id" UUID,
    "external_key" TEXT,
    "source_type" TEXT NOT NULL DEFAULT 'manual',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "content_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_targets" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "plan_at" TIMESTAMPTZ(6),
    "status" TEXT NOT NULL DEFAULT 'planned',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "content_targets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_versions" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "content_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT,
    "size_bytes" BIGINT,
    "sha256" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_asset_links" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "version_id" UUID,
    "asset_id" UUID NOT NULL,
    "asset_role" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "content_asset_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publications" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "title" TEXT,
    "platform_post_id" TEXT,
    "post_url" TEXT,
    "normalized_url" TEXT,
    "dedupe_key" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'published',
    "import_batch_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_metrics" (
    "id" UUID NOT NULL,
    "publication_id" UUID NOT NULL,
    "metric_as_of" TIMESTAMPTZ(6) NOT NULL,
    "captured_at" TIMESTAMPTZ(6) NOT NULL,
    "metric_source" TEXT NOT NULL,
    "metrics" JSONB NOT NULL,
    "raw_values" JSONB NOT NULL DEFAULT '{}',
    "availability" JSONB NOT NULL DEFAULT '{}',
    "idempotency_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "publication_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_metrics" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "metric_date" DATE NOT NULL,
    "captured_at" TIMESTAMPTZ(6) NOT NULL,
    "metrics" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "account_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topic_ideas" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "pain_point" TEXT,
    "account_group_id" UUID,
    "source_ref" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "topic_ideas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reference_posts" (
    "id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "source_url" TEXT NOT NULL,
    "author_name" TEXT,
    "observations" JSONB NOT NULL DEFAULT '{}',
    "rights_status" TEXT NOT NULL DEFAULT 'unknown',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "reference_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "content_id" UUID NOT NULL,
    "version_id" UUID,
    "review_type" TEXT NOT NULL,
    "score" DECIMAL(5,2),
    "result" TEXT NOT NULL,
    "reviewer_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_jobs" (
    "id" UUID NOT NULL,
    "job_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "content_id" UUID,
    "request_ref" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "result_ref" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'system',

    CONSTRAINT "external_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" UUID NOT NULL,
    "source_file" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "file_sha256" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "mapping_version" TEXT NOT NULL DEFAULT 'v1',
    "mapping" JSONB NOT NULL DEFAULT '{}',
    "account_id" UUID,
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "valid_rows" INTEGER NOT NULL DEFAULT 0,
    "failed_rows" INTEGER NOT NULL DEFAULT 0,
    "committed_rows" INTEGER NOT NULL DEFAULT 0,
    "duplicate_rows" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'uploaded',
    "headers" JSONB NOT NULL DEFAULT '[]',
    "error_summary" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'import',
    "committed_at" TIMESTAMPTZ(6),

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_rows" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "row_no" INTEGER NOT NULL,
    "raw_data" JSONB NOT NULL,
    "normalized_data" JSONB,
    "error_code" TEXT,
    "error_detail" TEXT,
    "record_ref" UUID,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "import_rows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_jobs" (
    "id" UUID NOT NULL,
    "job_id" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(6),
    "ended_at" TIMESTAMPTZ(6),
    "result" TEXT,
    "error_detail" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,

    CONSTRAINT "sync_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feishu_record_links" (
    "id" UUID NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" UUID NOT NULL,
    "app_token" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "record_id" TEXT NOT NULL,
    "sync_version" INTEGER NOT NULL DEFAULT 0,
    "last_hash" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'feishu',

    CONSTRAINT "feishu_record_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "changed_fields" JSONB,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE INDEX "account_groups_status_idx" ON "account_groups"("status");

-- CreateIndex
CREATE INDEX "platform_accounts_group_id_idx" ON "platform_accounts"("group_id");

-- CreateIndex
CREATE INDEX "platform_accounts_status_idx" ON "platform_accounts"("status");

-- CreateIndex
CREATE UNIQUE INDEX "platform_accounts_platform_platform_uid_key" ON "platform_accounts"("platform", "platform_uid");

-- CreateIndex
CREATE UNIQUE INDEX "account_profiles_account_id_key" ON "account_profiles"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_items_external_key_key" ON "content_items"("external_key");

-- CreateIndex
CREATE INDEX "content_items_status_idx" ON "content_items"("status");

-- CreateIndex
CREATE INDEX "content_items_created_at_idx" ON "content_items"("created_at");

-- CreateIndex
CREATE INDEX "content_targets_account_id_plan_at_idx" ON "content_targets"("account_id", "plan_at");

-- CreateIndex
CREATE INDEX "content_targets_content_id_idx" ON "content_targets"("content_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_versions_content_id_version_no_key" ON "content_versions"("content_id", "version_no");

-- CreateIndex
CREATE INDEX "assets_sha256_idx" ON "assets"("sha256");

-- CreateIndex
CREATE INDEX "content_asset_links_content_id_idx" ON "content_asset_links"("content_id");

-- CreateIndex
CREATE UNIQUE INDEX "publications_dedupe_key_key" ON "publications"("dedupe_key");

-- CreateIndex
CREATE INDEX "publications_account_id_published_at_idx" ON "publications"("account_id", "published_at");

-- CreateIndex
CREATE INDEX "publications_published_at_idx" ON "publications"("published_at");

-- CreateIndex
CREATE INDEX "publications_status_idx" ON "publications"("status");

-- CreateIndex
CREATE INDEX "publications_import_batch_id_idx" ON "publications"("import_batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "publication_metrics_idempotency_key_key" ON "publication_metrics"("idempotency_key");

-- CreateIndex
CREATE INDEX "publication_metrics_publication_id_metric_as_of_idx" ON "publication_metrics"("publication_id", "metric_as_of");

-- CreateIndex
CREATE INDEX "publication_metrics_captured_at_idx" ON "publication_metrics"("captured_at");

-- CreateIndex
CREATE INDEX "account_metrics_account_id_metric_date_idx" ON "account_metrics"("account_id", "metric_date");

-- CreateIndex
CREATE INDEX "reviews_content_id_idx" ON "reviews"("content_id");

-- CreateIndex
CREATE UNIQUE INDEX "external_jobs_job_id_key" ON "external_jobs"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "external_jobs_provider_request_ref_key" ON "external_jobs"("provider", "request_ref");

-- CreateIndex
CREATE INDEX "import_batches_file_sha256_idx" ON "import_batches"("file_sha256");

-- CreateIndex
CREATE INDEX "import_batches_status_idx" ON "import_batches"("status");

-- CreateIndex
CREATE INDEX "import_batches_created_at_idx" ON "import_batches"("created_at");

-- CreateIndex
CREATE INDEX "import_rows_batch_id_status_idx" ON "import_rows"("batch_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "import_rows_batch_id_row_no_key" ON "import_rows"("batch_id", "row_no");

-- CreateIndex
CREATE UNIQUE INDEX "sync_jobs_job_id_key" ON "sync_jobs"("job_id");

-- CreateIndex
CREATE UNIQUE INDEX "feishu_record_links_entity_type_entity_id_table_id_key" ON "feishu_record_links"("entity_type", "entity_id", "table_id");

-- CreateIndex
CREATE INDEX "audit_logs_occurred_at_idx" ON "audit_logs"("occurred_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- AddForeignKey
ALTER TABLE "platform_accounts" ADD CONSTRAINT "platform_accounts_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "account_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_profiles" ADD CONSTRAINT "account_profiles_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "platform_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topic_ideas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_targets" ADD CONSTRAINT "content_targets_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_targets" ADD CONSTRAINT "content_targets_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "platform_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_versions" ADD CONSTRAINT "content_versions_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_asset_links" ADD CONSTRAINT "content_asset_links_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_asset_links" ADD CONSTRAINT "content_asset_links_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "content_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_asset_links" ADD CONSTRAINT "content_asset_links_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "content_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "platform_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_metrics" ADD CONSTRAINT "publication_metrics_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "publications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_metrics" ADD CONSTRAINT "account_metrics_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "platform_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topic_ideas" ADD CONSTRAINT "topic_ideas_account_group_id_fkey" FOREIGN KEY ("account_group_id") REFERENCES "account_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "content_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_jobs" ADD CONSTRAINT "external_jobs_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "content_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "platform_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "import_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Non-null platform post ids are unique per account. Null ids stay allowed.
CREATE UNIQUE INDEX "publications_account_post_id_key"
  ON "publications" ("account_id", "platform_post_id")
  WHERE "platform_post_id" IS NOT NULL AND "deleted_at" IS NULL;

-- Snapshots are append-only. Payload updates and deletes are rejected.
CREATE OR REPLACE FUNCTION reject_publication_metric_mutation()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'publication_metrics are append-only';
  END IF;
  IF NEW.metrics::text IS DISTINCT FROM OLD.metrics::text
     OR NEW.raw_values::text IS DISTINCT FROM OLD.raw_values::text
     OR NEW.availability::text IS DISTINCT FROM OLD.availability::text
     OR NEW.metric_as_of IS DISTINCT FROM OLD.metric_as_of
     OR NEW.metric_source IS DISTINCT FROM OLD.metric_source
     OR NEW.publication_id IS DISTINCT FROM OLD.publication_id
     OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
  THEN
    RAISE EXCEPTION 'publication_metrics are append-only';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER publication_metrics_append_only
  BEFORE UPDATE OR DELETE ON "publication_metrics"
  FOR EACH ROW EXECUTE FUNCTION reject_publication_metric_mutation();

