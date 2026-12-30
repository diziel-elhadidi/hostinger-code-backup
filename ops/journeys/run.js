'use strict';
// بوابة الرحلات — ops/journeys/run.js
// بتشغل رحلات المستخدم المسجلة في شيت «رحلة المستخدم — بنود» (journeys.json) على بيئة التيست
// بنداءات HTTP حقيقية، وبتأكد الأثر من قاعدة البيانات. كل رحلة ليها ملف تنفيذ في ops/journeys/impl/<PREFIX>.js.
// الخطوة اللي مالهاش تنفيذ بتطلع «مش متغطية» — مش بتتحسب عدّت. والرحلة اللي مالهاش سطح على التيست
// بتطلع «محجوبة» بسبب مكتوب. مفيش نجاح بالقراءة.
//
// الاستخدام:
//   JOURNEY_BASIC='user:pass' node ops/journeys/run.js            # كل الرحلات
//   JOURNEY_BASIC='user:pass' node ops/journeys/run.js UJ-CLIENT  # رحلة واحدة
//   node ops/journeys/run.js --list                                # الجدول من غير تنفيذ
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const BASE = process.env.JOURNEY_BASE || 'https://test.diziel.app';
const DB_PATH = process.env.JOURNEY_DB || '/home/u203575446/domains/test.diziel.app/ops-data/app.db';
const BASIC = process.env.JOURNEY_BASIC || '';
const TS = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
const J = JSON.parse(fs.readFileSync(path.join(__dirname, 'journeys.json'), 'utf8'));
// رحلات مالهاش سطح على التيست — بسبب مكتوب لكل واحدة
const NO_SURFACE = {
  'التسويق والوصول': 'حملات ومحتوى — مالهاش مسار في التطبيق', 'الخطط والمهام': 'خطط إدارية — مالهاش مسار',
  'التسويق': 'حملات — مالهاش مسار', 'الموقع الإلكتروني': 'موقع عام مش منشور على التيست كنسخة كاملة',
  'السوشيال ميديا': 'قنوات خارجية', 'الفيديوهات والبوستات': 'محتوى خارجي', 'المقر': 'مقر وعمليات بشرية',
  'الترجمة': 'ملفات ترجمة — بتتقاس بفحص ثابت مش برحلة', 'الخصوصية وأمن المعلومات': 'سياسات — مالهاش مسار مستخدم',
  'الـIT': 'بنية تحتية', 'الأوبريشن اللي بيربط': 'إجراءات تشغيل ورقية', 'المديرين': 'إدارة بشرية',
  'الأوراق الرسمية للشركة': 'مستندات قانونية', 'الـSEO': 'محتوى ومحركات بحث', 'الـGEO': 'محتوى ومحركات بحث',
  'محركات البحث': 'حملات مدفوعة', 'الإعلانات': 'حملات مدفوعة', 'الفعاليات': 'فعاليات خارجية',
  'المستثمرين': 'علاقات مستثمرين', 'الشركاء': 'شراكات خارجية',
};
let db = null;
function DB() { if (!db) db = new DatabaseSync(DB_PATH, { readOnly: true }); return db; }
function dbGet(sql, ...a) { try { return DB().prepare(sql).get(...a); } catch (e) { return { _err: String(e.message).slice(0, 120) }; } }
function dbAll(sql, ...a) { try { return DB().prepare(sql).all(...a); } catch (e) { return [{ _err: String(e.message).slice(0, 120) }]; } }

function makeCtx(prefix) {
  const jar = {}; const created = [];
  const cookie = () => Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
  async function http(method, p, o = {}) {
    const headers = Object.assign({ 'X-Requested-With': 'app', 'Content-Type': 'application/json' }, o.headers || {});
    if (BASIC) headers.Authorization = 'Basic ' + Buffer.from(BASIC).toString('base64');
    const ck = cookie(); if (ck) headers.cookie = ck;
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), o.timeout || 25000);
    let r;
    try { r = await fetch(BASE + p, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body), redirect: 'manual', signal: ctrl.signal }); }
    finally { clearTimeout(t); }
    try { for (const c of r.headers.getSetCookie()) { const kv = String(c).split(';')[0]; const i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i)] = kv.slice(i + 1); } } catch (e) {}
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) {}
    return { status: r.status, j, text: txt, headers: r.headers };
  }
  return {
    prefix, jar, created, http, dbGet, dbAll,
    email: (tag) => `jr-${String(prefix).toLowerCase()}-${TS}-${tag}@test.local`,
    phone: (n) => '010' + String(TS).slice(-6) + String(n).padStart(2, '0'),
    note: (s) => { if (s) console.log('    · ' + s); },
  };
}

(async () => {
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const listOnly = process.argv.includes('--list');
  const rows = [];
  for (const j of J) {
    const code = j.prefix;
    if (only.length && !only.includes(code) && !only.includes(j.name)) continue;
    if (NO_SURFACE[j.name]) { rows.push({ code, name: j.name, status: 'محجوبة', step: '—', why: NO_SURFACE[j.name], steps: j.steps.length }); continue; }
    if (listOnly) { rows.push({ code, name: j.name, status: '—', step: '—', why: '', steps: j.steps.length }); continue; }
    let impl = null;
    try { impl = require('./impl/' + code + '.js'); } catch (e) { impl = null; }
    if (!impl) { rows.push({ code, name: j.name, status: 'مش متغطية', step: '—', why: 'مفيش تنفيذ آلي للرحلة (impl/' + code + '.js)', steps: j.steps.length }); continue; }
    const ctx = makeCtx(code);
    let failedStep = null, why = '';
    for (const st of j.steps) {
      const fn = impl.steps && impl.steps[st.id];
      if (!fn) { if (!failedStep) { failedStep = st.id; why = 'مش متغطية — مفيش تنفيذ للخطوة دي'; } continue; }
      if (failedStep) continue;
      try { const r = await fn(ctx, st); if (r === false) { failedStep = st.id; why = 'الفحص رجّع false'; } }
      catch (e) { failedStep = st.id; why = String((e && e.message) || e).slice(0, 200); }
    }
    rows.push({ code, name: j.name, status: failedStep ? 'فشلت' : 'عدّت', step: failedStep || '—', why, steps: j.steps.length });
    if (impl.cleanup) { try { await impl.cleanup(ctx); } catch (e) { console.log('    · تنضيف فشل: ' + e.message); } }
  }
  const w = [18, 26, 10, 16];
  const pad = (s, n) => { s = String(s == null ? '' : s); let wd = 0; for (const ch of s) wd += (ch.codePointAt(0) > 0x7ff ? 2 : 1); return s + ' '.repeat(Math.max(1, n - wd)); };
  console.log('\n' + pad('الرحلة', w[0]) + pad('الاسم', w[1]) + pad('الحالة', w[2]) + pad('الخطوة اللي وقعت', w[3]) + 'السبب / الدليل');
  for (const r of rows) console.log(pad(r.code, w[0]) + pad(r.name, w[1]) + pad(r.status, w[2]) + pad(r.step, w[3]) + (r.why || ''));
  const c = (s) => rows.filter((r) => r.status === s).length;
  const total = rows.length;
  const passed = c('عدّت'), failed = c('فشلت'), blocked = c('محجوبة'), uncovered = c('مش متغطية');
  console.log(`\nJOURNEYS total=${total} passed=${passed} failed=${failed} blocked=${blocked} uncovered=${uncovered}`);
  const verdict = (!listOnly && failed === 0 && uncovered === 0 && passed > 0) ? 'YES' : 'NO';
  console.log('JOURNEY_GATE: ' + verdict);
  try { fs.writeFileSync(path.join(__dirname, 'last-run.json'), JSON.stringify({ at: new Date().toISOString(), base: BASE, rows, total, passed, failed, blocked, uncovered, verdict }, null, 1)); } catch (e) {}
  process.exit(verdict === 'YES' ? 0 : 1);
})().catch((e) => { console.log('JOURNEYS CRASH: ' + (e && e.stack || e)); process.exit(2); });
