-- Add permissions column to Employee table (was added to schema after the initial migration)
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
