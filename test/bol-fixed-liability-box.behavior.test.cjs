'use strict';
// BOL-FIXED-LIABILITY-BOX — البوليصة تطبع نص مسؤولية واحد من الإعدادات، مش صندوق ثابت في الكود.
// المقاس: مخرَج الطباعة الحقيقي (bol.printHtml) لبوليصة كاملة البيانات.
// المطلوب: (١) الصندوق الثابت «قبل التوقيع — حدود مسؤولية ديزل» مش موجود في الورقة.
//          (٢) نص المسؤولية اللي بيتطبع هو نص الإعدادات (settings.bol_liability_text) بالحرف.
//          (٣) نص مسؤولية واحد بس — مش صندوق فوق وسطر تحت.
const H = require('./_evharness').boot('bolfixlib');
const B = require('../bol');
const D = require('../db');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

const LIAB = 'ديزل وسيط نقل بري وليست ناقلًا — نص المسؤولية المعتمد في الإعدادات رقم ١.';
D.setSetting('bol_liability_text', LIAB);

const SNAP = {
  parties: { shipper: { name: 'شركة الدلتا', tax: '100-200-300' }, receiver: { name: 'مصنع الإسكندرية' }, broker: { name: 'ديزل' }, operator: { name: 'ناقل معتمد' } },
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية', distance_km: 220, load_times: {}, unload_times: {} },
  cargo: { type: 'حديد', weight: '20 طن', declared_value: 500000 },
  truck: { plate: 'أ ب ج 1234', driver: { name: 'سواق تجريبي', license_no: 'LIC-778' }, ins_policy_no: 'POL-778' },
  money: { client_total: 25000, client_prevat: 21929.82, vat: 3070.18, vat_rate: 0.14 },
  delivery: {},
};
const OP = D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-26' }, 'qa-liab');
const b = B.issue({ opCode: OP, woCode: 'WO-LIAB', snapshot: SNAP, isTest: true }, 'qa-liab');
const row = B.get(b.id);
const html = String(B.printHtml(Object.assign({}, row), 'client', {}) || '');

ok(html.length > 500, 'الورقة اتولدت فعلًا (مخرَج طباعة حقيقي)', html.length);
ok(!/قبل التوقيع — حدود مسؤولية ديزل/.test(html), 'الصندوق الثابت «قبل التوقيع — حدود مسؤولية ديزل» مش على الورقة', (html.match(/قبل التوقيع[^<]{0,60}/) || [''])[0]);
ok(html.indexOf(LIAB) >= 0, 'نص المسؤولية المطبوع هو نص الإعدادات بالحرف', 'مش موجود في الورقة');
const capBlocks = (html.match(/class="cap"/g) || []).length;
ok(capBlocks <= 1, 'نص مسؤولية واحد على الورقة (مش صندوقين)', 'class="cap" ×' + capBlocks);

console.log('\nBOL-FIXED-LIABILITY-BOX: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
