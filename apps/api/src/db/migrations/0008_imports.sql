CREATE TABLE "app"."import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"currency" char(3) NOT NULL,
	"file_name" text DEFAULT '' NOT NULL,
	"row_count" integer NOT NULL,
	"imported_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_batches_id_user_key" UNIQUE("id","user_id"),
	CONSTRAINT "import_batches_counts" CHECK ("app"."import_batches"."imported_count" > 0 and "app"."import_batches"."imported_count" <= "app"."import_batches"."row_count"),
	CONSTRAINT "import_batches_file_name_length" CHECK (char_length("app"."import_batches"."file_name") <= 200)
);
--> statement-breakpoint
ALTER TABLE "app"."import_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."import_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"mapping" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_profiles_name_length" CHECK (char_length("app"."import_profiles"."name") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "app"."import_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."transactions" ADD COLUMN "import_batch_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."import_batches" ADD CONSTRAINT "import_batches_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."import_batches" ADD CONSTRAINT "import_batches_account_fk" FOREIGN KEY ("account_id","user_id","currency") REFERENCES "app"."financial_accounts"("id","user_id","currency") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."import_profiles" ADD CONSTRAINT "import_profiles_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_batches_user_idx" ON "app"."import_batches" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "import_profiles_user_name_key" ON "app"."import_profiles" USING btree ("user_id",lower("name"));--> statement-breakpoint
ALTER TABLE "app"."transactions" ADD CONSTRAINT "transactions_import_batch_fk" FOREIGN KEY ("import_batch_id","user_id") REFERENCES "app"."import_batches"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_import_batch_idx" ON "app"."transactions" USING btree ("import_batch_id") WHERE "app"."transactions"."import_batch_id" is not null;--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."import_batches" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."import_batches"."user_id" = (select auth.uid())) WITH CHECK ("app"."import_batches"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."import_profiles" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."import_profiles"."user_id" = (select auth.uid())) WITH CHECK ("app"."import_profiles"."user_id" = (select auth.uid()));--> statement-breakpoint
-- 0001's default privileges already cover new tables; granted explicitly as well.
GRANT SELECT, INSERT, UPDATE, DELETE ON "app"."import_profiles", "app"."import_batches" TO "authenticated";
