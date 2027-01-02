'use strict';
// test/permissions-docs.test.js
// PERM-DOCS (أمر main، ١ يناير ٢٠٢٧): قسم توثيق جوه النظام — جدول بكل دور وصلاحياته،
// داخلي وخارجي، عربي وإنجليزي، وأرقام من القاعدة بس.
//
// القاعدة اللي التيست بيحرسها: **الخارجي ما يقولش أكتر من اللي الداخلي يثبته**.
//   • كل صلاحية في الخارجي موجودة في الداخلي (نفس المفتاح).
//   • الخارجي مفيهوش أي اسم حساب ولا أرقام تشغيل ولا مسار كود.
//   • كل صف عربي وإنجليزي، والصفحة بتطلع بالاتجاه الصح للغة.
//
//   node test/permissions-docs.test.js
const PROBE = require('./_permprobe');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); }
};

const B = PROBE.setup('permdocs');
const P = require('../permissions');
const DOC = require('../permdocs');
const D = B.D;

const INT = DOC.rowsFor('internal');
const EXT = DOC.rowsFor('external');

// ---- ١) الخارجي ⊆ الداخلي ----
{
  const intKeys = new Set(INT.map((r) => r.key));
  const missing = EXT.filter((r) => !intKeys.has(r.key)).map((r) => r.key);
  ok(missing.length === 0, 'كل صف خارجي موجود في الداخلي (' + EXT.length + ' من ' + INT.length + ')', missing.slice(0, 5));
  ok(EXT.length > 0 && EXT.length < INT.length, 'الخارجي أقصر من الداخلي فعلاً (مش نسخة منه)', { ext: EXT.length, int: INT.length });
}

// ---- ٢) الرسم ----
const htmlAr = DOC.render({ view: 'internal', lang: 'ar' });
const htmlEn = DOC.render({ view: 'internal', lang: 'en' });
const extAr = DOC.render({ view: 'external', lang: 'ar' });
const extEn = DOC.render({ view: 'external', lang: 'en' });
{
  ok(htmlAr.includes('dir="rtl"') && htmlEn.includes('dir="ltr"'), 'الاتجاه صح لكل لغة (rtl عربي · ltr إنجليزي)');
  ok(htmlAr.includes('دليل الصلاحيات') && htmlEn.includes('Permissions guide'), 'العنوان بلغتين');
  const missAr = INT.filter((r) => !htmlAr.includes(r.label_ar)).map((r) => r.key);
  ok(missAr.length === 0, 'الداخلي بيعرض كل صلاحية باسمها العربي (' + INT.length + ')', missAr.slice(0, 5));
  const missEn = INT.filter((r) => !htmlEn.includes(r.label_en)).map((r) => r.key);
  ok(missEn.length === 0, 'الداخلي بيعرض كل صلاحية باسمها الإنجليزي', missEn.slice(0, 5));
  ok(htmlAr.includes('permissions.js') || htmlAr.includes('class="src"'), 'الداخلي بيوضّح مصدر كل صلاحية في الكود');
}

// ---- ٣) الخارجي مش بيقول أكتر من الداخلي ----
{
  const names = (() => { try { return D.db.prepare('SELECT username FROM users WHERE username IS NOT NULL').all().map((r) => String(r.username)).filter((x) => x.length > 3); } catch (e) { return []; } })();
  const leaked = names.filter((n) => extAr.includes(n) || extEn.includes(n));
  ok(leaked.length === 0, 'الخارجي مفيهوش أي اسم حساب (' + names.length + ' اسم مفحوص)', leaked.slice(0, 5));
  ok(!extAr.includes('المصدر في الكود') && !extEn.includes('Source in code'), 'الخارجي مفيهوش مسار الكود');
  ok(!extAr.includes('منحة قسم IT سارية') && !extEn.includes('active IT section grants'), 'الخارجي مفيهوش أرقام منح تشغيلية');
  ok(!EXT.some((r) => r.kind === 'it' || r.kind === 'admin' || r.kind === 'fin'), 'الخارجي بيستثني أقسام IT والبوابات الإدارية والصلاحيات المالية');
}

// ---- ٤) الأرقام من القاعدة بس ----
{
  const C = DOC.counts();
  const q = (sql) => { try { return D.db.prepare(sql).get().n; } catch (e) { return null; } };
  ok(C.users === q('SELECT COUNT(*) AS n FROM users WHERE COALESCE(active,1)=1'), 'عدد الحسابات النشطة من القاعدة', { doc: C.users });
  ok(C.capGrants === q("SELECT COUNT(*) AS n FROM caps WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > datetime('now'))"), 'عدد المنح السارية من القاعدة', { doc: C.capGrants });
  ok(C.finPermits === q('SELECT COUNT(*) AS n FROM fin_permits WHERE active=1'), 'عدد التصاريح المالية من القاعدة', { doc: C.finPermits });
  ok(Array.isArray(C.usersByRole) && C.usersByRole.length > 0, 'توزيع الحسابات على الأدوار من القاعدة', C.usersByRole && C.usersByRole.length);
  ok(htmlAr.includes(String(C.users)) && htmlAr.includes(String(C.capGrants)), 'الأرقام ظاهرة في الصفحة الداخلية');
}

// ---- ٥) الراوت: مين يفتح إيه ----
(async () => {
  const call = (u, qs) => new Promise((resolve) => {
    const res = { status: 0, body: '', headers: {}, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); resolve({ status: this.status || 200, body: this.body }); } };
    const ctx = { req: {}, res, p: ['permissions', 'doc'], method: 'GET', u, url: new URL('http://x/api/permissions/doc' + (qs || '')), send: (r, st, b) => { r.status = st; resolve({ status: st, body: JSON.stringify(b) }); return true; }, readBody: async () => ({}) };
    Promise.resolve(DOC.route(ctx)).then((handled) => { if (!handled) resolve({ status: 0, body: 'not-handled' }); }).catch((e) => resolve({ status: -1, body: String(e && e.message) }));
  });
  const sales = { id: 2, username: 'sales1', role: 'sales' };
  const admin = { id: 1, username: 'owner1', role: 'admin' };
  const r1 = await call(null, '?view=internal');
  ok(r1.status === 401, 'من غير تسجيل دخول: ٤٠١', r1.status);
  const r2 = await call(sales, '?view=internal');
  ok(r2.status === 403, 'حساب مبيعات على النسخة الداخلية: ٤٠٣', r2.status);
  const r3 = await call(sales, '?view=external&lang=en');
  ok(r3.status === 200 && r3.body.includes('Permissions guide'), 'حساب مبيعات على النسخة الخارجية: ٢٠٠', r3.status);
  const r4 = await call(admin, '?view=internal');
  ok(r4.status === 200 && r4.body.includes('دليل الصلاحيات'), 'المالك على النسخة الداخلية: ٢٠٠', r4.status);
  const r5 = await call(admin, '?view=internal&format=md');
  ok(r5.status === 200 && r5.body.startsWith('#'), 'تنزيل Markdown شغّال', r5.body.slice(0, 20));
  const r6 = await call(admin, '?view=external&format=json');
  ok(r6.status === 200 && r6.body.includes('"key"'), 'نسخة JSON للربط بالشاشات', r6.body.slice(0, 30));

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
