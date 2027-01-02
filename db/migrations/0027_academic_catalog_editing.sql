CREATE TABLE "cenit"."academic_version_edits" (
	"version_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"account_id" uuid NOT NULL,
	"edited_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_version_edits_version_id_revision_pk" PRIMARY KEY("version_id","revision")
);
--> statement-breakpoint
ALTER TABLE "cenit"."academic_versions" ADD COLUMN "label" text;--> statement-breakpoint
ALTER TABLE "cenit"."academic_versions" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "cenit"."academic_version_edits" ADD CONSTRAINT "academic_version_edits_version_id_academic_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "cenit"."academic_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cenit"."academic_version_edits" ADD CONSTRAINT "academic_version_edits_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "cenit"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cenit"."academic_versions" ADD CONSTRAINT "version_label" CHECK ("cenit"."academic_versions"."label" IS NULL OR (length("cenit"."academic_versions"."label") BETWEEN 1 AND 80 AND "cenit"."academic_versions"."label" = btrim("cenit"."academic_versions"."label")));--> statement-breakpoint
ALTER TABLE "cenit"."academic_versions" ADD CONSTRAINT "version_revision" CHECK ("cenit"."academic_versions"."revision" > 0);--> statement-breakpoint
-- Una versión publicada sigue protegida de cambios directos. Sólo la edición de mallas de Administrar la abre, dentro de su
-- transacción, con set_config('cenit.academic_edit', 'on', true); al terminar vuelve a validarse completa.
CREATE FUNCTION cenit.academic_edit_enabled() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('cenit.academic_edit', true), '') = 'on' $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION cenit.guard_academic_child() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; state text;
BEGIN
  IF TG_OP = 'DELETE' THEN target := OLD.version_id; ELSE target := NEW.version_id; END IF;
  IF TG_OP = 'UPDATE' AND OLD.version_id <> NEW.version_id THEN
    RAISE EXCEPTION 'academic version cannot be changed' USING ERRCODE = '23514';
  END IF;
  SELECT status INTO state FROM cenit.academic_versions WHERE id=target FOR UPDATE;
  IF state = 'published' AND NOT cenit.academic_edit_enabled() THEN
    RAISE EXCEPTION 'published academic version is immutable' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION cenit.guard_academic_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status <> 'draft' THEN
    RAISE EXCEPTION 'load an academic draft before publishing' USING ERRCODE = '23514';
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.status='published' THEN
    IF TG_OP = 'DELETE' OR NOT cenit.academic_edit_enabled() OR NEW.id <> OLD.id OR NEW.plan_id <> OLD.plan_id OR NEW.version <> OLD.version THEN
      RAISE EXCEPTION 'published academic version is immutable' USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'draft' AND EXISTS (SELECT 1 FROM cenit.academic_enrollments WHERE version_id=OLD.id) THEN
      RAISE EXCEPTION 'academic version has students' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status='published' THEN
    IF NOT EXISTS (SELECT 1 FROM cenit.academic_courses WHERE version_id=NEW.id) OR
       NOT EXISTS (SELECT 1 FROM cenit.academic_sources WHERE version_id=NEW.id AND is_primary) THEN
      RAISE EXCEPTION 'academic catalog requires courses and a primary source' USING ERRCODE = '23514';
    END IF;
    -- The importer also validates JSON Schema, depth, leaves and documentary semantics.
    IF EXISTS (
      WITH RECURSIVE reach AS (
        SELECT from_code, to_code
        FROM cenit.academic_prerequisite_edges WHERE version_id=NEW.id
        UNION
        SELECT p.from_code,e.to_code
        FROM reach p JOIN cenit.academic_prerequisite_edges e ON e.from_code=p.to_code AND e.version_id=NEW.id
      ) SELECT 1 FROM reach WHERE from_code=to_code
    ) THEN RAISE EXCEPTION 'academic prerequisite cycle' USING ERRCODE = '23514'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION cenit.guard_academic_plan() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM cenit.academic_versions WHERE plan_id=OLD.id AND status='published')
    AND (TG_OP='DELETE' OR NOT cenit.academic_edit_enabled() OR NEW.id <> OLD.id) THEN
    RAISE EXCEPTION 'published plan metadata is immutable' USING ERRCODE='23514';
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
