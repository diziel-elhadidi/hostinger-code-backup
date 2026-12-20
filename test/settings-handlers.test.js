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
const KNOWN_MISSING = [
  'discount_cap', 'maint_intervals', 'equip_kinds', 'equip_check_days', 'account_password',
  'docs_gate_enforce', 'price_confirm_enforce', 'data_confirm_enforce', 'dead_email_domains', 'lists',
  'sos_escalate1_seconds', 'sos_escalate2_seconds', 'insure_policy_gate', 'pi_insurer', 'pi_policy_no', 'pi_exp',
  'custody_client_ack_mode', 'custody_client_ack_signer', 'custody_client_ack_gate', 'custody_client_ack_decided'
];
function hasHandler(k) {
  if (src.includes("'" + k + "' in b") || src.includes('"' + k + '" in b')) return true;
  const re = /for \(const k of \[([^\]]*)\]\)/g; let mm;
  while ((mm = re.exec(src))) {
    if (mm[1].includes("'" + k + "'") && src.slice(mm.index, mm.index + 400).includes('k in b')) return true;
  }
  return false;
}
const unhandled = keys.filter((k) => !hasHandler(k));
const newOnes = unhandled.filter((k) => !KNOWN_MISSING.includes(k));
ok(newOnes.length === 0, 'كل مفتاح جديد في KNOWN ليه معالج حفظ', newOnes.join(' · '));
const fixed = KNOWN_MISSING.filter((k) => hasHandler(k));
ok(fixed.length === 0, 'مفاتيح اتصلحت لازم تتشال من KNOWN_MISSING', fixed.join(' · '));
ok(unhandled.length === KNOWN_MISSING.length, 'عدد المفاتيح بلا معالج زي المسجّل بالظبط', `${unhandled.length} مقابل ${KNOWN_MISSING.length}`);
ok(hasHandler('owner_gate_enforce'), 'owner_gate_enforce ليه معالج (الحادثة الأصلية)');
console.log(fail ? `\n${fail} فشل` : '\nكله نجح');
process.exit(fail ? 1 : 0);
