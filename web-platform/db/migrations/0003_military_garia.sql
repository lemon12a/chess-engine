CREATE TYPE "public"."play_request_status" AS ENUM('pending', 'accepted', 'declined', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."stream_status" AS ENUM('live', 'ended');--> statement-breakpoint
CREATE TABLE "stream_messages" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"stream_id" uuid NOT NULL,
	"user_id" text,
	"author_name" text NOT NULL,
	"body" text NOT NULL,
	"created_at_ms" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stream_play_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stream_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"status" "play_request_status" DEFAULT 'pending' NOT NULL,
	"created_at_ms" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stream_viewers" (
	"stream_id" uuid NOT NULL,
	"viewer_key" text NOT NULL,
	"last_seen_ms" bigint NOT NULL,
	CONSTRAINT "stream_viewers_stream_id_viewer_key_pk" PRIMARY KEY("stream_id","viewer_key")
);
--> statement-breakpoint
CREATE TABLE "streams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"host_id" text NOT NULL,
	"title" text NOT NULL,
	"status" "stream_status" DEFAULT 'live' NOT NULL,
	"spectator_delay_ms" integer DEFAULT 10000 NOT NULL,
	"rated" boolean DEFAULT false NOT NULL,
	"current_game_id" uuid,
	"started_at_ms" bigint NOT NULL,
	"ended_at_ms" bigint,
	"host_seen_ms" bigint NOT NULL,
	"peak_viewers" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stream_messages" ADD CONSTRAINT "stream_messages_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stream_messages" ADD CONSTRAINT "stream_messages_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stream_play_requests" ADD CONSTRAINT "stream_play_requests_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stream_play_requests" ADD CONSTRAINT "stream_play_requests_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stream_viewers" ADD CONSTRAINT "stream_viewers_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streams" ADD CONSTRAINT "streams_host_id_user_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streams" ADD CONSTRAINT "streams_current_game_id_games_id_fk" FOREIGN KEY ("current_game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stream_messages_stream_idx" ON "stream_messages" USING btree ("stream_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "stream_play_requests_pending_uq" ON "stream_play_requests" USING btree ("stream_id","user_id") WHERE "stream_play_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "stream_play_requests_stream_idx" ON "stream_play_requests" USING btree ("stream_id","status");--> statement-breakpoint
CREATE INDEX "stream_viewers_seen_idx" ON "stream_viewers" USING btree ("stream_id","last_seen_ms");--> statement-breakpoint
CREATE INDEX "streams_status_idx" ON "streams" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "streams_one_live_per_host_uq" ON "streams" USING btree ("host_id") WHERE "streams"."status" = 'live';