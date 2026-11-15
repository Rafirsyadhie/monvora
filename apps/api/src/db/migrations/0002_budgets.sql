CREATE TYPE "app"."budget_period" AS ENUM('week', 'month', 'year', 'custom');--> statement-breakpoint
CREATE TABLE "app"."budget_categories" (
	"budget_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"category_kind" "app"."category_kind" DEFAULT 'expense' NOT NULL,
	CONSTRAINT "budget_categories_budget_id_category_id_pk" PRIMARY KEY("budget_id","category_id"),
	CONSTRAINT "budget_categories_expense_only" CHECK ("app"."budget_categories"."category_kind" = 'expense')
);
--> statement-breakpoint
ALTER TABLE "app"."budget_categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."budget_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"effective_from" date NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_limits_budget_effective_key" UNIQUE("budget_id","effective_from"),
	CONSTRAINT "budget_limits_amount_positive" CHECK ("app"."budget_limits"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "app"."budget_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"period" "app"."budget_period" NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"currency" char(3) NOT NULL,
	"alert_threshold" smallint DEFAULT 80 NOT NULL,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budgets_id_user_key" UNIQUE("id","user_id"),
	CONSTRAINT "budgets_name_length" CHECK (char_length("app"."budgets"."name") between 1 and 60),
	CONSTRAINT "budgets_custom_has_end" CHECK (("app"."budgets"."period" = 'custom') = ("app"."budgets"."end_date" is not null)),
	CONSTRAINT "budgets_range_order" CHECK ("app"."budgets"."end_date" is null or "app"."budgets"."end_date" >= "app"."budgets"."start_date"),
	CONSTRAINT "budgets_alert_threshold" CHECK ("app"."budgets"."alert_threshold" between 50 and 100),
	CONSTRAINT "budgets_currency_format" CHECK ("app"."budgets"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "app"."budgets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."budget_categories" ADD CONSTRAINT "budget_categories_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."budget_categories" ADD CONSTRAINT "budget_categories_budget_fk" FOREIGN KEY ("budget_id","user_id") REFERENCES "app"."budgets"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."budget_categories" ADD CONSTRAINT "budget_categories_category_fk" FOREIGN KEY ("category_id","user_id","category_kind") REFERENCES "app"."transaction_categories"("id","user_id","kind") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."budget_limits" ADD CONSTRAINT "budget_limits_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."budget_limits" ADD CONSTRAINT "budget_limits_budget_fk" FOREIGN KEY ("budget_id","user_id") REFERENCES "app"."budgets"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."budgets" ADD CONSTRAINT "budgets_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_categories_category_idx" ON "app"."budget_categories" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "budgets_user_idx" ON "app"."budgets" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_user_name_key" ON "app"."budgets" USING btree ("user_id",lower("name"));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."budget_categories" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."budget_categories"."user_id" = (select auth.uid())) WITH CHECK ("app"."budget_categories"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."budget_limits" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."budget_limits"."user_id" = (select auth.uid())) WITH CHECK ("app"."budget_limits"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."budgets" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."budgets"."user_id" = (select auth.uid())) WITH CHECK ("app"."budgets"."user_id" = (select auth.uid()));--> statement-breakpoint
-- 0001's default privileges already cover new tables; granted explicitly as well.
GRANT SELECT, INSERT, UPDATE, DELETE ON "app"."budgets", "app"."budget_categories", "app"."budget_limits" TO "authenticated";
