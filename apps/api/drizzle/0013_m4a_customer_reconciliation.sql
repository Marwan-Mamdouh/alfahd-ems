ALTER TABLE "customers" ADD COLUMN "national_id" varchar(30);--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "subscription_plan" varchar(100);--> statement-breakpoint
ALTER TABLE "ip_addresses" ADD CONSTRAINT "ip_addresses_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "router_assignments" ADD CONSTRAINT "router_assignments_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "idx_customers_national_id_unique" ON "customers" USING btree ("national_id") WHERE "customers"."national_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_active_requires_gps" CHECK ("customers"."status" != 'ACTIVE' OR ("customers"."gps_lat" IS NOT NULL AND "customers"."gps_lng" IS NOT NULL));