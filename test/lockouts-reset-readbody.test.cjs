'use strict';
// ============================================================================
// 2026-12-25 (أمر محمد · رسالة 253497027) — UJ-SC-08 · POST /api/lockouts/reset
// العيب: lockouts.js:39 كان بينادي readBody() بلا req ⇒ Cannot read properties of
//   undefined (reading '_rb') ⇒ 500 على كل فك قفل. البند كان محسوب مقفول على 20a07665.
// الإصلاح: readBody(req, 100000) زي followups.js + حارس في readBody نفسها: req ناقص = 400.
// فاشل على 20a07665 · ناجح على الإصلاح.
//   node test/lockouts-reset-readbody.test.cjs
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('lockoutreset');
const D = H.D;
const LL = require('../loginlock');

(async () => {
  const uid = H.user('adm-lock', 'admin');
  const cookie = H.sess(uid);
  LL.ensure(D);
  const now = Date.now();
  const until = now + 15 * 60 * 1000;
  D.db.prepare('INSERT INTO login_acct(user,fails,first_at,last_at,locked_until,last_ip,ips) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user) DO UPDATE SET locked_until=excluded.locked_until')
    .run('victim1', 5, now, now, until, '10.9.9.9', '["10.9.9.9"]');
  const before = D.db.prepare('SELECT locked_until FROM login_acct WHERE user=?').get('victim1');
  H.ok('٠) الحساب مقفول قبل الفك', !!(before && Number(before.locked_until) > now), JSON.stringify(before));

  const r = await H.call('POST', '/api/lockouts/reset', { cookie, body: { kind: 'account', user: 'victim1' } });
  H.ok('١) POST /api/lockouts/reset = 200 (مش 500)', r.status === 200, r.status + ' · ' + String(r.body).slice(0, 200));
  const after = D.db.prepare('SELECT locked_until FROM login_acct WHERE user=?').get('victim1');
  H.ok('٢) القفل اتفك فعلًا في القاعدة', !after || after.locked_until == null || Number(after.locked_until) <= now, JSON.stringify(after));
  const aud = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='login_lock_released' AND code=?").get('victim1');
  H.ok('٣) الفك مسجّل في التدقيق', !!(aud && aud.n > 0), JSON.stringify(aud));

  const g = await H.call('GET', '/api/lockouts', { cookie });
  H.ok('٤) GET /api/lockouts = 200', g.status === 200, g.status + ' · ' + String(g.body).slice(0, 160));

  const src = fs.readFileSync(path.join(__dirname, '..', 'lockouts.js'), 'utf8');
  H.ok('٥) lockouts.js بينادي readBody(req, …) — مش بلا وسيط', /readBody\(\s*req\s*,/.test(src), 'مفيش readBody(req');
  const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  H.ok('٦) readBody فيها حارس: req ناقص ⇒ status 400', /READBODY_NO_REQ/.test(srv) && /e\.status = 400/.test(srv), 'مفيش حارس req في readBody');
  // ٧) مسح كل الموديولات (مش server.js بس): أي نداء readBody() بلا وسيط في كود حقيقي
  const bad = [];
  (function walk(dir) {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      if (f.name === 'node_modules' || f.name === '.git' || f.name === 'test' || f.name === 'public') continue;
      const fp = path.join(dir, f.name);
      if (f.isDirectory()) { walk(fp); continue; }
      if (!f.name.endsWith('.js') && !f.name.endsWith('.cjs')) continue;
      const t = fs.readFileSync(fp, 'utf8').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
      if (/readBody\(\s*\)/.test(t)) bad.push(path.relative(path.join(__dirname, '..'), fp));
    }
  })(path.join(__dirname, '..'));
  H.ok('٧) مفيش أي readBody() بلا وسيط في أي موديول', bad.length === 0, 'الملفات: ' + bad.join(', '));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
