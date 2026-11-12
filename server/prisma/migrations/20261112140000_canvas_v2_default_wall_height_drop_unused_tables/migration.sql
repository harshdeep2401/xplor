-- DropForeignKey
ALTER TABLE "EditorSession" DROP CONSTRAINT "EditorSession_jobId_fkey";

-- DropForeignKey
ALTER TABLE "EditorSession" DROP CONSTRAINT "EditorSession_projectId_fkey";

-- DropForeignKey
ALTER TABLE "EditorSession" DROP CONSTRAINT "EditorSession_userId_fkey";

-- DropForeignKey
ALTER TABLE "UserAsset" DROP CONSTRAINT "UserAsset_assetId_fkey";

-- DropForeignKey
ALTER TABLE "UserAsset" DROP CONSTRAINT "UserAsset_userId_fkey";

-- AlterTable
ALTER TABLE "Project" ALTER COLUMN "canvas" SET DEFAULT '{"version": "canvas-v2", "scale": {"pixelsPerMetre": 40}, "wallHeight": 2.7, "walls": []}',
ALTER COLUMN "defaultWallHeightM" SET DEFAULT 2.7;

-- DropTable
DROP TABLE "EditorSession";

-- DropTable
DROP TABLE "UserAsset";

