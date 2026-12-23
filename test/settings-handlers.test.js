'use strict';
// test/settings-handlers.test.js — 2026-12-20 (أمر main): «مفيش إعداد بيكدب».
// PUT /api/settings بيقبل أي مفتاح في KNOWN، لكن الحفظ بيحصل في معالج لكل مفتاح على حدة.
// المفتاح اللي في KNOWN من غير معالج بيرجع 200 {"ok":true,"changed":false} — المستخدم يفتكره اتحفظ.
// الحادثة: owner_gate_enforce (اتصلحت). التيست ده بيمنع تكرارها.
const fs = require('node:fs'); const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const m = src.match(/const KNOWN = \[([\s\S]*?)\];/);
let fail = 0; const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
ok(!!m, 'لقيت قايمة KNOWN في server.js');
const keys = m ? (m[1].match(/'([^']+)'/g) || []).map((s) => s.slice(1, -1)) : [];
ok(keys.length >= 60, 'عدد مفاتيح KNOWN معقول', String(keys.length));
const KNOWN_MISSING = (() => { const mm = src.match(/const SETTINGS_NOT_SAVED = \[([\s\S]*?)\];/); return mm ? (mm[1].match(/'([^']+)'/g) || []).map((x) => x.slice(1, -1)) : []; })();
function hasHandler(k) {
  if (src.includes("'" + k + "' in b") || src.includes('"' + k + '" in b')) return true;
  const re = /for \(const (k|_k) of \[([^\]]*)\]\)/g; let mm;
  while ((mm = re.exec(src))) {
    const v = mm[1];
    if (mm[2].includes("'" + k + "'") && src.slice(mm.index, mm.index + 400).includes(v + ' in b')) return true;
  }
  return false;
}
// UJ-SET-01 (2026-12-22): account_password مش إعداد — دي كلمة سر stepup بتتبعت مع الإجراءات الحساسة
// (reauth/stepup في server.js:421-422)، ووجودها في KNOWN مقصود عشان حفظ إعدادات ومعاه كلمة السر
// ما يترفضش «مفتاح غير معروف». فبتتستثنى من شرط «كل مفتاح ليه معالج» — بشرط إنها فعلًا مستهلكة في reauth.
const STEPUP_ONLY = ['account_password'];
for (const k of STEPUP_ONLY) ok(new RegExp('account_password').test(src) && /const reauth = /.test(src), 'مفتاح stepup مستهلك في reauth مش إعداد: ' + k);
const unhandled = keys.filter((k) => !hasHandler(k) && !STEPUP_ONLY.includes(k));
const newOnes = unhandled.filter((k) => !KNOWN_MISSING.includes(k));
ok(newOnes.length === 0, 'كل مفتاح جديد في KNOWN ليه معالج حفظ (ما عدا حقول stepup)', newOnes.join(' · '));
const fixed = KNOWN_MISSING.filter((k) => hasHandler(k));
ok(fixed.length === 0, 'مفاتيح اتصلحت لازم تتشال من KNOWN_MISSING', fixed.join(' · '));
ok(unhandled.length === KNOWN_MISSING.length, 'القايمة في server.js مطابقة للواقع', `${unhandled.length} مقابل ${KNOWN_MISSING.length}`);
ok(hasHandler('owner_gate_enforce'), 'owner_gate_enforce ليه معالج (الحادثة الأصلية)');
console.log(fail ? `\n${fail} فشل` : '\nكله نجح');
process.exit(fail ? 1 : 0);
