'use strict';
// ============================================================================
// RADAR-RADIUS-SETTINGS — العميل يختار نطاق البحث من الإعدادات
//   العيب: القايمة كانت ثابتة في الكود ومش بتوصل للشاشة أصلًا (رد الرادار مكانش فيه radii).
//   التيست: رد /api/radar/client بيطلّع القايمة من settings.radar_radii،
//   وبيستبعد القيم الغلط، ولو الإعداد نفسه غلط بيرجع الافتراضي.
//   الأب: 6e56fc0e · الإصلاح: 433c228a
// ============================================================================
const H = require('./_evharness').boot('radar-radius');
const CODE = 'RADAR-RADIUS-SETTINGS';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const D = require('../db');
  const R = require('../radar');
  H.ins('parties', { code: 'CL-RD', name: 'عميل الرادار', type: 'عميل مباشر', tax_class: 'شركة', approval: 'معتمد', status: 'نشط' });
  const callRadar = async (qs) => {
    let out = null;
    const ctx = { req: { url: '/api/radar/client?' + qs }, res: {}, p: ['radar', 'client'], method: 'GET', u: { role: 'portal', party: 'CL-RD' },
      send: (res, code, b) => { out = { status: code, body: b }; return true; }, readBody: async () => null, bad: (m) => { throw new Error(m); }, forbid: (m) => { throw new Error(m); } };
    const handled = await R.route(ctx);
    return { handled, out };
  };

  const a = await callRadar('lat=30.04&lng=31.23&type=' + encodeURIComponent('قلاب'));
  ok(a.handled === true && a.out && a.out.status === 200, 'رد الرادار للعميل شغال', a.out && a.out.status);
  ok(Array.isArray(a.out && a.out.body && a.out.body.radii) && a.out.body.radii.length > 0, 'الرد فيه قايمة أنصاف أقطار للعميل', a.out && a.out.body && JSON.stringify(a.out.body.radii));

  D.setSetting('radar_radii', ['10', '50', 'مصر كل', '9999'], 'test');
  const b = await callRadar('lat=30.04&lng=31.23&type=' + encodeURIComponent('قلاب'));
  ok(JSON.stringify(b.out && b.out.body && b.out.body.radii) === JSON.stringify([10, 50, 'مصر كل']), 'القايمة بقت من الإعدادات والقيم الغلط اتشالت', b.out && b.out.body && JSON.stringify(b.out.body.radii));

  D.setSetting('radar_radii', 'كلام غلط', 'test');
  const c = await callRadar('lat=30.04&lng=31.23&type=' + encodeURIComponent('قلاب'));
  ok(Array.isArray(c.out && c.out.body && c.out.body.radii) && c.out.body.radii.length === 4, 'إعداد غلط ⇒ القايمة الافتراضية (٤)', c.out && c.out.body && JSON.stringify(c.out.body.radii));

  H.done(null, { pass, fail });
})();
