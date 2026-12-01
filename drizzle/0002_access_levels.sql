CREATE TYPE "public"."access_level" AS ENUM('admin', 'member', 'supervised');--> statement-breakpoint
CREATE TABLE "oversight" (
	"overseer_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "oversight_overseer_id_member_id_pk" PRIMARY KEY("overseer_id","member_id"),
	CONSTRAINT "oversight_not_self" CHECK ("oversight"."overseer_id" <> "oversight"."member_id")
);
--> statement-breakpoint
-- M1-D14: existing accounts keep their powers. Parents become Admins (who oversee everyone
-- implicitly, so no oversight links are needed) and children become Supervised.
ALTER TABLE "user" ADD COLUMN "access_level" "access_level";--> statement-breakpoint
UPDATE "user" SET "access_level" = CASE "role" WHEN 'parent' THEN 'admin'::"access_level" ELSE 'supervised'::"access_level" END;--> statement-breakpoint
ALTER TABLE "user" ALTER COLUMN "access_level" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "oversight" ADD CONSTRAINT "oversight_overseer_id_user_id_fk" FOREIGN KEY ("overseer_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oversight" ADD CONSTRAINT "oversight_member_id_user_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oversight_member_idx" ON "oversight" USING btree ("member_id");