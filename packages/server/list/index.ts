// One list of locked entries per book. Entries are added at its end and never change
import { join } from 'node:path'

import { and, asc, eq, gt, inArray, max, sql } from 'drizzle-orm'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import type { Pool } from 'pg'

import { fingerprint, ready, START } from '../../parts/encryption/fingerprint.ts'
import { check, checkPlace, PAGE, Refused, type Sent } from './entry.ts'
import { books, entries } from './tables.ts'

export { LARGEST, PAGE, Refused, type Note, type Reason, type Sent } from './entry.ts'

export type Placed = Sent & { place: number; print: string }

const label = {
  book: entries.book,
  id: entries.id,
  device: entries.device,
  series: entries.series,
  number: entries.number,
  key: entries.key,
}
const { place, print, form, nonce, locked, note } = entries
const placed = { place, print, form, nonce, locked, note, label }

/**
 * For whatever holds a transaction: a connection of its own, which always goes back. Drizzle keeps it for good if it breaks as the transaction begins.
 * After an error the pool closes it, so a transaction that is still open never holds up the next writer
 */
const alone = async <T>(pool: Pool, run: (db: NodePgDatabase) => Promise<T>) => {
  const client = await pool.connect()
  // Without this, a connection that breaks stops the whole server. Whoever waits for an answer hears of it anyway
  const ignore = () => {}
  client.on('error', ignore)
  let failed = true
  try {
    const done = await run(drizzle(client))
    client.off('error', ignore)
    failed = false
    return done
  } finally {
    client.release(failed)
  }
}

/** Any number will do, as long as nothing else of ours takes the same one */
const PREPARING = 103

/** Brings the tables up to date. Another process that does so at the same time waits. If this one breaks, its connection closes, and that lets go too */
export const prepare = (pool: Pool) =>
  alone(pool, async (db) => {
    await db.execute(sql`select pg_advisory_lock(${PREPARING})`)
    await migrate(db, { migrationsFolder: join(import.meta.dirname, 'migrations') })
    await db.execute(sql`select pg_advisory_unlock(${PREPARING})`)
  })

export const openList = async (pool: Pool) => {
  await ready()
  const db = drizzle(pool)
  return {
    /**
     * Adds all of them or none, and gives the place of each. One that is there already keeps its place and its first copy,
     * so it does no harm to send again. Throws Refused.
     */
    add: async (book: string, batch: readonly unknown[]): Promise<number[]> => {
      const sent = check(book, batch)
      return alone(pool, (own) =>
        own.transaction(async (tx) => {
          await tx.insert(books).values({ id: book }).onConflictDoNothing()
          // One writer per book: the next one waits here until this one is done. Otherwise a reader could pass a place that is filled later
          const [end] = await tx.select().from(books).where(eq(books.id, book)).for('update')
          let { place, print } = end!

          const ids = sent.map((one) => one.label.id)
          const found = await tx
            .select({ ...label, place: entries.place })
            .from(entries)
            .where(and(eq(entries.book, book), inArray(entries.id, ids)))
          const known = new Map(found.map((one) => [one.id, one]))
          const series = sent.map((one) => one.label.series)
          const ends = await tx
            .select({ series: entries.series, number: max(entries.number) })
            .from(entries)
            .where(and(eq(entries.book, book), inArray(entries.series, series)))
            .groupBy(entries.series)
          const last = new Map(ends.map((one) => [one.series, one.number ?? 0]))

          const fresh: (typeof entries.$inferInsert)[] = []
          const places = sent.map(({ label: now, ...rest }) => {
            const had = known.get(now.id)
            if (had) {
              // The key is left out, as in the fingerprint
              const same =
                had.device === now.device && had.series === now.series && had.number === now.number
              if (!same) throw new Refused('differs')
              return had.place
            }
            // A number that is taken, or one that leaves a gap
            if (now.number !== (last.get(now.series) ?? 0) + 1) throw new Refused('differs')
            place++
            print = fingerprint(print, now)
            last.set(now.series, now.number)
            known.set(now.id, { ...now, place })
            fresh.push({ ...now, ...rest, place, print })
            return place
          })
          if (fresh.length) {
            await tx.insert(entries).values(fresh)
            await tx.update(books).set({ place, print }).where(eq(books.id, book))
          }
          return places
        }),
      )
    },

    /** What comes after a place, in order. A full page means that there may be more */
    after: async (book: string, place: number): Promise<Placed[]> => {
      checkPlace(book, place)
      return db
        .select(placed)
        .from(entries)
        .where(and(eq(entries.book, book), gt(entries.place, place)))
        .orderBy(asc(entries.place))
        .limit(PAGE)
    },

    /** The fingerprint of the list up to a place. Undefined if the list does not go that far */
    print: async (book: string, place: number): Promise<string | undefined> => {
      checkPlace(book, place)
      if (place === 0) return START
      const [entry] = await db
        .select({ print: entries.print })
        .from(entries)
        .where(and(eq(entries.book, book), eq(entries.place, place)))
      return entry?.print
    },
  }
}
