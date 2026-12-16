CREATE TYPE "public"."assignment_batch_status" AS ENUM('DRAFT', 'PARTIAL', 'COMPLETED');--> statement-breakpoint
CREATE TYPE "public"."assignment_batch_type" AS ENUM('MORNING', 'INTRADAY', 'REDISTRIBUTION');--> statement-breakpoint
CREATE TYPE "public"."assignment_suggestion_status" AS ENUM('PROPOSED', 'CONFIRMED', 'REJECTED', 'SUPERSEDED');--> statement-breakpoint
CREATE TABLE "assignment_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "assignment_batch_type" NOT NULL,
	"status" "assignment_batch_status" DEFAULT 'DRAFT' NOT NULL,
	"run_date" date NOT NULL,
	"triggered_by" uuid,
	"technician_snapshots" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"unplaced_ticket_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assignment_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"suggested_technician_id" uuid NOT NULL,
	"confirmed_technician_id" uuid,
	"status" "assignment_suggestion_status" DEFAULT 'PROPOSED' NOT NULL,
	"score_details" jsonb NOT NULL,
	"override_reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_setting_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"setting_key" varchar(100) NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb NOT NULL,
	"changed_by" uuid NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(100) NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_settings_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "assignment_batches" ADD CONSTRAINT "assignment_batches_triggered_by_users_id_fk" FOREIGN KEY ("triggered_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_suggestions" ADD CONSTRAINT "assignment_suggestions_batch_id_assignment_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."assignment_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_suggestions" ADD CONSTRAINT "assignment_suggestions_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_suggestions" ADD CONSTRAINT "assignment_suggestions_suggested_technician_id_users_id_fk" FOREIGN KEY ("suggested_technician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_suggestions" ADD CONSTRAINT "assignment_suggestions_confirmed_technician_id_users_id_fk" FOREIGN KEY ("confirmed_technician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_suggestions" ADD CONSTRAINT "assignment_suggestions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_setting_history" ADD CONSTRAINT "system_setting_history_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_assignment_batches_type_run_date" ON "assignment_batches" USING btree ("type","run_date");--> statement-breakpoint
CREATE INDEX "idx_assignment_batches_status" ON "assignment_batches" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_assignment_suggestions_batch" ON "assignment_suggestions" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "idx_assignment_suggestions_ticket" ON "assignment_suggestions" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "idx_assignment_suggestions_suggested_tech" ON "assignment_suggestions" USING btree ("suggested_technician_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_assignment_suggestions_one_proposed_per_ticket" ON "assignment_suggestions" USING btree ("ticket_id") WHERE "assignment_suggestions"."status" = 'PROPOSED';--> statement-breakpoint
CREATE INDEX "idx_system_setting_history_key" ON "system_setting_history" USING btree ("setting_key","created_at");