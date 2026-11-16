CREATE TYPE "app"."occurrence_status" AS ENUM('posted', 'pending', 'skipped', 'failed');--> statement-breakpoint
CREATE TYPE "app"."recurrence_frequency" AS ENUM('daily', 'weekly', 'monthly', 'yearly');--> statement-breakpoint
CREATE TYPE "app"."recurring_status" AS ENUM('active', 'paused', 'ended');--> statement-breakpoint
CREATE TABLE "app"."recurring_occurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"occurrence_date" date NOT NULL,
	"status" "app"."occurrence_status" NOT NULL,
	"transaction_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "recurring_occurrences_rule_date_key" UNIQUE("rule_id","occurrence_date"),
	CONSTRAINT "recurring_occurrences_reason_length" CHECK ("app"."recurring_occurrences"."reason" is null or char_length("app"."recurring_occurrences"."reason") <= 300)
);
--> statement-breakpoint
ALTER TABLE "app"."recurring_occurrences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."recurring_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "app"."transaction_type" NOT NULL,
	"account_id" uuid NOT NULL,
	"currency" char(3) NOT NULL,
	"category_id" uuid,
	"category_kind" "app"."category_kind" GENERATED ALWAYS AS (case "type" when 'income' then 'income'::app.category_kind when 'expense' then 'expense'::app.category_kind end) STORED,
	"counter_account_id" uuid,
	"counter_currency" char(3),
	"counter_amount" numeric(19, 4),
	"amount" numeric(19, 4) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"notes" text,
	"frequency" "app"."recurrence_frequency" NOT NULL,
	"interval" smallint DEFAULT 1 NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"confirm_first" boolean DEFAULT false NOT NULL,
	"status" "app"."recurring_status" DEFAULT 'active' NOT NULL,
	"next_date" date,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_rules_id_user_key" UNIQUE("id","user_id"),
	CONSTRAINT "recurring_rules_amount_positive" CHECK ("app"."recurring_rules"."amount" > 0),
	CONSTRAINT "recurring_rules_counter_amount_positive" CHECK ("app"."recurring_rules"."counter_amount" is null or "app"."recurring_rules"."counter_amount" > 0),
	CONSTRAINT "recurring_rules_shape" CHECK ((
        "app"."recurring_rules"."type" = 'transfer'
        and "app"."recurring_rules"."counter_account_id" is not null
        and "app"."recurring_rules"."counter_currency" is not null
        and "app"."recurring_rules"."counter_account_id" <> "app"."recurring_rules"."account_id"
        and "app"."recurring_rules"."category_id" is null
      ) or (
        "app"."recurring_rules"."type" in ('income', 'expense')
        and "app"."recurring_rules"."counter_account_id" is null
        and "app"."recurring_rules"."counter_currency" is null
        and "app"."recurring_rules"."counter_amount" is null
        and "app"."recurring_rules"."category_id" is not null
      )),
	CONSTRAINT "recurring_rules_interval_range" CHECK ("app"."recurring_rules"."interval" between 1 and 99),
	CONSTRAINT "recurring_rules_end_after_start" CHECK ("app"."recurring_rules"."end_date" is null or "app"."recurring_rules"."end_date" >= "app"."recurring_rules"."start_date"),
	CONSTRAINT "recurring_rules_description_length" CHECK (char_length("app"."recurring_rules"."description") <= 140),
	CONSTRAINT "recurring_rules_notes_length" CHECK ("app"."recurring_rules"."notes" is null or char_length("app"."recurring_rules"."notes") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "app"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."recurring_occurrences" ADD CONSTRAINT "recurring_occurrences_rule_fk" FOREIGN KEY ("rule_id","user_id") REFERENCES "app"."recurring_rules"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_account_fk" FOREIGN KEY ("account_id","user_id","currency") REFERENCES "app"."financial_accounts"("id","user_id","currency") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_counter_account_fk" FOREIGN KEY ("counter_account_id","user_id","counter_currency") REFERENCES "app"."financial_accounts"("id","user_id","currency") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."recurring_rules" ADD CONSTRAINT "recurring_rules_category_fk" FOREIGN KEY ("category_id","user_id","category_kind") REFERENCES "app"."transaction_categories"("id","user_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurring_occurrences_user_status_idx" ON "app"."recurring_occurrences" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "recurring_occurrences_transaction_idx" ON "app"."recurring_occurrences" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "recurring_rules_user_idx" ON "app"."recurring_rules" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "recurring_rules_due_idx" ON "app"."recurring_rules" USING btree ("status","next_date");--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."recurring_occurrences" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."recurring_occurrences"."user_id" = (select auth.uid())) WITH CHECK ("app"."recurring_occurrences"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."recurring_rules" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."recurring_rules"."user_id" = (select auth.uid())) WITH CHECK ("app"."recurring_rules"."user_id" = (select auth.uid()));--> statement-breakpoint
-- 0001's default privileges already cover new tables; granted explicitly as well.
GRANT SELECT, INSERT, UPDATE, DELETE ON "app"."recurring_rules", "app"."recurring_occurrences" TO "authenticated";
