'use strict';
// SILENT-CATCHES-MONEY — الأربع catch الصامتة في مسار الفلوس (١ يناير ٢٠٢٧)
//   custodyack.js (إشعار تفويض ×٢) · payplan.js (جلب عميل العرض) · paygate.js (تسجيل تجاوز البوابة).
//   الفحص: (أ) تنفيذ auditfail.write بيفشل فعلًا ويكتب سطر · (ب) مفيش catch فاضي في الأربع مواضع.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silent-catch-'));
process.env.DATA_DIR = tmp;
const AF = require('../auditfail');
AF.write({ action: 'probe_silent_catch', entity: 'test', entity_id: 'X1' }, new Error('متوقع'));
const logTxt = fs.readFileSync(AF.file(), 'utf8');
assert.ok(logTxt.indexOf('probe_silent_catch') >= 0, 'auditfail بيكتب سطر فعلًا');
console.log('✓ (أ) auditfail.write بيحصّل الفشل في ملف — ' + AF.file());

const FILES = ['custodyack.js', 'payplan.js', 'paygate.js'];
const ACTIONS = ['custodyack_notify_failed', 'payplan_offer_client_lookup_failed', 'paygate_override_log_failed'];
for (const a of ACTIONS) {
  const hit = FILES.some((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').indexOf(a) >= 0);
  assert.ok(hit, 'الـaction ' + a + ' موجود في الكود');
  console.log('✓ (ب) ' + a + ' موصول بـauditfail');
}
// الاستثناء الوحيد المسموح: catch ترحيل السكيما (ALTER TABLE idempotent) — السطر فيه PRAGMA table_info
let bare = [];
for (const f of FILES) {
  const lines = fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('\n');
  lines.forEach((ln, i) => {
    if (ln.trim().startsWith('//')) return;                 // تعليق مش كود
    if (!/catch \(e\) \{\}/.test(ln)) return;
    if (/PRAGMA table_info/.test(ln)) return;               // ترحيل سكيما — مش مسار فلوس
    bare.push(f + ':' + (i + 1));
  });
}
assert.deepStrictEqual(bare, [], 'مفيش catch فاضي في مسار الفلوس — المتبقي: ' + bare.join(' · '));
console.log('✓ (ج) صفر catch فاضي في مسار الفلوس (custodyack · payplan · paygate)');
console.log('PASS SILENT-CATCHES-MONEY');
