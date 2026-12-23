CREATE TABLE "cenit"."academic_import_batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_hash" text NOT NULL,
	"payload_hash" text NOT NULL,
	"source_catalog" text NOT NULL,
	"source_career" text NOT NULL,
	"student_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "academic_import_batches_source_hash_unique" UNIQUE("source_hash"),
	CONSTRAINT "academic_import_hash" CHECK ("cenit"."academic_import_batches"."source_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "academic_import_payload_hash" CHECK ("cenit"."academic_import_batches"."payload_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "academic_import_catalog" CHECK ("cenit"."academic_import_batches"."source_catalog" ~ '^[0-9]{6}$'),
	CONSTRAINT "academic_import_count" CHECK ("cenit"."academic_import_batches"."student_count" > 0)
);
--> statement-breakpoint
CREATE TABLE "cenit"."academic_import_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"batch_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"source_id" text NOT NULL,
	"source_course" text NOT NULL,
	"period" text NOT NULL,
	"source_status" text NOT NULL,
	"grade" numeric,
	"excluded" boolean NOT NULL,
	"disposition" text NOT NULL,
	CONSTRAINT "academic_import_record_source" UNIQUE("batch_id","source_id"),
	CONSTRAINT "academic_import_disposition" CHECK ("cenit"."academic_import_records"."disposition" IN ('included','excluded','unmapped','conflict','duplicate')),
	CONSTRAINT "academic_import_period" CHECK ("cenit"."academic_import_records"."period" ~ '^[0-9]{6}$')
);
--> statement-breakpoint
CREATE TABLE "cenit"."academic_import_students" (
	"student_id" uuid PRIMARY KEY NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	CONSTRAINT "academic_import_students_enrollment_id_unique" UNIQUE("enrollment_id")
);
--> statement-breakpoint
ALTER TABLE "cenit"."academic_import_records" ADD CONSTRAINT "academic_import_records_batch_id_academic_import_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "cenit"."academic_import_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cenit"."academic_import_records" ADD CONSTRAINT "academic_import_records_student_id_academic_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "cenit"."academic_students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cenit"."academic_import_students" ADD CONSTRAINT "academic_import_students_student_id_academic_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "cenit"."academic_students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cenit"."academic_import_students" ADD CONSTRAINT "academic_import_students_enrollment_id_academic_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "cenit"."academic_enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cenit"."academic_import_students" ADD CONSTRAINT "academic_import_students_batch_id_academic_import_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "cenit"."academic_import_batches"("id") ON DELETE no action ON UPDATE no action;