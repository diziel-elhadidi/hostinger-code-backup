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
// 2026-12-23: حقول الـstepup بتيجي في نفس body الإعدادات — مش إعدادات، فمش محتاجة معالج حفظ.
const STEPUP_KEYS = ((src.match(/const SETTINGS_STEPUP = \[([^\]]*)\]/) || [null, ''])[1].match(/'([^']+)'/g) || []).map((x) => x.slice(1, -1));
ok(keys.length >= 60, 'عدد مفاتيح KNOWN معقول', String(keys.length));
const KNOWN_MISSING = (() => { const mm = src.match(/const SETTINGS_NOT_SAVED = \[([\s\S]*?)\];/); return mm ? (mm[1].match(/'([^']+)'/g) || []).map((x) => x.slice(1, -1)) : []; })();
function hasHandler(k) {
  if (src.includes("'" + k + "' in b") || src.includes('"' + k + '" in b')) return true;
  const re = /for \(const (k|_k) of \[([^\]]*)\]\)/g; let mm;
  while ((mm = re.exec(src))) {
    const v = mm[1];
    if (mm[2].includes("'" + k + "'") && src.slice(mm.index, mm.index + 400).includes(v + ' in b')) return true;
  }
  // SETTINGS-SAVE-SIX (١ يناير ٢٠٢٧): المعالج بيجمّع المفاتيح في مصفوفتين ويتحقق بـ`k in b` جوه بلوك واحد.
  //   الكاشف القديم كان بيدوّر على الاسم جوّه `for (const k of [...])` أو حرفيًا في الشروط، فماكانش شايف الشكل ده.
  const _six = src.match(/const _pctKeys = \[([^\]]*)\][\s\S]{0,200}?const _amtKeys = \[([^\]]*)\][\s\S]{0,600}?k in b/);
  if (_six && new RegExp("\\b" + k + "\\b").test(_six[1] + _six[2])) return true;
  return false;
}
const unhandled = keys.filter((k) => !hasHandler(k) && !STEPUP_KEYS.includes(k));
const newOnes = unhandled.filter((k) => !KNOWN_MISSING.includes(k));
ok(newOnes.length === 0, 'كل مفتاح جديد في KNOWN ليه معالج حفظ', newOnes.join(' · '));
const fixed = KNOWN_MISSING.filter((k) => hasHandler(k));
ok(fixed.length === 0, 'مفاتيح اتصلحت لازم تتشال من KNOWN_MISSING', fixed.join(' · '));
ok(unhandled.length === KNOWN_MISSING.length, 'القايمة في server.js مطابقة للواقع', `${unhandled.length} مقابل ${KNOWN_MISSING.length}`);
ok(hasHandler('owner_gate_enforce'), 'owner_gate_enforce ليه معالج (الحادثة الأصلية)');
console.log(fail ? `\n${fail} فشل` : '\nكله نجح');
process.exit(fail ? 1 : 0);
