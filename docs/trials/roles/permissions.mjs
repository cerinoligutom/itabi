// who may do what: one package, used by the server, the connector, every device and every screen. It knows neither Better Auth nor any other sign-in.
import { AbilityBuilder, createMongoAbility } from '@casl/ability';
export const BOOK = ['Entry', 'Planned', 'Budget', 'Category', 'Account', 'Report'], KEEP = ['Device', 'Assistant', 'Member', 'Book', 'Key', 'Export'];
// building blocks, each a few rules. A role is a list of blocks, and what a plan adds is one more block
export const BLOCKS = {
  read: ({ can }, a) => can('read', BOOK, { book: { $in: a.books } }),
  write: ({ can }, a) => can(['add', 'correct', 'remove', 'putBack'], BOOK.filter((x) => x !== 'Report'), { book: { $in: a.books } }),
  run: ({ can }, a) => can('manage', KEEP, { book: { $in: a.books } }),
  noSecrets: ({ cannot }) => { cannot('read', 'Account', ['last4']).because('An assistant never sees a card’s digits'); cannot('manage', KEEP).because('Only a person’s device may do this'); },
  serverSettings: ({ can }) => can('manage', 'ServerSettings'),
  paid: ({ can }) => can('use', 'PaidExtra'),
};
// a role’s name and number travel in a signed record. Its rules ship with the app, so no server can hand out wider ones. A change to what a role may write gets a new number
export const ROLES = { 'owner@1': ['read', 'write', 'run'], 'assistant-read@1': ['read', 'noSecrets'], 'assistant-change@1': ['read', 'write', 'noSecrets'], 'editor@1': ['read', 'write'], 'viewer@1': ['read'], 'operator@1': ['serverSettings'] };
export const PLANS = { free: [], plus: ['paid'] };
export const abilityFor = (actor) => { const b = new AbilityBuilder(createMongoAbility); for (const k of [...(ROLES[actor.role] || []), ...(PLANS[actor.plan] || [])]) if (actor.books?.length || !['read', 'write', 'run'].includes(k)) BLOCKS[k](b, actor); /* no book, no rule: an empty list would become a broken query */ return b.build({ detectSubjectType: (o) => o.type }); };
