import { z } from 'zod'

import type { EntryId } from '../id.ts'
import { entryOf, kind, oneOf } from '../shapes.ts'
import { tableOf, type Row } from '../tables.ts'

/** For tests. The kinds of a made-up feature, whose name the core cannot know */
export const features = {
  'made/group': kind(
    z.object({
      for: oneOf('spending', 'income'),
      name: z.string(),
      parent: entryOf('category').optional(),
    }),
    ['name', 'parent'],
    'category',
  ),
}
/** For tests. The table of that feature */
export const groups = tableOf<typeof features>('made/groups', ({ journal }) => {
  const rows = new Map<EntryId, Row>()
  for (const [id, { now }] of journal.entries) {
    if (now.kind === 'made/group') rows.set(id, { name: now.body.name })
  }
  return rows
})
