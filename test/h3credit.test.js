'use strict';
// ============================================================================
// TEST-H1-LINKS-NET — H3: credit-gate.check — كاش يعدّي، أجل على حد صفر مرفوض، دفع غير محدد مرفوض
//   تشغيل: node test/h3credit.test.js
//   مفيش أي بورت TCP: بنضرب السيرفر في نفس العملية بـserver.emit('request')،
//   فالمسار بيتنفذ كامل (جلسة → تحقق → محرك الحذف → الرد) من غير ما يفتح شبكة.
// ============================================================================
const path = require('path'), fs = require('fs'), os = require('os'), { EventEmitter } = require('events');
const DIR = require('./_harness').prepare('h3');   // drill dir جوه شجرة التيست (ENV GUARD) — مش os.tmpdir
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Ar!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (name, cond, extra) => { if (cond) { T.pass++; } else { T.fail.push(name + (extra !== undefined ? ' :: ' + extra : '')); } };

const hasTable = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, party, opts) {
  const h = D.hashPw('pw-' + name);
  return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.com', phone: '0100' + name.length, party: party || null }, opts || {}));
}
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

const CG = require('../credit-gate');
const CZ = 'CD-H3-ZERO', CL = 'CD-H3-LIM';
ins('parties', { code: CZ, name: 'حد صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000081', credit_limit: 0, is_test: 0 });
ins('parties', { code: CL, name: 'حد ألف', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000082', credit_limit: 1000, is_test: 0 });
const off = (code, client, price, terms) => ins('offers', { code, client, price, trucks_needed: 1, tons: 10, pay_terms: terms, status: 'جديد', approval: 'بانتظار الموافقة', currency: 'EGP', is_test: 0 });
off('OF-H3-1', CZ, 500, 'كاش');       // كاش على حد صفر = يعدّي
off('OF-H3-2', CZ, 500, 'بعد 30 يوم'); // أجل على حد صفر = blocked
off('OF-H3-3', CZ, 500, '');           // غير محدد = blocked
off('OF-H3-4', CL, 5000, 'بعد 30 يوم'); // أجل وفوق الحد = over (مش blocked)
off('OF-H3-5', CL, 500, 'بعد 30 يوم');  // أجل جوه الحد = يعدّي
const ck = (c) => CG.check(c);
let r = ck('OF-H3-1'); ok('كاش على حد صفر: مش over ولا blocked', r.ok && !r.over && !r.blocked, JSON.stringify(r));
r = ck('OF-H3-2'); ok('أجل على حد صفر: blocked=zero_limit', r.ok && r.blocked === 'zero_limit' && r.over, JSON.stringify(r));
r = ck('OF-H3-3'); ok('دفع غير محدد: blocked=terms_unknown', r.ok && r.blocked === 'terms_unknown', JSON.stringify(r));
r = ck('OF-H3-4'); ok('أجل فوق الحد: over بدون blocked', r.ok && r.over && !r.blocked, JSON.stringify(r));
r = ck('OF-H3-5'); ok('أجل جوه الحد: يعدّي', r.ok && !r.over && !r.blocked, JSON.stringify(r));
console.log('PASS', T.pass, 'FAIL', T.fail.length); T.fail.forEach((f) => console.log('✗', f));
process.exit(T.fail.length ? 1 : 0);
