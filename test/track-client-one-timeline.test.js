'use strict';
// test/track-client-one-timeline.test.js — UJ-TRACK-CLIENT-ONE-TIMELINE
// خط زمني واحد للعميل: الطلب · مراجعة ديزل · السعر والعرض · الإسناد · التحميل · التسليم · القفل.
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const T = require(path.join(ROOT, 'public', 'track-client.js'));
ok(!!T && typeof T.render === 'function', 'موديول الخط الزمني موجود', !!T && typeof T.render);
ok(Array.isArray(T.STAGES) && T.STAGES.length === 7, 'سبع مراحل معرّفة', T.STAGES && T.STAGES.length);
const data = { code: 'OF-1001', status: 'جاري التنفيذ', current: 'load', stages: [
  { key: 'created', at: '2026-12-24T09:00:00Z' }, { key: 'review', at: '2026-12-24T09:30:00Z' },
  { key: 'quote', at: '2026-12-24T11:00:00Z', note: 'اتفقنا على ٢٥٠٠٠' }, { key: 'assign', at: '2026-12-24T15:00:00Z' },
] };
const h = T.render(data);
const order = T.STAGES.map((s) => h.indexOf(s.label));
ok(order.every((v, i) => v > -1 && (i === 0 || v > order[i - 1])), 'المراحل ظاهرة بالترتيب الصح', order);
ok((h.match(/class="st done"/g) || []).length === 4, '٤ مراحل خلصت', (h.match(/class="st done"/g) || []).length);
ok((h.match(/class="st current"/g) || []).length === 1 && /دلوقتي/.test(h), 'ومرحلة واحدة «دلوقتي»', null);
ok(/OF-1001/.test(h) && /جاري التنفيذ/.test(h), 'كود الطلب وحالته فوق', null);
ok(/اتفقنا على ٢٥٠٠٠/.test(h), 'ملاحظة المرحلة ظاهرة', null);
ok(/[\d\u0660-\u0669]{1,2}\/[\d\u0660-\u0669]{1,2}/.test(h.replace(/\u200f/g, '')), 'الوقت مكتوب بالتاريخ والوقت', null);
ok(/4 من 7/.test(h), 'عدّاد المراحل المكتملة', h.slice(0, 200));
const empty = T.render({ code: 'OF-2', stages: [] });
ok((empty.match(/class="st todo"/g) || []).length === 7, 'طلب جديد: كل المراحل «لسه»', (empty.match(/class="st todo"/g) || []).length);
const xss = T.render({ code: '<script>x</script>', stages: [{ key: 'created', at: '2026-12-24T09:00:00Z', note: '<img onerror=1>' }] });
ok(!/<script>/.test(xss) && !/<img/.test(xss), 'المدخلات مهرَّبة (مفيش HTML من البيانات)', null);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
