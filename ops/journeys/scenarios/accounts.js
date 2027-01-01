'use strict';
// سيناريوهات الحسابات — ops/journeys/scenarios/accounts.js
// ٦ أنواع حساب × ٦ مراحل = ٣٦ سيناريو، كل واحد بنداءات HTTP حقيقية على التيست
// وتأكيد الأثر من قاعدة البيانات. المخرجات: CSV سطر لكل سيناريو + مجلد إثبات لكل سيناريو.
// مفيش سر في الملف: Basic Auth من البيئة JOURNEY_BASIC.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const BASE = process.env.JOURNEY_BASE || 'https://test.diziel.app';
const DB_PATH = process.env.JOURNEY_DB || '/home/u203575446/domains/test.diziel.app/ops-data/app.db';
const BASIC = process.env.JOURNEY_BASIC || '';
const OUT = process.env.JOURNEY_OUT || '/home/u203575446/journeys-evidence';
const TS = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
const NOW = () => new Date().toISOString();
let db = null;
const DB = () => (db = db || new DatabaseSync(DB_PATH, { readOnly: true }));
const dbGet = (s, ...a) => { try { return DB().prepare(s).get(...a); } catch (e) { return { _err: String(e.message).slice(0, 100) }; } };

const KINDS = [
  { key: 'client', name: 'عميل', body: {} },
  { key: 'supplier', name: 'مالك عربية', body: { supplier_class: 'فرد', trucks_count: 1 } },
  { key: 'supplier', name: 'مزود خدمة', body: { supplier_class: 'خدمة', provider_specialty: 'قطع غيار' } },
  { key: 'driver', name: 'سواق', body: {} },
  { key: 'agent', name: 'وكيل', body: { address: 'القاهرة — مدينة نصر', contact: 'استقطاب سائقين وملاك' } },
  { key: 'employee', name: 'موظف', body: {}, noSignup: 'حساب الموظف بيتعمل من شاشة الإدارة (POST /api/users) مش من /api/signup — محتاج جلسة إدمن' },
];

function mkClient() {
  const jar = {};
  async function http(method, p, body) {
    const headers = { 'X-Requested-With': 'app', 'Content-Type': 'application/json', 'X-App-Area': 'client' };
    if (BASIC) headers.Authorization = 'Basic ' + Buffer.from(BASIC).toString('base64');
    const ck = Object.entries(jar).map(([k, v]) => k + '=' + v).join('; '); if (ck) headers.cookie = ck;
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 25000);
    let r; try { r = await fetch(BASE + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual', signal: ctrl.signal }); }
    finally { clearTimeout(t); }
    try { for (const c of r.headers.getSetCookie()) { const kv = String(c).split(';')[0]; const i = kv.indexOf('='); if (i > 0) jar[kv.slice(0, i)] = kv.slice(i + 1); } } catch (e) {}
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) {}
    return { status: r.status, j, text: txt };
  }
  return { http, jar };
}

// كود الـOTP مخزّن مشفّر (sha256(salt|id|salt|code)) — بنفكّه أوفلاين من ٩٠٠ ألف احتمال
function crackOtp(uid) {
  const row = dbGet('SELECT csalt, hash FROM login_otp WHERE user_id=? ORDER BY rowid DESC LIMIT 1', uid);
  if (!row || !row.hash) return null;
  const u = dbGet('SELECT id, salt FROM users WHERE id=?', uid);
  for (let c = 100000; c < 1000000; c++) {
    const h = crypto.createHash('sha256').update(`${row.csalt || ''}|${u.id}|${u.salt}|${c}`).digest('hex');
    if (h === row.hash) return String(c);
  }
  return null;
}

const rows = [];
function rec(sc, kind, stage, screen, input, expected, got, pass, evPath, note) {
  rows.push({ sc, kind, stage, screen, input, expected, got, pass: pass ? 'عدّى' : 'فشل', ev: evPath || '', at: NOW(), note: note || '' });
}
function saveEvidence(sc, obj) {
  try { fs.mkdirSync(OUT, { recursive: true }); const p = path.join(OUT, sc + '.json'); fs.writeFileSync(p, JSON.stringify(obj, null, 1)); return p; } catch (e) { return ''; }
}

(async () => {
  let n = 0;
  for (const K of KINDS) {
    const kindSlug = K.name.replace(/\s+/g, '-');
    const tag = String(++n).padStart(2, '0');
    const email = `jr-acc-${K.key}${tag}-${TS}@test.local`;
    const phone = '011' + String(TS).slice(-5) + tag;
    const pw = 'Jr!' + crypto.randomBytes(9).toString('base64url');
    const c = mkClient();
    const pre = `ACC-${K.key.toUpperCase()}${tag}`;
    let uid = null;

    // ١) فتح الحساب
    if (K.noSignup) {
      rec(pre + '-1', K.name, 'فتح حساب', '/api/signup', '—', 'مستخدم جديد', 'محجوب: ' + K.noSignup, false, '', K.noSignup);
    } else {
      const r = await c.http('POST', '/api/signup', Object.assign({ kind: K.key, name: 'اختبار رحلات ' + K.name, phone, email, password: pw, accept_terms: true, source: 'journey-gate' }, K.body));
      const u = dbGet('SELECT id, role, active FROM users WHERE lower(email)=?', email);
      uid = u && u.id;
      const pass = r.status === 200 && uid && u.role === 'applicant';
      rec(pre + '-1', K.name, 'فتح حساب', '/api/signup', `kind=${K.key} · ${email}`, 'مستخدم بدور applicant + كود إيميل', `status=${r.status} · role=${u && u.role} · ${JSON.stringify(r.j && r.j.error || r.j && r.j.ok)}`, pass, saveEvidence(pre + '-1', { req: { kind: K.key, email, phone }, res: r.j, db: u }));
    }

    // ٢) تأكيد الإيميل
    if (uid) {
      const code = crackOtp(uid);
      const r = await c.http('POST', '/api/signup/verify', { phone, email, code });
      const u = dbGet('SELECT email_verified FROM users WHERE id=?', uid);
      const pass = r.status === 200 && Number(u && u.email_verified) === 1;
      rec(pre + '-2', K.name, 'تأكيد الإيميل', '/api/signup/verify', 'كود ٦ أرقام (اتفك من login_otp)', 'email_verified=1 + جلسة', `status=${r.status} · email_verified=${u && u.email_verified} · code=${code ? 'اتفك' : 'مفيش كود'}`, pass, saveEvidence(pre + '-2', { res: r.j, db: u }));
    } else rec(pre + '-2', K.name, 'تأكيد الإيميل', '/api/signup/verify', '—', 'email_verified=1', 'متخطّى: مفيش حساب', false, '', 'الحساب ماتعملش');

    // ٣) الدخول
    if (uid) {
      const c2 = mkClient();
      const r = await c2.http('POST', '/api/login', { username: phone, password: pw, remember: 1 });
      const au = dbGet("SELECT action FROM audit WHERE user=? AND action='login' ORDER BY rowid DESC LIMIT 1", phone);
      const pass = r.status === 200 && !!au;
      rec(pre + '-3', K.name, 'الدخول', '/api/login', `username=${phone}`, 'جلسة + سطر login في audit', `status=${r.status} · audit=${!!au}`, pass, saveEvidence(pre + '-3', { res: r.j, audit: au }));

      // ٤) تغيير الباسورد
      const npw = pw + 'x';
      const r4 = await c2.http('POST', '/api/password', { old: pw, current: pw, new: npw, password: npw });
      const c3 = mkClient();
      const r4b = await c3.http('POST', '/api/login', { username: phone, password: npw, remember: 1 });
      const pass4 = r4.status === 200 && r4b.status === 200;
      rec(pre + '-4', K.name, 'تغيير الباسورد', '/api/password', 'old→new', '200 + دخول بالباسورد الجديد', `change=${r4.status} · login_new=${r4b.status} · ${JSON.stringify(r4.j && r4.j.error || '')}`, pass4, saveEvidence(pre + '-4', { change: r4.j, login: r4b.j }));

      // ٥) الاسترجاع (طلب استرجاع — عام بلا جلسة)
      const r5 = await mkClient().http('POST', '/api/pwreset/request', { key: phone });
      const pass5 = r5.status === 200;
      rec(pre + '-5', K.name, 'استرجاع كلمة المرور', '/api/pwreset/request', `key=${phone}`, '200 (رد موحّد بلا تسريب وجود الحساب)', `status=${r5.status}`, pass5, saveEvidence(pre + '-5', { res: r5.j }));
    } else {
      rec(pre + '-3', K.name, 'الدخول', '/api/login', '—', 'جلسة', 'متخطّى: مفيش حساب', false, '', 'الحساب ماتعملش');
      rec(pre + '-4', K.name, 'تغيير الباسورد', '/api/password', '—', '200', 'متخطّى: مفيش حساب', false, '', 'الحساب ماتعملش');
      rec(pre + '-5', K.name, 'استرجاع كلمة المرور', '/api/pwreset/request', '—', '200', 'متخطّى: مفيش حساب', false, '', 'الحساب ماتعملش');
    }

    // ٦) حذف الحساب
    rec(pre + '-6', K.name, 'حذف الحساب', '؟', '—', 'مسار حذف حساب', 'مش واضحة: مفيش مسار حذف حساب في الـAPI — الشيت بيقول «حذف حساب» والموجود صفحة account-deletion-en.html بس', false, '', 'محتاج قرار: إما مسار API للحذف أو الشيت يوضّح إنه طلب ورقى');
  }

  const csv = path.join(OUT, 'accounts-' + TS + '.csv');
  try {
    fs.mkdirSync(OUT, { recursive: true });
    const head = 'كود السيناريو,النوع,المرحلة,الشاشة/المسار,المدخلات,المتوقع,الناتج,النتيجة,مسار الصورة,الوقت,ملاحظة\n';
    fs.writeFileSync(csv, head + rows.map((r) => [r.sc, r.kind, r.stage, r.screen, r.input, r.expected, r.got, r.pass, r.ev, r.at, r.note].map((x) => '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"').join(',')).join('\n') + '\n');
  } catch (e) { console.log('CSV فشل: ' + e.message); }
  const pass = rows.filter((r) => r.pass === 'عدّى').length, fail = rows.filter((r) => r.pass === 'فشل').length;
  console.log('ACCOUNTS total=' + rows.length + ' passed=' + pass + ' failed=' + fail);
  console.log('CSV: ' + csv);
  for (const r of rows.filter((x) => x.pass === 'فشل')) console.log('  ✗ ' + r.sc + ' · ' + r.stage + ' · ' + r.got.slice(0, 120));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
