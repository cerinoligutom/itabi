// After a change here: pnpm drizzle-kit generate --config packages/server/list/drizzle.config.ts
import { sql } from 'drizzle-orm'
import {
  bigint,
  customType,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
} from 'drizzle-orm/pg-core'

import type { Note } from './entry.ts'

const bytes = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => 'bytea',
  // The driver gives a Buffer, which behaves differently in places
  fromDriver: (held) => new Uint8Array(held),
})
const whole = () => bigint({ mode: 'number' }).notNull()

/** Where the list of each book ends. Whoever adds to the list holds this row until it is done */
export const books = pgTable('books', {
  id: text().primaryKey(),
  place: whole().default(0),
  print: text()
    .notNull()
    .default(sql`repeat('0', 64)`),
})

export const entries = pgTable(
  'entries',
  {
    book: text()
      .notNull()
      .references(() => books.id),
    place: whole(),
    /** The fingerprint of the list up to this entry */
    print: text().notNull(),
    id: text().notNull(),
    device: text().notNull(),
    series: text().notNull(),
    number: whole(),
    key: text().notNull(),
    form: smallint().$type<1>().notNull(),
    nonce: bytes().notNull(),
    locked: bytes().notNull(),
    note: jsonb().$type<Note>(),
  },
  (entry) => [
    primaryKey({ columns: [entry.book, entry.place] }),
    unique().on(entry.book, entry.series, entry.number),
    // Not unique: the list that follows new keys keeps every copy of an ID (decision 0001, section 6)
    index().on(entry.book, entry.id),
  ],
)
