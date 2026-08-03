-- AlterTable
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "extra_roles" "RoleCode"[] DEFAULT ARRAY[]::"RoleCode"[];
