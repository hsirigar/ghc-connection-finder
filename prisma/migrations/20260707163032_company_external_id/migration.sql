-- AlterTable
ALTER TABLE "Company" ADD COLUMN     "external_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Company_external_id_key" ON "Company"("external_id");

