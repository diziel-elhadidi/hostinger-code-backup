'use strict';
// DRILL-TEMPLATE-CACHE-MAKES-RUNS-NON-REPRODUCIBLE: البوابة بتولّد قالب السكيما من schema.sql في كل ران، مش بتعتمد على نسخة متخزنة.
const N = require('./_named')('DRILL-TEMPLATE-CACHE-MAKES-RUNS-NON-REPRODUCIBLE');
const sh = N.read('ops/test-gate.sh');
N.ok(/node "\$ROOT\/ops\/schema-template\.js" "\$ROOT\/schema\.sql"/.test(sh), 'test-gate.sh بيولّد القالب قبل الران', sh ? 'مفيش نداء توليد' : 'الملف مش موجود');
const out = N.path.join(N.DIR, 'tpl.db');
N.fs.writeFileSync(out, 'stale');
const p = require('node:child_process').spawnSync(process.execPath, [N.path.join(N.ROOT, 'ops/schema-template.js'), N.path.join(N.ROOT, 'schema.sql'), out], { encoding: 'utf8' });
N.ok(p.status === 0 && N.fs.statSync(out).size > 100, 'المولّد بيكتب فوق أي نسخة قديمة', (p.stdout + p.stderr).slice(0, 160));
N.done();
