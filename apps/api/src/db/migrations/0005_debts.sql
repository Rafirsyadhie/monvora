CREATE TABLE "app"."debt_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"currency" char(3) NOT NULL,
	"transfer_transaction_id" uuid NOT NULL,
	"interest_transaction_id" uuid,
	"fee_transaction_id" uuid,
	"paid_on" date NOT NULL,
	"total" numeric(19, 4) NOT NULL,
	"interest" numeric(19, 4) DEFAULT '0' NOT NULL,
	"fees" numeric(19, 4) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debt_payments_transfer_key" UNIQUE("transfer_transaction_id"),
	CONSTRAINT "debt_payments_total_positive" CHECK ("app"."debt_payments"."total" > 0),
	CONSTRAINT "debt_payments_split" CHECK ("app"."debt_payments"."interest" >= 0 and "app"."debt_payments"."fees" >= 0 and "app"."debt_payments"."interest" + "app"."debt_payments"."fees" <= "app"."debt_payments"."total")
);
--> statement-breakpoint
ALTER TABLE "app"."debt_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."debt_terms" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"account_kind" "app"."account_kind" NOT NULL,
	"lender" text,
	"interest_rate" numeric(7, 4),
	"minimum_payment" numeric(19, 4),
	"due_day" smallint,
	"original_amount" numeric(19, 4),
	"start_date" date,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debt_terms_liability_kind" CHECK ("app"."debt_terms"."account_kind" in ('credit_card', 'paylater', 'loan', 'other_liability')),
	CONSTRAINT "debt_terms_rate_range" CHECK ("app"."debt_terms"."interest_rate" is null or ("app"."debt_terms"."interest_rate" >= 0 and "app"."debt_terms"."interest_rate" < 1000)),
	CONSTRAINT "debt_terms_minimum_positive" CHECK ("app"."debt_terms"."minimum_payment" is null or "app"."debt_terms"."minimum_payment" > 0),
	CONSTRAINT "debt_terms_due_day" CHECK ("app"."debt_terms"."due_day" is null or "app"."debt_terms"."due_day" between 1 and 31),
	CONSTRAINT "debt_terms_original_positive" CHECK ("app"."debt_terms"."original_amount" is null or "app"."debt_terms"."original_amount" > 0),
	CONSTRAINT "debt_terms_lender_length" CHECK ("app"."debt_terms"."lender" is null or char_length("app"."debt_terms"."lender") <= 80),
	CONSTRAINT "debt_terms_notes_length" CHECK ("app"."debt_terms"."notes" is null or char_length("app"."debt_terms"."notes") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "app"."debt_terms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- The unique key must exist before the foreign key from debt_terms uses it.
ALTER TABLE "app"."financial_accounts" ADD CONSTRAINT "financial_accounts_id_user_kind_key" UNIQUE("id","user_id","kind");--> statement-breakpoint
ALTER TABLE "app"."debt_payments" ADD CONSTRAINT "debt_payments_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."debt_payments" ADD CONSTRAINT "debt_payments_transfer_transaction_id_transactions_id_fk" FOREIGN KEY ("transfer_transaction_id") REFERENCES "app"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."debt_payments" ADD CONSTRAINT "debt_payments_interest_transaction_id_transactions_id_fk" FOREIGN KEY ("interest_transaction_id") REFERENCES "app"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."debt_payments" ADD CONSTRAINT "debt_payments_fee_transaction_id_transactions_id_fk" FOREIGN KEY ("fee_transaction_id") REFERENCES "app"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."debt_payments" ADD CONSTRAINT "debt_payments_account_fk" FOREIGN KEY ("account_id","user_id","currency") REFERENCES "app"."financial_accounts"("id","user_id","currency") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."debt_terms" ADD CONSTRAINT "debt_terms_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."debt_terms" ADD CONSTRAINT "debt_terms_account_fk" FOREIGN KEY ("account_id","user_id","account_kind") REFERENCES "app"."financial_accounts"("id","user_id","kind") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "debt_payments_account_idx" ON "app"."debt_payments" USING btree ("account_id","paid_on");--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."debt_payments" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."debt_payments"."user_id" = (select auth.uid())) WITH CHECK ("app"."debt_payments"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."debt_terms" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."debt_terms"."user_id" = (select auth.uid())) WITH CHECK ("app"."debt_terms"."user_id" = (select auth.uid()));--> statement-breakpoint
-- 0001's default privileges already cover new tables; granted explicitly as well.
GRANT SELECT, INSERT, UPDATE, DELETE ON "app"."debt_terms", "app"."debt_payments" TO "authenticated";
