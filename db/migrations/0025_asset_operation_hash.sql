ALTER TABLE "cenit"."asset_deliveries" ADD COLUMN "operation_hash" text;--> statement-breakpoint
ALTER TABLE "cenit"."asset_loans" ADD COLUMN "operation_hash" text;--> statement-breakpoint
ALTER TABLE "cenit"."assets" ADD COLUMN "operation_hash" text;