'use strict';
// test/HEAVY-HAUL-OVERSIZE.test.js — بريف ١٧ · النقل الثقيل والأوزان الاستثنائية (٣٠ ديسمبر ٢٠٢٦)
//   من غير شبكة: حد الوزن بيتحقن، وقاعدة البيانات stub. المعامل صفر افتراضيًا والسعر مايتغيّرش.
//   node test/HEAVY-HAUL-OVERSIZE.test.js
const O = require('../oversize');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

function fakeDb() {
  const rows = new Map();
  return {
    _rows: rows,
    exec() { return true; },
    prepare(sql) {
      const s = sql.replace(/\s+/g, ' ').trim();
      return {
        run(...a) { rows.set(String(a[0]), { operation: String(a[0]), status: a[1], no: a[2], valid_to: a[3], docs: a[4], at: a[5], by: a[6] }); return { changes: 1 }; },
        get(...a) { return rows.get(String(a[0])) || undefined; },
        all() { return Array.from(rows.values()); }
      };
    }
  };
}

const TRUCK = { code: 'TR-BIG', payload_tons: 30 };

// ١) العرض: ٣٫٢ م ضخم
{
  const r = O.classify({ width_m: 3.2, height_m: 3.5, length_m: 15 }, 20, TRUCK);
  ok(r.oversize === true, '١) عرض ٣٫٢ م = ضخم');
  ok(r.reasons.includes('عرض'), '٢) السبب مكتوب «عرض»', r.reasons);
  ok(r.needs_permit === true, '٣) الضخم بيطلب تصريح');
}
// ٢) نقلة عادية: مفيش ضخم ولا تصريح
{
  const r = O.classify({ width_m: 2.4, height_m: 3.6, length_m: 16 }, 20, TRUCK);
  eq(r.oversize, false, '٤) نقلة عادية مش ضخمة');
  eq(r.needs_permit, false, '٥) ومابتطلبش تصريح');
  eq(r.reasons.length, 0, '٦) مفيش أسباب');
}
// ٣) الارتفاع والطول والوزن
{
  ok(O.classify({ height_m: 4.2 }, 10, TRUCK).reasons.includes('ارتفاع'), '٧) ارتفاع ٤٫٢ م = ضخم');
  ok(O.classify({ length_m: 20 }, 10, TRUCK).reasons.includes('طول'), '٨) طول ٢٠ م = ضخم');
  const w = O.classify({ width_m: 2.4 }, 35, TRUCK);
  ok(w.reasons.includes('وزن'), '٩) وزن فوق حد العربية = ضخم', w);
  eq(w.weight_limit, 30, '١٠) حد الوزن جاي من العربية (٣٠ طن)');
  const multi = O.classify({ width_m: 3.2, height_m: 4.5 }, 40, TRUCK);
  ok(multi.reasons.length === 3, '١١) أكتر من سبب بيتسجلوا كلهم', multi.reasons);
}
// ٤) الإعدادات بتحكم الحدود
{
  const r = O.classify({ width_m: 2.8 }, 10, TRUCK, { settings: { oversize: { width_m: 3.0 } } });
  eq(r.oversize, false, '١٢) حد العرض من الإعدادات (٣ م): ٢٫٨ مش ضخم');
  const r2 = O.classify({ width_m: 2.8 }, 10, TRUCK, { settings: { oversize: JSON.stringify({ width_m: 2.6 }) } });
  eq(r2.oversize, true, '١٣) الإعدادات ممكن تيجي نص JSON');
}
// ٥) المعامل: صفر افتراضيًا والسعر ثابت
{
  eq(O.multiplier({}), 1, '١٤) المعامل افتراضيًا ١ (صفر ٪) — السعر مايتغيّرش');
  eq(O.multiplier({ oversize: { price_pct: 10 } }), 1.1, '١٥) نسبة ١٠٪ ⇒ معامل ١٫١ من الإعدادات');
  eq(O.multiplier({ oversize: { price_pct: 0 } }), 1, '١٦) نسبة صفر ⇒ معامل ١');
}
// ٦) التصريح: مطلوب → صادر
{
  const db = fakeDb();
  eq(O.permitOf('OP-1', { db }).status, 'مطلوب', '١٧) نقلة من غير صف = تصريح «مطلوب»');
  const p = O.setPermit('OP-1', 'صادر', { username: 'ops1' }, { db, now: '2026-12-30T10:00:00Z', body: { no: 'PRM-77', valid_to: '2027-01-31' } });
  eq(p.status, 'صادر', '١٨) التصريح اتسجل «صادر»');
  eq(p.by, 'ops1', '١٩) مين سجّله مسجل');
  let threw = null;
  try { O.setPermit('OP-1', 'حالة غريبة', { username: 'x' }, { db }); } catch (e) { threw = e; }
  ok(!!threw && threw.status === 400, '٢٠) حالة تصريح غير معروفة = ٤٠٠', threw && threw.message);
}
// ٧) الحارس: تحذير مش منع
{
  const db = fakeDb();
  const g = O.guardLoad({ code: 'OP-BIG', width_m: 3.2, tons: 20, truck: 'TR-BIG' }, { db, settings: {} });
  ok(g.oversize && g.warn === true, '٢١) ضخمة من غير تصريح = تحذير على الشاشة');
  ok(/تصريح/.test(g.message || ''), '٢٢) الرسالة بتقول ناقص تصريح', g.message);
  O.setPermit('OP-BIG', 'صادر', { username: 'ops1' }, { db });
  const g2 = O.guardLoad({ code: 'OP-BIG', width_m: 3.2, tons: 20, truck: 'TR-BIG' }, { db, settings: {} });
  eq(g2.warn, false, '٢٣) بتصريح صادر مفيش تحذير');
  const g3 = O.guardLoad({ code: 'OP-NORMAL', width_m: 2.4, tons: 20, truck: 'TR-BIG' }, { db, settings: {} });
  ok(g3.oversize === false && g3.warn === false, '٢٤) نقلة عادية: مفيش تصنيف ولا تحذير ولا تصريح');
}
// ٨) مفيش رقم وزن جديد في الملف
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'oversize.js'), 'utf8');
  ok(/require\('\.\/axleload'\)/.test(src), '٢٥) حد الوزن بييجي من axleload', 'oversize.js');
  eq(O.weightLimitOf(null), 0, '٢٦) عربية مش موجودة = صفر (مش تخمين)');
}

// ٩) قرار محمد ٣٠ ديسمبر: المعامل = ١ والتسعير استرشادي
{
  eq(O.DEFAULTS.price_multiplier, 1, '٣٠) المعامل الافتراضي ١ في الافتراضيات');
  eq(O.multiplier({}), 1, '٣١) من غير إعدادات: المعامل ١');
  eq(O.multiplier({ oversize: { multiplier: 1.15 } }), 1.15, '٣٢) معامل صريح من الإعدادات بيتطبق');
  const c = O.classify({ width_m: 3.2 }, 20, TRUCK);
  ok(c.indicative === true && c.price_multiplier === 1, '٣٣) التسعير استرشادي والمعامل ١ على نقلة ضخمة', { ind: c.indicative, m: c.price_multiplier });
  eq(O.indicative(), true, '٣٤) البند استرشادي دايمًا');
}
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
