const TESTS = '\\.test\\.tsx?$'

module.exports = {
  forbidden: [
    {
      name: 'features-stay-apart',
      comment: 'A feature uses another one only through its feature.ts',
      severity: 'error',
      // A file beside the features counts as one of its own
      from: { path: '^packages/features/([^/]+)' },
      to: {
        path: '^packages/features/([^/]+)/',
        pathNot: ['^packages/features/$1/', '^packages/features/[^/]+/feature\\.ts$'],
      },
    },
    {
      name: 'core-stands-alone',
      comment:
        'Everything uses the core. The core uses nothing of ours, and knows no feature by name',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { path: '^(apps|packages|scripts|docs|\\.[^.][^/]*)/', pathNot: '^packages/core/' },
    },
    {
      name: 'plain-core-and-features',
      comment: 'The core and the features run without Node, Expo, Vue or a browser',
      severity: 'error',
      from: { path: '^packages/(core|features)/', pathNot: TESTS },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'no-screens-in-core-and-features',
      comment: 'A feature hands over what to show. The apps draw it',
      severity: 'error',
      from: { path: '^packages/(core|features)/' },
      to: { path: '(^|/node_modules/)(@?expo|@?react|@?vue|@?nuxt|reka-ui)' },
    },
    {
      name: 'apps-are-on-top',
      comment: 'The apps use the packages, never the other way round',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'roles-are-ours',
      comment: 'Better Auth says who is signed in. Who may do what is decided in packages/roles',
      severity: 'error',
      from: {},
      // Also the file that hands out all of its plugins for the server
      to: {
        path: 'better-auth/(.*plugins/(admin|organization|access)|(dist/)?plugins($|/index\\.))',
      },
    },
    {
      name: 'server-cannot-unlock',
      comment: 'The server cannot read an entry. Of the encryption it gets the fingerprint only',
      severity: 'error',
      // Nuxt runs what stands in apps/web/server on the server
      from: { path: '^(packages|apps/web)/server/', pathNot: TESTS },
      to: {
        path: '^packages/parts/encryption/',
        pathNot: '^packages/parts/encryption/fingerprint\\.ts$',
        reachable: true,
      },
    },
    {
      name: 'one-door-to-locks',
      comment:
        'Only the encryption part uses the library that unlocks, so the server cannot get to it by a detour',
      severity: 'error',
      from: { pathNot: ['^packages/parts/encryption/', TESTS] },
      to: { path: 'sodium' },
    },
    {
      name: 'no-tests-in-code',
      comment: 'A test may use more than the code may, so the code would get that by way of it',
      severity: 'error',
      from: { pathNot: TESTS },
      to: { path: TESTS },
    },
    {
      name: 'one-door-to-services',
      comment: 'Outside services are reached through packages/server/services/index.ts',
      severity: 'error',
      from: { pathNot: '^packages/server/services/' },
      to: { path: '^packages/server/services/', pathNot: '^packages/server/services/index\\.ts$' },
    },
  ],
  options: {
    // The folder, and not a file or a folder that only has it in its name
    doNotFollow: { path: '(^|/)node_modules(/|$)' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
  },
}
