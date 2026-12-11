/*
  Warnings:

  - A unique constraint covering the columns `[org_id,name]` on the table `departments` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[org_id,title]` on the table `positions` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "departments_name_key";

-- DropIndex
DROP INDEX "positions_title_key";

-- CreateIndex
CREATE UNIQUE INDEX "departments_org_id_name_key" ON "departments"("org_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "positions_org_id_title_key" ON "positions"("org_id", "title");
