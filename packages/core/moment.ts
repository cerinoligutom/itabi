import { isText } from './text.ts'

/** When something was written. It stands beside the day of an entry, and says nothing about that day */
export type Moment = {
  /** Milliseconds since 1970 in UTC. Later than the writer's clock if something seen was ahead of it */
  readonly at: number
  /** Tells apart moments with the same `at` */
  readonly tick: number
  /** Where the writer was, such as Asia/Manila */
  readonly zone: string
}

const checked = (moment: Moment): Moment => {
  const { at, tick, zone } = moment
  if (!Number.isSafeInteger(at) || !Number.isSafeInteger(tick) || tick < 0 || !isText(zone)) {
    throw new RangeError('not a moment')
  }
  return moment
}

/** Which of two was written later. The zone has no say. Two that are equal are ordered by their IDs */
export const compareMoments = (a: Moment, b: Moment): number => a.at - b.at || a.tick - b.tick

/**
 * The moment of writing, strictly after everything that the writer had seen, whatever the clock says.
 * So an edit never loses to what it changes. `seen` may hold only the latest of it.
 */
export const momentOfWriting = (now: number, zone: string, seen: Iterable<Moment>): Moment => {
  const written = checked({ at: now, tick: 0, zone })
  let latest: Moment | undefined
  for (const one of seen) {
    checked(one)
    // Copied, because whatever hands these in may fill the same row again
    if (!latest || compareMoments(one, latest) > 0) {
      latest = { at: one.at, tick: one.tick, zone: one.zone }
    }
  }
  if (!latest || now > latest.at) return written
  return checked({ at: latest.at, tick: latest.tick + 1, zone })
}
