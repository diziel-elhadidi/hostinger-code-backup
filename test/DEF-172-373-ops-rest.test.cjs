'use strict';
// ============================================================================
// test/DEF-172-373-ops-rest.test.cjs — باقي «إدارة التشغيل» (٣١ ديسمبر ٢٠٢٦)
//   اللي كوده موجود: 172 رادار · 180 تقييم متبادل · 187 تحذيرات النقلات · 190 تتبع عام
//   191 عطلة · 195 مشاكل الرحلة · 206 قرار ٩٠٧ · 208 خطة نقل · 209 ربط الطلب بالخطة
//   216 مؤشر أسعار · 227 رد هاتفي · 244 أنواع البضاعة · 249 مش من بنود المنع
//   252 مين بيشوف النسبة · 261 عجز · 263 رقم GPS
//   والناقص بيتطبع بالاسم.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('ops-rest');
const SRC = (f) => { try { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); } catch (e) { return ''; } };
const has = (f) => fs.existsSync(path.join(__dirname, '..', f));

(async () => {
  H.ok(has('radar.js'), 'DEF-172: الرادار موديول مستقل (radar.js)', 'radar');
  H.ok(/twoway|two_way/i.test(SRC('meta.js') + SRC('rating.js')), 'DEF-180: التقييم المتبادل (السواق بيقيّم العميل والعكس)', 'twoway');
  H.ok(has('incidentscen.js') && /incident_alerts/.test(SRC('incidentscen.js')), 'DEF-187: تحذيرات النقلات متسجلة (incident_alerts في incidentscen.js)', 'alerts');
  H.ok(has('pubtrack.js'), 'DEF-190: التتبع العام (pubtrack.js) موديول مستقل', 'pubtrack');
  H.ok(has('dwell.js') && /dwell/.test(SRC('compute.js')), 'DEF-191: العطلة بنظام واحد (dwell.js + compute)', 'dwell');
  H.ok(has('tripproblems.js'), 'DEF-195: مشاكل الرحلة والمتأخرات (tripproblems.js)', 'problems');
  H.ok(/DECREE_907/.test(SRC('axleload.js')) && /٣٥ ج\/طن/.test(SRC('axleload.js')), 'DEF-206: شرائح قرار ٩٠٧ (٣٥ · ٥٠ · ١٠٠ ج/طن) مش رقم ثابت', 'decree');
  H.ok(/transport_plan/.test(SRC('meta.js')) || has('transportplans.js'), 'DEF-208: خطة النقل كيان (transportplans.js/meta)', 'plan');
  H.ok(/transport_plan_uses/.test(SRC('transportplans.js')), 'DEF-209: كل طلب مسجل تحت خطته (transport_plan_uses)', 'uses');
  H.ok(has('routeindex.js'), 'DEF-216: مؤشر أسعار الخطوط (routeindex.js)', 'routeindex');
  H.ok(/quote_calls|رد هاتفي/.test(SRC('quotes.js')), 'DEF-227: تسجيل الرد الهاتفي في العروض', 'calls');
  H.ok(/cargo_types/.test(SRC('meta.js')), 'DEF-244: أنواع البضاعة (cargo_types)', 'cargo');
  H.ok(has('closedocs.js'), 'DEF-249: تمييز اللي مش من بنود المنع (closedocs.js)', 'closedocs');
  H.ok(/docscore/.test(SRC('docscore.js')) && /clientView|من بيشوف|مين بيشوف/.test(SRC('docscore.js')), 'DEF-252: مين بيشوف نسبة التوثيق (docscore.clientView)', 'view');
  H.ok(/shortages/.test(SRC('claims.js')), 'DEF-261: بلاغ العجز (claims.shortages)', 'shortage');
  H.ok(/gps_no/.test(SRC('meta.js')) && /GPS-NUMBER-BY-OPS/.test(SRC('meta.js')), 'DEF-263: رقم GPS بيتعدّل من المكتب بسبب مكتوب + تدقيق', 'gps');

  // ---------- ناقص بالاسم ----------
  const gaps = [];
  if (!/reorder|اطلب نفس النقلة|order_again/i.test(SRC('portal.js') + SRC('public/app.js'))) gaps.push('DEF-182 — «اطلب نفس النقلة تاني» بضغطة');
  if (!/UJ-NOTIF-11\.2|حدود كل حالة/i.test(SRC('notify.js'))) gaps.push('DEF-186 — حدود كل حالة تحذير (٤ حالات) وأثرها');
  if (!/fleet_status|حالات العربيات/.test(SRC('server.js'))) gaps.push('DEF-193 — شاشة متابعة العربيات بسبع حالات وعدادات');
  if (!/journey|مسار الرحلة الكامل/.test(SRC('compute.js') + SRC('server.js'))) gaps.push('DEF-194 — مسار الرحلة الكامل بكل الأطراف');
  if (!/تخليص/.test(SRC('meta.js') + SRC('portal.js'))) gaps.push('DEF-215 — التخليص الجمركي كخدمة');
  if (!/قايمة سواقين بديلة|alternatives|بديل/.test(SRC('compute.js') + SRC('server.js'))) gaps.push('DEF-236 — قائمة سواقين وشاحنات بديلة');
  if (!/عقد ورشة/.test(SRC('server.js') + SRC('meta.js'))) gaps.push('DEF-237 — عقد ورشة وونش');
  if (!/محامي على الخط/.test(SRC('server.js'))) gaps.push('DEF-238 — محامي على الخط');
  if (!/محضر|report_template/.test(SRC('documents.js'))) gaps.push('DEF-239 — نموذج محضر وبلاغ جاهز للطباعة');
  gaps.forEach((g) => console.log('ناقص: ' + g));

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
