CREATE TABLE "cenit"."deleted_purchase_operations" (
	"operation_hash" text PRIMARY KEY NOT NULL,
	CONSTRAINT "deleted_purchase_operation_hash" CHECK ("cenit"."deleted_purchase_operations"."operation_hash" ~ '^[0-9a-f]{64}$')
);
