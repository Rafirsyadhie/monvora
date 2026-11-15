CREATE SCHEMA "app";
--> statement-breakpoint
CREATE TYPE "app"."account_kind" AS ENUM('cash', 'bank', 'savings', 'e_wallet', 'investment', 'credit_card', 'paylater', 'loan', 'other_asset', 'other_liability');--> statement-breakpoint
CREATE TYPE "app"."category_kind" AS ENUM('income', 'expense');--> statement-breakpoint
CREATE TYPE "app"."fx_source" AS ENUM('identity', 'ecb', 'manual');--> statement-breakpoint
CREATE TYPE "app"."theme_preference" AS ENUM('system', 'light', 'dark');--> statement-breakpoint
CREATE TYPE "app"."transaction_type" AS ENUM('income', 'expense', 'transfer');--> statement-breakpoint
CREATE TABLE "app"."user_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"theme" "app"."theme_preference" DEFAULT 'system' NOT NULL,
	"budget_alert_threshold" smallint DEFAULT 80 NOT NULL,
	"financial_goals" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_alert_threshold_range" CHECK ("app"."user_preferences"."budget_alert_threshold" between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "app"."user_preferences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."user_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"base_currency" char(3) DEFAULT 'IDR' NOT NULL,
	"number_locale" text DEFAULT 'en-ID' NOT NULL,
	"timezone" text DEFAULT 'Asia/Jakarta' NOT NULL,
	"week_starts_on" smallint DEFAULT 1 NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"onboarding_completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_display_name_length" CHECK (char_length("app"."user_profiles"."display_name") between 1 and 80),
	CONSTRAINT "user_profiles_week_starts_on_range" CHECK ("app"."user_profiles"."week_starts_on" between 0 and 6),
	CONSTRAINT "user_profiles_base_currency_format" CHECK ("app"."user_profiles"."base_currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "app"."user_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."financial_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "app"."account_kind" NOT NULL,
	"currency" char(3) NOT NULL,
	"opening_balance" numeric(19, 4) DEFAULT '0' NOT NULL,
	"opening_date" date DEFAULT current_date NOT NULL,
	"institution" text,
	"color" text,
	"include_in_net_worth" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "financial_accounts_id_user_currency_key" UNIQUE("id","user_id","currency"),
	CONSTRAINT "financial_accounts_name_length" CHECK (char_length("app"."financial_accounts"."name") between 1 and 60),
	CONSTRAINT "financial_accounts_institution_length" CHECK ("app"."financial_accounts"."institution" is null or char_length("app"."financial_accounts"."institution") <= 80),
	CONSTRAINT "financial_accounts_currency_format" CHECK ("app"."financial_accounts"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "app"."financial_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."transaction_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "app"."category_kind" NOT NULL,
	"name" text NOT NULL,
	"parent_id" uuid,
	"system_key" text,
	"color" text,
	"icon" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transaction_categories_id_user_kind_key" UNIQUE("id","user_id","kind"),
	CONSTRAINT "transaction_categories_name_length" CHECK (char_length("app"."transaction_categories"."name") between 1 and 40),
	CONSTRAINT "transaction_categories_not_own_parent" CHECK ("app"."transaction_categories"."parent_id" is distinct from "app"."transaction_categories"."id")
);
--> statement-breakpoint
ALTER TABLE "app"."transaction_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "app"."transaction_type" NOT NULL,
	"account_id" uuid NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"currency" char(3) NOT NULL,
	"category_id" uuid,
	"category_kind" "app"."category_kind" GENERATED ALWAYS AS (case "type" when 'income' then 'income'::app.category_kind when 'expense' then 'expense'::app.category_kind end) STORED,
	"counter_account_id" uuid,
	"counter_amount" numeric(19, 4),
	"counter_currency" char(3),
	"occurred_on" date NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"notes" text,
	"base_currency" char(3) NOT NULL,
	"base_amount" numeric(19, 4),
	"fx_rate" numeric(20, 10),
	"fx_source" "app"."fx_source",
	"fx_rate_date" date,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_amount_positive" CHECK ("app"."transactions"."amount" > 0),
	CONSTRAINT "transactions_shape" CHECK ((
        "app"."transactions"."type" = 'transfer'
        and "app"."transactions"."counter_account_id" is not null
        and "app"."transactions"."counter_amount" is not null and "app"."transactions"."counter_amount" > 0
        and "app"."transactions"."counter_currency" is not null
        and "app"."transactions"."counter_account_id" <> "app"."transactions"."account_id"
        and "app"."transactions"."category_id" is null
      ) or (
        "app"."transactions"."type" in ('income', 'expense')
        and "app"."transactions"."counter_account_id" is null
        and "app"."transactions"."counter_amount" is null
        and "app"."transactions"."counter_currency" is null
        and "app"."transactions"."category_id" is not null
      )),
	CONSTRAINT "transactions_fx_complete" CHECK (("app"."transactions"."base_amount" is null) = ("app"."transactions"."fx_rate" is null)
        and ("app"."transactions"."fx_rate" is null) = ("app"."transactions"."fx_source" is null)
        and ("app"."transactions"."fx_source" is null) = ("app"."transactions"."fx_rate_date" is null)),
	CONSTRAINT "transactions_fx_rate_positive" CHECK ("app"."transactions"."fx_rate" is null or "app"."transactions"."fx_rate" > 0),
	CONSTRAINT "transactions_fx_identity" CHECK ("app"."transactions"."fx_source" is distinct from 'identity'
        or ("app"."transactions"."fx_rate" = 1 and "app"."transactions"."base_amount" = "app"."transactions"."amount" and "app"."transactions"."currency" = "app"."transactions"."base_currency")),
	CONSTRAINT "transactions_currency_format" CHECK ("app"."transactions"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "transactions_base_currency_format" CHECK ("app"."transactions"."base_currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "transactions_description_length" CHECK (char_length("app"."transactions"."description") <= 140),
	CONSTRAINT "transactions_notes_length" CHECK ("app"."transactions"."notes" is null or char_length("app"."transactions"."notes") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "app"."transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."exchange_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"base_currency" char(3) NOT NULL,
	"quote_currency" char(3) NOT NULL,
	"rate" numeric(20, 10) NOT NULL,
	"rate_date" date NOT NULL,
	"source" "app"."fx_source" NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exchange_rates_rate_positive" CHECK ("app"."exchange_rates"."rate" > 0),
	CONSTRAINT "exchange_rates_distinct_pair" CHECK ("app"."exchange_rates"."base_currency" <> "app"."exchange_rates"."quote_currency"),
	CONSTRAINT "exchange_rates_no_identity" CHECK ("app"."exchange_rates"."source" <> 'identity'),
	CONSTRAINT "exchange_rates_manual_owned" CHECK (("app"."exchange_rates"."source" = 'manual') = ("app"."exchange_rates"."user_id" is not null)),
	CONSTRAINT "exchange_rates_base_format" CHECK ("app"."exchange_rates"."base_currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "exchange_rates_quote_format" CHECK ("app"."exchange_rates"."quote_currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "app"."exchange_rates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."user_preferences" ADD CONSTRAINT "user_preferences_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."user_profiles" ADD CONSTRAINT "user_profiles_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."financial_accounts" ADD CONSTRAINT "financial_accounts_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."transaction_categories" ADD CONSTRAINT "transaction_categories_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."transaction_categories" ADD CONSTRAINT "transaction_categories_parent_fk" FOREIGN KEY ("parent_id","user_id","kind") REFERENCES "app"."transaction_categories"("id","user_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."transactions" ADD CONSTRAINT "transactions_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."transactions" ADD CONSTRAINT "transactions_account_fk" FOREIGN KEY ("account_id","user_id","currency") REFERENCES "app"."financial_accounts"("id","user_id","currency") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."transactions" ADD CONSTRAINT "transactions_counter_account_fk" FOREIGN KEY ("counter_account_id","user_id","counter_currency") REFERENCES "app"."financial_accounts"("id","user_id","currency") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."transactions" ADD CONSTRAINT "transactions_category_fk" FOREIGN KEY ("category_id","user_id","category_kind") REFERENCES "app"."transaction_categories"("id","user_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."exchange_rates" ADD CONSTRAINT "exchange_rates_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "financial_accounts_user_idx" ON "app"."financial_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "financial_accounts_user_active_name_key" ON "app"."financial_accounts" USING btree ("user_id",lower("name")) WHERE "app"."financial_accounts"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "transaction_categories_user_idx" ON "app"."transaction_categories" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_categories_user_active_name_key" ON "app"."transaction_categories" USING btree ("user_id","kind",coalesce("parent_id", '00000000-0000-0000-0000-000000000000'::uuid),lower("name")) WHERE "app"."transaction_categories"."archived_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_categories_user_system_key" ON "app"."transaction_categories" USING btree ("user_id","system_key") WHERE "app"."transaction_categories"."system_key" is not null;--> statement-breakpoint
CREATE INDEX "transactions_user_date_idx" ON "app"."transactions" USING btree ("user_id","occurred_on" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "transactions_account_date_idx" ON "app"."transactions" USING btree ("account_id","occurred_on");--> statement-breakpoint
CREATE INDEX "transactions_counter_account_date_idx" ON "app"."transactions" USING btree ("counter_account_id","occurred_on") WHERE "app"."transactions"."counter_account_id" is not null;--> statement-breakpoint
CREATE INDEX "transactions_category_date_idx" ON "app"."transactions" USING btree ("category_id","occurred_on") WHERE "app"."transactions"."category_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "exchange_rates_unique_key" ON "app"."exchange_rates" USING btree ("source","base_currency","quote_currency","rate_date",coalesce("user_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE INDEX "exchange_rates_lookup_idx" ON "app"."exchange_rates" USING btree ("base_currency","quote_currency","rate_date" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."user_preferences" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."user_preferences"."user_id" = (select auth.uid())) WITH CHECK ("app"."user_preferences"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."user_profiles" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."user_profiles"."id" = (select auth.uid())) WITH CHECK ("app"."user_profiles"."id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."financial_accounts" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."financial_accounts"."user_id" = (select auth.uid())) WITH CHECK ("app"."financial_accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."transaction_categories" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."transaction_categories"."user_id" = (select auth.uid())) WITH CHECK ("app"."transaction_categories"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."transactions" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."transactions"."user_id" = (select auth.uid())) WITH CHECK ("app"."transactions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "read_reference_and_own" ON "app"."exchange_rates" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("app"."exchange_rates"."user_id" is null or "app"."exchange_rates"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "insert_own_manual" ON "app"."exchange_rates" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ("app"."exchange_rates"."user_id" = (select auth.uid()) and "app"."exchange_rates"."source" = 'manual');--> statement-breakpoint
CREATE POLICY "update_own_manual" ON "app"."exchange_rates" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("app"."exchange_rates"."user_id" = (select auth.uid())) WITH CHECK ("app"."exchange_rates"."user_id" = (select auth.uid()) and "app"."exchange_rates"."source" = 'manual');--> statement-breakpoint
CREATE POLICY "delete_own_manual" ON "app"."exchange_rates" AS PERMISSIVE FOR DELETE TO "authenticated" USING ("app"."exchange_rates"."user_id" = (select auth.uid()));