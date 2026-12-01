-- New permission: staff (incl. instructors, for their own batches) can create student portal logins and set passwords.
INSERT INTO "permissions" ("key", "group", "label")
VALUES ('students.logins', 'Students', 'Create student portal logins & set passwords')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("organisationId", "roleId", "permissionKey")
SELECT r."organisationId", r."id", 'students.logins'
FROM "roles" r
WHERE r."isSystem" AND r."key" IN ('ORG_ADMIN', 'MANAGER', 'INSTRUCTOR', 'RECEPTIONIST')
ON CONFLICT DO NOTHING;
