// the core and every feature in an engine that has nothing but the language: no browser, no Node, no Expo
import vm from 'node:vm'; import { readFileSync } from 'node:fs'; const src = ['core.mjs', 'features.mjs', 'book.mjs'].map((f) => readFileSync(f, 'utf8').replace(/^import .*$/mg, '').replace(/^export /mg, '')).join('\n');
const run = (code) => vm.runInContext(code, vm.createContext(Object.create(null)));
console.log('free to spend in a bare engine:', run(`${src}; const J = book().J, c = make(ALL); c.open(J, c.names, { USD: 58, IDR: .0035 }).view('free', 'now', 101).free / 100`), '| not there:', ['fetch', 'crypto', 'setTimeout', 'console', 'structuredClone'].filter((n) => run('typeof ' + n) === 'undefined').join(', '));
