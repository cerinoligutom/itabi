import { z } from 'zod'

import { shapes } from '../../core/index.ts'

const { entryOf, kind, oneOf, text, word } = shapes

/** What this feature writes to the journal, for the list of kinds that the core reads with */
export const kinds = {
  'categories/category': kind(
    z.object({
      colour: word.optional(),
      for: oneOf('spending', 'income'),
      // With neither or both, it shows none
      icon: z.object({ emoji: word.optional(), name: word.optional() }).optional(),
      name: text(200),
      parent: entryOf('category').optional(),
    }),
    ['colour', 'icon', 'name', 'parent'],
    'category',
  ),
}
