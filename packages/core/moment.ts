import { BILLION, LAST } from './shapes.ts'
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

// Reads each part once and hands back what it checked, because a record may be filled again later
const checked = ({ at, tick, zone }: Moment): Moment => {
  if (!Number.isSafeInteger(at) || !Number.isSafeInteger(tick) || tick < 0 || !isText(zone)) {
    throw new RangeError('not a moment')
  }
  return { at, tick, zone }
}

const order = (a: Moment, b: Moment): number => a.at - b.at || a.tick - b.tick

/** Which of two was written later. The zone has no say. Two that are equal are ordered by their IDs */
export const compareMoments = (a: Moment, b: Moment): number => order(checked(a), checked(b))

/**
 * The moment of writing, strictly after everything that the writer had seen, whatever the clock says.
 * So an edit never loses to what it changes. `seen` may hold only the latest of it. An entry has a last place,
 * at the end of 2199 with a tick of a billion. Whoever has seen that takes it as well, and the IDs decide.
 */
export const momentOfWriting = (now: number, zone: string, seen: Iterable<Moment>): Moment => {
  const written = checked({ at: now, tick: 0, zone })
  let latest: Moment | undefined
  for (const one of seen) {
    const read = checked(one)
    if (!latest || order(read, latest) > 0) latest = read
  }
  if (!latest || now > latest.at) return written
  if (latest.tick < BILLION) return checked({ at: latest.at, tick: latest.tick + 1, zone })
  if (latest.at < LAST) return checked({ at: latest.at + 1, tick: 0, zone })
  return checked({ at: LAST, tick: BILLION, zone })
}
