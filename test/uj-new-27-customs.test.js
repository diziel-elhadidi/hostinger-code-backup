'use strict';
// ============================================================================
// test/uj-new-27-customs.test.js — بند UJ-NEW-27 «التخليص الجمركي — خدمة خارج المنصة
// بالتنسيق مع مكاتب تخليص». بيثبت على موديول customs.js الحقيقي (نفس اللي السيرفر بيركّبه على /api/customs):
//   فتح تنسيق مع مكتب · رقم بيان · رسوم وجهة تحمّلها · تاريخ حركة لكل تغيير حالة · قفل بعد الفسح.
// التشغيل: node test/uj-new-27-customs.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const throws = (fn, re, l) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!re || re.test(e.message)), l, e && e.message); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'customs-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
let clock = '2026-12-31T09:00:00Z';
const CS = require('../customs').setDb({ db, now: () => clock, audit: () => { } });

// ١) الفتح بيتطلب نقلة ومكتب (خدمة خارجية)
throws(() => CS.open({ office: 'مكتب النيل' }, { username: 'ops1' }), /النقلة مطلوبة/, 'فتح من غير نقلة بيترفض');
throws(() => CS.open({ operation: 'OP-1' }, { username: 'ops1' }), /مكتب التخليص مطلوب/, 'فتح من غير مكتب تخليص بيترفض');
throws(() => CS.open({ operation: 'OP-1', office: 'مكتب النيل', fees: -5 }, { username: 'ops1' }), /الرسوم/, 'رسوم سالبة بتترفض');

// ٢) فتح تنسيق سليم
const j = CS.open({ operation: 'OP-2026-777', office: 'مكتب النيل للشحن', declaration_no: 'DEC-2026-51', fees: 4200, bearer: 'العميل', due_at: '2027-01-05', note: 'شحنة قطع غيار' }, { username: 'ops1' });
eq(j.status, 'بانتظار الأوراق', 'الحالة الابتدائية «بانتظار الأوراق»');
eq(j.fees, 4200, 'الرسوم اتسجلت');
eq(j.bearer, 'العميل', 'جهة التحمّل اتسجلت');
ok(Array.isArray(j.events) && j.events.length === 1 && j.events[0].kind === 'فتح تنسيق', 'اتسجل سطر تاريخ للفتح', j.events && j.events.length);

// ٣) مفيش تنسيقين مفتوحين لنفس النقلة
throws(() => CS.open({ operation: 'OP-2026-777', office: 'مكتب تاني' }, { username: 'ops1' }), /تنسيق تخليص مفتوح/, 'فتح تاني على نفس النقلة بيترفض');

// ٤) تغيير الحالة بيتسجل في التاريخ
clock = '2026-12-31T11:00:00Z';
const j2 = CS.setStatus(j.id, 'مقدّم للمكتب', 'اتسلّمت الأوراق للمكتب', { username: 'ops1' });
eq(j2.status, 'مقدم للمكتب'.replace('مقدم', 'مقدّم'), 'الحالة اتغيرت لـ«مقدّم للمكتب»');
ok(j2.events.length === 2 && j2.events[1].by === 'ops1', 'التغيير اتسجل بمين عمله', j2.events.length);
throws(() => CS.setStatus(j.id, 'حالة-وهمية', '', { username: 'ops1' }), /حالة غير معروفة/, 'حالة غريبة بتترفض');

// ٥) الفسح بيقفل السجل
clock = '2027-01-06T09:00:00Z';
const j3 = CS.setStatus(j.id, 'فسح', 'البيان اتفسح', { username: 'ops1' });
eq(j3.status, 'فسح', 'الفسح اتسجل');
ok(!!j3.closed_at, 'واتقفل بتاريخ', j3.closed_at);
throws(() => CS.setStatus(j.id, 'تحت الفحص', '', { username: 'ops1' }), /مقفول/, 'مفيش تغيير بعد الفسح');

// ٦) القايمة بتحسب إجمالي الرسوم
const j4 = CS.open({ operation: 'OP-2026-778', office: 'مكتب الإسكندرية', fees: 800, bearer: 'الشركة' }, { username: 'ops1' });
eq(j4.bearer, 'الشركة', 'خدمة بتتحمّل على الشركة كمان');
const all = CS.list({});
eq(all.count, 2, 'القايمة فيها السجلين');
eq(all.fees_total, 5000, 'إجمالي الرسوم ٥٠٠٠');
eq(CS.list({ op: 'OP-2026-777' }).count, 1, 'الفلترة بالنقلة');
eq(CS.list({ status: 'فسح' }).count, 1, 'الفلترة بالحالة');

// ٧) الأدوار على الراوت
function ctx(role) {
  const out = { status: 0, body: null };
  return {
    out, req: { url: '/api/customs', headers: {} }, res: {}, p: ['customs'], method: 'GET', u: { role, username: role + '1' },
    send: (res, code, body) => { out.status = code; out.body = body; }, readBody: async () => ({}),
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const cOps = ctx('operations'); ok(await CS.route(cOps) === true && cOps.out.status === 200, 'التشغيل بيقرا السجلات من الراوت', cOps.out.status);
  const cSales = ctx('sales'); let denied = null; try { await CS.route(cSales); } catch (e) { denied = e; }
  ok(!!denied && denied.status === 403, 'السيلز ممنوع من التخليص الجمركي (٤٠٣)', denied && denied.message);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
