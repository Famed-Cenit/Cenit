CREATE TABLE "cenit"."personnel_funding_codes" (
	"institution" text NOT NULL,
	"organization" text NOT NULL,
	"unit" text NOT NULL,
	"project" text NOT NULL,
	CONSTRAINT "personnel_funding_codes_institution_organization_unit_project_pk" PRIMARY KEY("institution","organization","unit","project")
);
