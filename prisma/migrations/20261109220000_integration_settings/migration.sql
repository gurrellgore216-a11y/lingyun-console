CREATE TABLE "integration_settings" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "app_id" TEXT NOT NULL,
    "secret_cipher" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'unconfigured',
    "last_error" TEXT,
    "last_checked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID,
    "source_type" TEXT NOT NULL DEFAULT 'manual',

    CONSTRAINT "integration_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "integration_settings_provider_key" ON "integration_settings"("provider");
