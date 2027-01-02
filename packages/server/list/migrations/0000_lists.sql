CREATE TABLE "books" (
	"id" text PRIMARY KEY NOT NULL,
	"place" bigint DEFAULT 0 NOT NULL,
	"print" text DEFAULT repeat('0', 64) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entries" (
	"book" text NOT NULL,
	"place" bigint NOT NULL,
	"print" text NOT NULL,
	"id" text NOT NULL,
	"device" text NOT NULL,
	"series" text NOT NULL,
	"number" bigint NOT NULL,
	"key" text NOT NULL,
	"form" smallint NOT NULL,
	"nonce" "bytea" NOT NULL,
	"locked" "bytea" NOT NULL,
	"note" jsonb,
	CONSTRAINT "entries_book_place_pk" PRIMARY KEY("book","place"),
	CONSTRAINT "entries_book_series_number_unique" UNIQUE("book","series","number")
);
--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_book_books_id_fk" FOREIGN KEY ("book") REFERENCES "public"."books"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entries_book_id_index" ON "entries" USING btree ("book","id");