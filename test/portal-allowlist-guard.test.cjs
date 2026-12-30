'use strict';
// test/portal-allowlist-guard.test.cjs — قايمة سماح البوابة: الحقول الجديدة مقبولة، والممنوعة لسه ممنوعة.
// 2026-12-22: UJ-CLIENT-06 (deliver_by) وUJ-ORDER-04 (customs_bearer) اتبنوا، وUJ-PORTAL-FIELDS-02 قفلهم.
// التست ده بيثبت إن الحقلين رجعوا للقايمة، وإن الحقول الممنوعة (سعر/مسافة/نسبة/أيام سماح) لسه بره.
const fs = require('node:fs');
const path = require('node:path');
const PT = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let f = 0;
const ok = (cond, name, extra) => { console.log((cond ? 'ok ' : 'x  ') + name + (cond ? '' : ' :: ' + JSON.stringify(extra))); if (!cond) f++; };
function portalSet(src, name) {
  const i = src.indexOf('const ' + name + ' = new Set([');
  if (i < 0) return null;
  const j = src.indexOf(']);', i);
  if (j < 0) return null;
  return new Set((src.slice(i, j).match(/'[^']+'/g) || []).map((s) => s.slice(1, -1)));
}
const C = portalSet(PT, 'PORTAL_FIELDS_CREATE');
const E = portalSet(PT, 'PORTAL_FIELDS_EDIT');
const ALL = portalSet(PT, 'PORTAL_ALLOW');
ok(!!C && !!E && !!ALL, 'القوايم التلاتة موجودة في portal.js');
for (const k of ['deliver_by', 'customs_bearer']) {
  ok(!!C && C.has(k), 'الإنشاء بيقبل ' + k);
  ok(!!E && E.has(k), 'التعديل بيقبل ' + k);
  ok(/\.\.\.PORTAL_FIELDS_CREATE/.test(PT) && /\.\.\.PORTAL_FIELDS_EDIT/.test(PT), 'قايمة السماح النهائية بتضم القايمتين (' + k + ')');
}
for (const k of ['price', 'distance_km', 'distance', 'grace_days', 'capacity', 'internal_note', 'cost']) {
  ok(!(C && C.has(k)) && !(E && E.has(k)) && !(ALL && ALL.has(k)), 'الممنوع لسه ممنوع: ' + k);
}
console.log('\n' + (f ? f + ' ✗' : '0 ✗ — ALL OK'));
process.exit(f ? 1 : 0);
