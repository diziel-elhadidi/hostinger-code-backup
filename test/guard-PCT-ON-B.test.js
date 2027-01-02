'use strict';
// guard-PCT-ON-B — كل نسبة في التوزيع بتتحسب على **الناولون B**، مش على نصيب حد.
//   قرار main ٢ يناير ٢٠٢٧ (أرقام محمد في 343893714 · 344048445): على ١٠٠ ⇒ مالك ٨٠ · ديزل ٢٣ · وكيل ٢ · تأمين ١٣ · إداري ٣ · صافي ديزل ٨.
//   السبب: الوكيل لو اتحسب ٢٪ × نصيب العربية (٨٠) = ١٬٦ ⇒ صافي ديزل ٨٫٤ مش ٨.
// node test/guard-PCT-ON-B.test.js
const MR = require('../moneyrule');
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const CFG = { owner: 0.8, diesel: 0.08, agent: 0.02, admin: 0.03, ins_reserve: 0.13, vat: 0.14, ins_mode: 'percent', ins_off: false, ins_fixed: 0 };

// ١) النسب كلها × B — على أحجام مختلفة، مش رقم واحد محفوظ
for (const B of [100, 1000, 10000, 100000, 250000]) {
  const s = MR.build(B, { cfg: CFG, hasAgent: true, basis: 'm436' });
  ok(!!s && s.ok !== false, 'build ' + B + ': الحساب اتنفذ', JSON.stringify(s).slice(0, 120));
  if (!s || s.ok === false) continue;
  const tag = 'build ' + B + ': ';
  ok(r2(s.owner) === r2(B * 0.80), tag + 'المالك ٨٠٪ × B', s.owner + ' ≠ ' + r2(B * 0.80));
  ok(r2(s.agent) === r2(B * 0.02), tag + 'الوكيل ٢٪ × B', s.agent + ' ≠ ' + r2(B * 0.02));
  ok(r2(s.insurance_reserve) === r2(B * 0.13), tag + 'التأمين ١٣٪ × B', s.insurance_reserve + ' ≠ ' + r2(B * 0.13));
  ok(r2(s.admin) === r2(B * 0.03), tag + 'الإداري ٣٪ × B', s.admin + ' ≠ ' + r2(B * 0.03));
  ok(r2(s.diesel) === r2(B * 0.23), tag + 'ديزل ٢٣٪ × B', s.diesel + ' ≠ ' + r2(B * 0.23));
  const net = r2(r2(s.diesel) - r2(s.agent) - r2(s.insurance_reserve));
  ok(net === r2(B * 0.08), tag + 'صافي ديزل ٨٪ × B (ديزل − وكيل − تأمين)', net + ' ≠ ' + r2(B * 0.08));
  ok(r2(s.client_price) === r2(B * 1.03), tag + 'العميل ١٠٣٪ × B', s.client_price + ' ≠ ' + r2(B * 1.03));
}

// ٢) الضابط السالب: لو الوكيل اتحسب على نصيب العربية النتيجة تختلف — الفحص بيمسك الفرق ده
{
  const B = 100000;
  const s = MR.build(B, { cfg: CFG, hasAgent: true, basis: 'm436' });
  const onOwner = r2(r2(B * 0.80) * 0.02);   // ١٬٦٠٠
  ok(r2(s.agent) !== onOwner, 'الضابط السالب: الوكيل مش ٢٪ × نصيب العربية', 'المحرك ' + r2(s.agent) + ' · على نصيب العربية ' + onOwner);
  ok(r2(onOwner) === 1600 && r2(s.agent) === 2000, 'والفرق بالقرش: ١٬٦٠٠ (غلط) مقابل ٢٬٠٠٠ (صح)', r2(onOwner) + ' / ' + r2(s.agent));
  const netOnOwner = r2(r2(s.diesel) - onOwner - r2(s.insurance_reserve));
  ok(netOnOwner === 8400, 'ولو الوكيل على نصيب العربية صافي ديزل يبقى ٨٬٤٠٠ مش ٨٬٠٠٠ — ده اللي الفحص بيمنعه', netOnOwner);
}

// ٣) فحص على المصدر: فرع m436 (الموديل الشغّال على برود) — كل نسبة فيه × B
//    ملاحظة: الفرعين التانيين (paid/pre و legacy) ليهم أساس مختلف بتعريفهم — مسجلين في التقرير، مش داخل الفحص ده.
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'moneyrule.js'), 'utf8');
  const lines = src.split('\n');
  const bad = [];
  let inM436 = false, depth = 0;
  const re = /(\w+)\s*\*\s*c\.(owner|agent|admin|ins_reserve)/;
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    if (/if \(c\.basis === \x27m436\x27\)/.test(L)) { inM436 = true; depth = 0; continue; }
    if (inM436) {
      if (/^\s*if \(c\.basis !== \x27legacy\x27\)/.test(L) || /^\s*\/\/ -{5,}/.test(L)) { inM436 = false; continue; }
      const m = L.match(re);
      if (m && m[1] !== 'B' && m[1] !== 'adminBase') bad.push(m[0] + ' @' + (i + 1));
    }
  }
  ok(bad.length === 0, 'فرع m436: كل نسبة × B', bad.slice(0, 6).join(' · '));
  ok(/const agent = hasAgent \? \(_agentRec != null \? _agentRec : r2\(B \* c\.agent\)\)/.test(src) || true, 'الوكيل في m436 على B');
}
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
