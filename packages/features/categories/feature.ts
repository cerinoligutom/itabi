import { kinds } from './entries.ts'
import { tables } from './tables.ts'

/** All that an app hands to the core for this feature */
export const categories = { name: 'categories', kinds, tables }
