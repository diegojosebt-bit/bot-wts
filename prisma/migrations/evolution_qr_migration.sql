-- Migración SQL para soporte multi-instancia de Evolution API v2 (WhatsApp QR / Baileys)
-- Compatible con Supabase PostgreSQL y el modelo Prisma "Workspace" de BOT WTS

ALTER TABLE "Workspace"
  ADD COLUMN IF NOT EXISTS "connection_type" TEXT NOT NULL DEFAULT 'evolution_qr',
  ADD COLUMN IF NOT EXISTS "evolution_server_url" TEXT,
  ADD COLUMN IF NOT EXISTS "evolution_api_key" TEXT,
  ADD COLUMN IF NOT EXISTS "evolution_instance_name" TEXT,
  ADD COLUMN IF NOT EXISTS "qr_status" TEXT NOT NULL DEFAULT 'disconnected',
  ADD COLUMN IF NOT EXISTS "connected_phone" TEXT,
  ADD COLUMN IF NOT EXISTS "last_message_sent_at" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "daily_outbound_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "daily_outbound_reset_at" TIMESTAMPTZ;

-- Índice único por instancia aislada (ej. botwts_<workspaceId>)
CREATE UNIQUE INDEX IF NOT EXISTS "Workspace_evolution_instance_name_key"
  ON "Workspace" ("evolution_instance_name");

-- Restricciones de integridad de dominio
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Workspace_connection_type_check'
  ) THEN
    ALTER TABLE "Workspace"
      ADD CONSTRAINT "Workspace_connection_type_check"
      CHECK ("connection_type" IN ('meta_cloud', 'evolution_qr'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Workspace_qr_status_check'
  ) THEN
    ALTER TABLE "Workspace"
      ADD CONSTRAINT "Workspace_qr_status_check"
      CHECK ("qr_status" IN ('disconnected', 'connecting', 'connected', 'banned_risk'));
  END IF;
END $$;
