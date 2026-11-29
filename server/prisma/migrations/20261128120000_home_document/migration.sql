-- F9: one home-v1 document per project (docs/plans/f9-home-document-design.md).
-- Additive only: canvas, scale/height columns and the Scene table stay as they are.

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "document" JSONB,
ADD COLUMN     "documentVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastView" TEXT NOT NULL DEFAULT '2d';

-- A project that was taken to 3D (a 3D project, or one with a saved scene) opens in 3D.
UPDATE "Project" SET "lastView" = '3d'
WHERE "type" = '3d' OR EXISTS (SELECT 1 FROM "Scene" s WHERE s."projectId" = "Project"."id");
