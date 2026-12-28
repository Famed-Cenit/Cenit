CREATE TABLE "cenit"."access_domains" (
	"domain" text PRIMARY KEY NOT NULL,
	"allowed" boolean DEFAULT true NOT NULL,
	"auto_create" boolean DEFAULT false NOT NULL,
	CONSTRAINT "access_domain_name" CHECK ("cenit"."access_domains"."domain" IN ('alumnos.ucn.cl','ucn.cl','ce.ucn.cl')),
	CONSTRAINT "access_domain_auto_create" CHECK (NOT "cenit"."access_domains"."auto_create" OR "cenit"."access_domains"."domain" = 'alumnos.ucn.cl')
);
--> statement-breakpoint
CREATE TABLE "cenit"."access_emails" (
	"email" text PRIMARY KEY NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_email" CHECK (length("cenit"."access_emails"."email") BETWEEN 3 AND 254 AND "cenit"."access_emails"."email" = lower(btrim("cenit"."access_emails"."email")) AND "cenit"."access_emails"."email" ~ '^[^[:space:]@*]+@[^[:space:]@*]+\.[^[:space:]@*]+$')
);
--> statement-breakpoint
ALTER TABLE "cenit"."access_emails" ADD CONSTRAINT "access_emails_created_by_accounts_id_fk" FOREIGN KEY ("created_by") REFERENCES "cenit"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Conserva la política vigente: los tres dominios permitidos y ninguna cuenta creada automáticamente.
INSERT INTO "cenit"."access_domains" ("domain") VALUES ('alumnos.ucn.cl'), ('ucn.cl'), ('ce.ucn.cl');