'use strict';
// ============================================================================
// test/heavy-haul-oversize.test.js — بند HEAVY-HAUL-OVERSIZE «إدارة النقل الثقيل والأوزان الاستثنائية»
//   بيثبت على موديول heavyhaul.js الحقيقي (اللي السيرفر بيركّبه على /api/heavy):
//   تقييم الحمولة (وزن/عرض/ارتفاع/طول) مقابل حدود الإعدادات · التصريح المطلوب ·
//   نسبة الزيادة · دورة حياة التصريح (مطلوب → صادر) · وإجمالي التكاليف.
// التشغيل: node test/heavy-haul-oversize.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const throws = (fn, re, l) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!re || re.test(e.message)), l, e && e.message); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
let settings = {};
const HH = require('../heavyhaul').setDb({ db, now: () => '2026-12-31T10:00:00Z', audit: () => { }, getSettings: () => settings });

// ١) حمولة عادية
const a1 = HH.assess({ truck: { capacity: 30 }, weight: 25, width: 2.4, height: 3.2, length: 12 });
eq(a1.flags.length, 0, 'حمولة ٢٥ طن على شاحنة ٣٠ طن بأبعاد نظامية = مفيش تجاوز');
eq(a1.need_permit, false, 'ومحتاجةش تصريح');
eq(a1.extra_pct, 0, 'ومفيش زيادة سعر');

// ٢) وزن استثنائي
const a2 = HH.assess({ truck: { capacity: 30 }, weight: 38 });
eq(a2.overweight, true, '٣٨ طن على شاحنة ٣٠ طن = وزن استثنائي');
eq(a2.need_permit, true, 'وبيحتاج تصريح');
ok(/وزن استثنائي/.test(a2.summary), 'والملخص بيقول السبب', a2.summary);
eq(a2.extra_pct, HH.DEFAULTS.extra_pct, 'والزيادة الافتراضية ١٥٪');

// ٣) أبعاد استثنائية
const a3 = HH.assess({ width: 3.1, height: 4.4, length: 22 });
eq(a3.flags.map(f => f.code).join(','), 'OVERWIDTH,OVERHEIGHT,OVERLENGTH', 'عرض/ارتفاع/طول فوق الحدود = ٣ أعلام');
eq(a3.oversize, true, 'حجم استثنائي');
ok(a3.kinds.join(',') === 'حجم', 'نوع التصريح «حجم»', a3.kinds);

// ٤) الحدود بتتقرا من الإعدادات
settings = { heavy_max_width_m: '3.0', heavy_extra_pct: '25' };
const a4 = HH.assess({ width: 2.9 });
eq(a4.flags.length, 0, 'لما حد العرض في الإعدادات ٣٫٠م، عرض ٢٫٩م بيعدي');
const a5 = HH.assess({ width: 3.4 });
eq(a5.extra_pct, 25, 'والزيادة بقت ٢٥٪ من الإعدادات');
settings = {};

// ٥) دورة حياة التصريح
throws(() => HH.openPermit({ authority: 'إدارة المرور' }, { username: 'ops1' }), /النقلة مطلوبة/, 'تصريح من غير نقلة بيترفض');
throws(() => HH.openPermit({ operation: 'OP-9', kind: 'لون' }, { username: 'ops1' }), /نوع التصريح/, 'نوع تصريح غلط بيترفض');
const p1 = HH.openPermit({ operation: 'OP-2026-900', kind: 'وزن', authority: 'إدارة المرور', cost: 1500 }, { username: 'ops1' });
eq(p1.status, 'مطلوب', 'التصريح بيبدأ «مطلوب»');
throws(() => HH.setPermitStatus(p1.id, 'صادر', '', { username: 'ops1' }), /رقم التصريح/, '«صادر» من غير رقم تصريح بيترفض');
const p1b = HH.openPermit({ operation: 'OP-2026-900', kind: 'وزن', authority: 'إدارة المرور', permit_no: 'PRM-900', cost: 0 }, { username: 'ops1' });
const p2 = HH.setPermitStatus(p1b.id, 'صادر', 'اتسلم من الإدارة', { username: 'ops1' });
eq(p2.status, 'صادر', 'برقم تصريح بيتسجل «صادر»');
const p3 = HH.openPermit({ operation: 'OP-2026-900', kind: 'حجم', authority: 'إدارة المرور', permit_no: 'PRM-77', cost: 900 }, { username: 'ops1' });
const lst = HH.listPermits({ op: 'OP-2026-900' });
eq(lst.count, 3, 'النقلة عليها ٣ تصاريح (وزن مطلوب + وزن صادر + حجم)');
eq(lst.cost_total, 2400, 'إجمالي تكاليف التصاريح ٢٤٠٠');
const p4 = HH.setPermitStatus(p3.id, 'مرفوض', 'الأبعاد مش مطابقة', { username: 'ops1' });
eq(p4.status, 'مرفوض', 'الرفض بيتسجل');
throws(() => HH.setPermitStatus(p3.id, 'صادر', '', { username: 'ops1' }), /مقفول/, 'مفيش تغيير بعد الرفض');

// ٦) الراوت والأدوار
function ctx(role, method, p) {
  const out = { status: 0, body: null };
  return {
    out, req: { url: '/api/heavy/limits', headers: {} }, res: {}, p, method, u: { role, username: role + '1' },
    send: (res, code, body) => { out.status = code; out.body = body; }, readBody: async () => ({ weight: 40, truck: { capacity: 30 } }),
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const c1 = ctx('operations', 'GET', ['heavy', 'limits']);
  ok(await HH.route(c1) === true && c1.out.status === 200 && c1.out.body.max_width_m > 0, 'التشغيل بيقرا الحدود من الراوت', c1.out.status);
  const c2 = ctx('sales', 'POST', ['heavy', 'assess']);
  ok(await HH.route(c2) === true && c2.out.body.need_permit === true, 'السيلز بيقيّم الحمولة قبل التسعير', c2.out.body && c2.out.body.summary);
  const c3 = ctx('sales', 'POST', ['heavy', 'permits']);
  let denied = null; try { await HH.route(c3); } catch (e) { denied = e; }
  ok(!!denied && denied.status === 403, 'والسيلز ما يفتحش تصريح (٤٠٣)', denied && denied.message);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
