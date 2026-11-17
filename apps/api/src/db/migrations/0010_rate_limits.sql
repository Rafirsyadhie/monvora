CREATE TABLE "app"."rate_limits" (
	"bucket" text NOT NULL,
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "rate_limits_bucket_key_window_start_pk" PRIMARY KEY("bucket","key","window_start"),
	CONSTRAINT "rate_limits_hits_positive" CHECK ("app"."rate_limits"."hits" > 0),
	CONSTRAINT "rate_limits_key_is_hmac" CHECK ("app"."rate_limits"."key" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "app"."rate_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Server-only: request handlers (the `authenticated` role) never touch it.
REVOKE ALL ON TABLE "app"."rate_limits" FROM "authenticated", "anon";
