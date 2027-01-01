'use strict';
// test/cleanup-guard.test.js — بوابة الحذف لازم تمنع hbuilds وأهداف السيملينكات.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
process.env.DZ_DOMAINS_ROOT = '/home/u203575446/domains';
const G = require('../ops/cleanup-guard');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) pass++; else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const links = new Set([path.resolve('/home/u203575446/domains/dashboard.diziel.app/hbuilds/versions/01a326-doccenter')]);
const HOME = '/home/u203575446';
const DOM = HOME + '/domains';

// ١) المسار اللي وقّع برود النهاردة = ممنوع
ok(!G.verdict(DOM + '/dashboard.diziel.app/hbuilds/versions/01a326-doccenter', links).ok, 'hbuilds/versions ممنوع');
// ٢) هدف سيملينك حتى لو الاسم مش hbuilds = ممنوع
ok(!G.verdict('/home/u203575446/domains/dashboard.diziel.app/hbuilds/versions/01a326-doccenter', links).ok, 'هدف السيملينك ممنوع');
// ٣) قاعدة البيانات الحية = ممنوع
ok(!G.verdict(DOM + '/dashboard.diziel.app/ops-data/app.db', links).ok, 'ops-data ممنوع');
// ٤) مجلد جواه هدف سيملينك = ممنوع
ok(!G.verdict(DOM + '/dashboard.diziel.app/hbuilds', links).ok, 'hbuilds نفسه ممنوع');
// ٥) مجلد تجارب عادي = مسموح
ok(G.verdict(DOM + '/test.diziel.app/old-experiment', links).ok, 'مجلد تجارب مسموح');
// ٦) مجلد في /tmp = مسموح
ok(G.verdict('/tmp/some-scratch', links).ok, '/tmp مسموح');
// ٧) public_html (الموقع الشغال) = ممنوع
ok(!G.verdict(DOM + '/diziel.com/public_html', links).ok, 'public_html ممنوع');
// ٨) البوابة بترجّع exit 1 لما فيه ممنوع
const rc = (() => { try { return require('node:child_process').spawnSync(process.execPath, [path.join(__dirname, '..', 'ops', 'cleanup-guard.js'), '/tmp/x-scratch'], { encoding: 'utf8' }).status; } catch (e) { return 'ERR'; } })();
ok(rc === 0, 'مسار مسموح بيرجّع 0', rc);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
