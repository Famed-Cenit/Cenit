ALTER TABLE "cenit"."assets" ADD COLUMN "unit_value" numeric(12, 0);--> statement-breakpoint
ALTER TABLE "cenit"."assets" ADD COLUMN "uf_value" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "cenit"."assets" ADD COLUMN "uf_date" date;--> statement-breakpoint
ALTER TABLE "cenit"."assets" ADD CONSTRAINT "asset_unit_value" CHECK ("cenit"."assets"."unit_value" IS NULL OR "cenit"."assets"."unit_value" > 0);--> statement-breakpoint
ALTER TABLE "cenit"."assets" ADD CONSTRAINT "asset_uf" CHECK (("cenit"."assets"."uf_value" IS NULL AND "cenit"."assets"."uf_date" IS NULL) OR ("cenit"."assets"."unit_value" IS NOT NULL AND "cenit"."assets"."uf_value" > 0 AND "cenit"."assets"."uf_date" IS NOT NULL));