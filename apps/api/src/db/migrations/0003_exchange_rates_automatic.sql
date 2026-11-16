-- Exchange rates become automatic only (ECB via Frankfurter): manual rates and
-- their per-user column and policies are removed. Rates are reference data
-- that users can read and only the server writes.
CREATE TABLE "app"."exchange_rate_days" (
	"day" date NOT NULL,
	"effective_date" date NOT NULL,
	"final" boolean NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exchange_rate_days_day_pk" PRIMARY KEY("day"),
	CONSTRAINT "exchange_rate_days_not_after_day" CHECK ("app"."exchange_rate_days"."effective_date" <= "app"."exchange_rate_days"."day")
);
--> statement-breakpoint
ALTER TABLE "app"."exchange_rate_days" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY "read_reference_and_own" ON "app"."exchange_rates" CASCADE;--> statement-breakpoint
DROP POLICY "insert_own_manual" ON "app"."exchange_rates" CASCADE;--> statement-breakpoint
DROP POLICY "update_own_manual" ON "app"."exchange_rates" CASCADE;--> statement-breakpoint
DROP POLICY "delete_own_manual" ON "app"."exchange_rates" CASCADE;--> statement-breakpoint
ALTER TABLE "app"."exchange_rates" DROP CONSTRAINT "exchange_rates_no_identity";--> statement-breakpoint
ALTER TABLE "app"."exchange_rates" DROP CONSTRAINT "exchange_rates_manual_owned";--> statement-breakpoint
ALTER TABLE "app"."exchange_rates" DROP CONSTRAINT "exchange_rates_user_id_user_profiles_id_fk";
--> statement-breakpoint
DROP INDEX "app"."exchange_rates_unique_key";--> statement-breakpoint
CREATE UNIQUE INDEX "exchange_rates_unique_key" ON "app"."exchange_rates" USING btree ("source","base_currency","quote_currency","rate_date");--> statement-breakpoint
ALTER TABLE "app"."exchange_rates" DROP COLUMN "user_id";--> statement-breakpoint
ALTER TABLE "app"."exchange_rates" ADD CONSTRAINT "exchange_rates_ecb_only" CHECK ("app"."exchange_rates"."source" = 'ecb' and "app"."exchange_rates"."base_currency" = 'EUR');--> statement-breakpoint
ALTER TABLE "app"."transactions" ADD CONSTRAINT "transactions_fx_automatic" CHECK ("app"."transactions"."fx_source" is distinct from 'manual');--> statement-breakpoint
CREATE POLICY "read_reference" ON "app"."exchange_rates" AS PERMISSIVE FOR SELECT TO "authenticated" USING (true);
