CREATE TABLE "device_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"token" text NOT NULL,
	"platform" varchar(20) DEFAULT 'ANDROID' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "device_tokens_user_id_device_id_unique" UNIQUE("user_id","device_id")
);
--> statement-breakpoint
CREATE TABLE "technician_locations" (
	"technician_id" uuid PRIMARY KEY NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy_m" double precision,
	"active_ticket_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "technician_locations_lat_range" CHECK ("technician_locations"."lat" >= -90 AND "technician_locations"."lat" <= 90),
	CONSTRAINT "technician_locations_lng_range" CHECK ("technician_locations"."lng" >= -180 AND "technician_locations"."lng" <= 180),
	CONSTRAINT "technician_locations_accuracy_non_negative" CHECK ("technician_locations"."accuracy_m" IS NULL OR "technician_locations"."accuracy_m" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ticket_routes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"technician_id" uuid NOT NULL,
	"ticket_id" uuid,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_routes_lat_range" CHECK ("ticket_routes"."lat" >= -90 AND "ticket_routes"."lat" <= 90),
	CONSTRAINT "ticket_routes_lng_range" CHECK ("ticket_routes"."lng" >= -180 AND "ticket_routes"."lng" <= 180)
);
--> statement-breakpoint
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technician_locations" ADD CONSTRAINT "technician_locations_technician_id_users_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technician_locations" ADD CONSTRAINT "technician_locations_active_ticket_id_tickets_id_fk" FOREIGN KEY ("active_ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_routes" ADD CONSTRAINT "ticket_routes_technician_id_users_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_routes" ADD CONSTRAINT "ticket_routes_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_device_tokens_token" ON "device_tokens" USING btree ("token");--> statement-breakpoint
CREATE INDEX "idx_device_tokens_user_active" ON "device_tokens" USING btree ("user_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_ticket_routes_ticket_recorded_at" ON "ticket_routes" USING btree ("ticket_id","recorded_at");--> statement-breakpoint
CREATE INDEX "idx_ticket_routes_technician_recorded_at" ON "ticket_routes" USING btree ("technician_id","recorded_at");--> statement-breakpoint
CREATE INDEX "idx_ticket_routes_recorded_at" ON "ticket_routes" USING btree ("recorded_at");