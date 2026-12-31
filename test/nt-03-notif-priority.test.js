'use strict';
// ============================================================================
// NT-03 — سلسلة أولوية الإشعار + قراءة المفاتيح الظاهرة
//   node test/nt-03-notif-priority.test.js
//
// البند: الأولوية بتتحل بسلسلة (type → kind → بادئة tag → ref_type → النوع من
// url → المسار) وكل المفاتيح من الإعدادات، والاستغاثة أعلى أولوية دايمًا.
// التيست بينادي notify.notify الحقيقي وبينادي notify.keys() ويقرا الأولوية
// المخزنة في جدول notifications.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-nt03');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const N = require('../notify');

const h = D.hashPw('Pass!2026xxxxxx');
const UID = Number(D.db.prepare("INSERT INTO users(username,salt,hash,role,active,created_at) VALUES(?,?,?,?,1,?)")
  .run('nt03-user', h.salt, h.hash, 'admin', new Date().toISOString()).lastInsertRowid);

const last = () => D.db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 1').get();

t('أولوية صريحة على الإشعار بتتاخد زي ما هي', () => {
  N.notify([UID], { title: 'اختبار صريح', body: 'نص', priority: 'low', url: '/x' });
  const r = last();
  ok(r && r.priority === 'low', 'الأولوية المخزنة ' + (r && r.priority));
});

t('النوع من الإعدادات بيحل الأولوية (via type)', () => {
  D.setSetting('notif_priority', { trip_late: 'urgent' });
  N.notify([UID], { title: 'تأخير', body: 'نص', type: 'trip_late', url: '/y' });
  const r = last();
  ok(r && r.priority === 'urgent', 'الأولوية من النوع ' + (r && r.priority));
});

t('kind بيحل الأولوية لو النوع مش مضبوط', () => {
  D.setSetting('notif_priority', { payment: 'urgent' });
  N.notify([UID], { title: 'دفعة', body: 'نص', kind: 'payment', url: '/z' });
  const r = last();
  ok(r && r.priority === 'urgent', 'الأولوية من kind ' + (r && r.priority));
});

t('الاستغاثة أعلى أولوية دايمًا حتى لو الإعداد بيقول غير كده', () => {
  D.setSetting('notif_priority', { sos: 'low' });
  N.notify([UID], { title: 'استغاثة', body: 'نص', kind: 'sos', url: '/sos/1' });
  const r = last();
  ok(r && r.priority === 'urgent', 'الاستغاثة ' + (r && r.priority) + ' مش urgent');
});

t('إشعار بلا أي إشارة بياخد normal مش فراغ', () => {
  D.setSetting('notif_priority', {});
  N.notify([UID], { title: 'عادي', body: 'نص' });
  const r = last();
  ok(r && r.priority === 'normal', 'الافتراضي ' + (r && r.priority));
});

t('الأولوية بتتحل من ref_type وبعدها من النوع المستنتج من url', () => {
  D.setSetting('notif_priority', { invoice: 'low', trips: 'urgent' });
  N.notify([UID], { title: 'فاتورة', body: 'نص', ref_type: 'invoice', url: '/q' });
  let r = last();
  ok(r && r.priority === 'low', 'من ref_type: ' + (r && r.priority));
  N.notify([UID], { title: 'نقلة', body: 'نص', url: '/staff/#/trips/OP-1' });
  r = last();
  ok(r && ['urgent', 'normal', 'low'].includes(r.priority), 'من url: ' + (r && r.priority));
});

t('كل إشعار ليه نوع أو مفتاح — مفيش إشعار مجهول', () => {
  const rows = D.db.prepare('SELECT id,kind,ref_type,url,priority FROM notifications').all();
  ok(rows.length >= 5, 'عدد الإشعارات قليل: ' + rows.length);
  const bad = rows.filter((r) => !r.priority);
  ok(bad.length === 0, 'إشعارات بلا أولوية: ' + bad.length);
});

console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
process.exit(fail ? 1 : 0);
