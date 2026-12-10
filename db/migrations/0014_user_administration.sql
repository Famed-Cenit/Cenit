ALTER TABLE "cenit"."accounts" DROP CONSTRAINT "account_role";--> statement-breakpoint
ALTER TABLE "cenit"."accounts" ALTER COLUMN "password_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cenit"."accounts" ADD COLUMN "google_access_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "cenit"."accounts" ADD COLUMN "user_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "cenit"."accounts" ADD CONSTRAINT "account_user_version" CHECK ("cenit"."accounts"."user_version" > 0);--> statement-breakpoint
ALTER TABLE "cenit"."accounts" ADD CONSTRAINT "account_role" CHECK ("cenit"."accounts"."role" IN ('docente','estudiante','administrativo','administrador'));