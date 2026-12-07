ALTER TABLE "games" ADD COLUMN "stream_id" uuid;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "reserved_for_user_id" text;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_reserved_for_user_id_user_id_fk" FOREIGN KEY ("reserved_for_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "games_stream_idx" ON "games" USING btree ("stream_id");