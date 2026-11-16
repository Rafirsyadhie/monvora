CREATE TYPE "app"."asset_category" AS ENUM('real_estate', 'vehicle', 'valuables', 'other');--> statement-breakpoint
CREATE TABLE "app"."asset_valuations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"value" numeric(19, 4) NOT NULL,
	"valued_on" date NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asset_valuations_asset_date_key" UNIQUE("asset_id","valued_on"),
	CONSTRAINT "asset_valuations_value_not_negative" CHECK ("app"."asset_valuations"."value" >= 0),
	CONSTRAINT "asset_valuations_note_length" CHECK ("app"."asset_valuations"."note" is null or char_length("app"."asset_valuations"."note") <= 140)
);
--> statement-breakpoint
ALTER TABLE "app"."asset_valuations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."manual_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" "app"."asset_category" NOT NULL,
	"currency" char(3) NOT NULL,
	"include_in_net_worth" boolean DEFAULT true NOT NULL,
	"notes" text,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manual_assets_id_user_key" UNIQUE("id","user_id"),
	CONSTRAINT "manual_assets_name_length" CHECK (char_length("app"."manual_assets"."name") between 1 and 60),
	CONSTRAINT "manual_assets_notes_length" CHECK ("app"."manual_assets"."notes" is null or char_length("app"."manual_assets"."notes") <= 1000),
	CONSTRAINT "manual_assets_currency_format" CHECK ("app"."manual_assets"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "app"."manual_assets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."asset_valuations" ADD CONSTRAINT "asset_valuations_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."asset_valuations" ADD CONSTRAINT "asset_valuations_asset_fk" FOREIGN KEY ("asset_id","user_id") REFERENCES "app"."manual_assets"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."manual_assets" ADD CONSTRAINT "manual_assets_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "manual_assets_user_idx" ON "app"."manual_assets" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "manual_assets_user_active_name_key" ON "app"."manual_assets" USING btree ("user_id",lower("name")) WHERE "app"."manual_assets"."archived_at" is null;--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."asset_valuations" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."asset_valuations"."user_id" = (select auth.uid())) WITH CHECK ("app"."asset_valuations"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."manual_assets" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."manual_assets"."user_id" = (select auth.uid())) WITH CHECK ("app"."manual_assets"."user_id" = (select auth.uid()));--> statement-breakpoint
-- 0001's default privileges already cover new tables; granted explicitly as well.
GRANT SELECT, INSERT, UPDATE, DELETE ON "app"."manual_assets", "app"."asset_valuations" TO "authenticated";
