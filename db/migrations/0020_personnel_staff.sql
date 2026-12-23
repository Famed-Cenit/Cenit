CREATE TABLE "cenit"."personnel_staff" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"rut" text,
	"commission" jsonb,
	"search_text" text GENERATED ALWAYS AS (cenit.normalize_purchase_search(name || ' ' || unit || ' ' || coalesce(commission->>'position', '') || ' ' || coalesce(translate(rut, '.-', ''), ''))) STORED
);
