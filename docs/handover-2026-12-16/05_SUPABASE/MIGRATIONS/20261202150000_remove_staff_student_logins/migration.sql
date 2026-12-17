-- Staff no longer create or view student portal passwords; students sign up themselves.
DELETE FROM "role_permissions" WHERE "permissionKey" = 'students.logins';
DELETE FROM "permissions" WHERE "key" = 'students.logins';
ALTER TABLE "students" DROP COLUMN IF EXISTS "portalPasswordEnc";
