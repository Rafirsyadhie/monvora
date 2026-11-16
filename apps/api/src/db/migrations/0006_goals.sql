CREATE TABLE "app"."savings_contributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"amount" numeric(19, 4) NOT NULL,
	"contributed_on" date NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "savings_contributions_not_zero" CHECK ("app"."savings_contributions"."amount" <> 0),
	CONSTRAINT "savings_contributions_note_length" CHECK ("app"."savings_contributions"."note" is null or char_length("app"."savings_contributions"."note") <= 140)
);
--> statement-breakpoint
ALTER TABLE "app"."savings_contributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "app"."savings_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"target_amount" numeric(19, 4) NOT NULL,
	"currency" char(3) NOT NULL,
	"target_date" date,
	"notes" text,
	"achieved_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "savings_goals_id_user_key" UNIQUE("id","user_id"),
	CONSTRAINT "savings_goals_name_length" CHECK (char_length("app"."savings_goals"."name") between 1 and 60),
	CONSTRAINT "savings_goals_target_positive" CHECK ("app"."savings_goals"."target_amount" > 0),
	CONSTRAINT "savings_goals_notes_length" CHECK ("app"."savings_goals"."notes" is null or char_length("app"."savings_goals"."notes") <= 1000),
	CONSTRAINT "savings_goals_currency_format" CHECK ("app"."savings_goals"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "app"."savings_goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app"."savings_contributions" ADD CONSTRAINT "savings_contributions_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."savings_contributions" ADD CONSTRAINT "savings_contributions_goal_fk" FOREIGN KEY ("goal_id","user_id") REFERENCES "app"."savings_goals"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."savings_goals" ADD CONSTRAINT "savings_goals_user_id_user_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "savings_contributions_goal_idx" ON "app"."savings_contributions" USING btree ("goal_id","contributed_on");--> statement-breakpoint
CREATE INDEX "savings_goals_user_idx" ON "app"."savings_goals" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "savings_goals_user_active_name_key" ON "app"."savings_goals" USING btree ("user_id",lower("name")) WHERE "app"."savings_goals"."archived_at" is null;--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."savings_contributions" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."savings_contributions"."user_id" = (select auth.uid())) WITH CHECK ("app"."savings_contributions"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "owner_all" ON "app"."savings_goals" AS PERMISSIVE FOR ALL TO "authenticated" USING ("app"."savings_goals"."user_id" = (select auth.uid())) WITH CHECK ("app"."savings_goals"."user_id" = (select auth.uid()));--> statement-breakpoint
-- 0001's default privileges already cover new tables; granted explicitly as well.
GRANT SELECT, INSERT, UPDATE, DELETE ON "app"."savings_goals", "app"."savings_contributions" TO "authenticated";
