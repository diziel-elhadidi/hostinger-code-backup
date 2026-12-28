'use strict';
// ============================================================================
// محرك القوالب القانونية (LEGAL-TEMPLATE-ENGINE) — قرار محمد ٢٨ ديسمبر ٢٠٢٦:
// «كل مستند قانوني يبقى قالب بمتغيرات، والقالب والصفحة من نفس المصدر، ومحامي يعدّل
//  كل حاجة من شاشة واحدة من غير كود».
//
// المبدأ:
//   - المستند نص واحد محفوظ في legal_tpl.body — فيه متغيرات {{name}} بدل القيم المدفونة.
//   - المتغيرات بتتقرا من الإعدادات (اسم الشركة · السجل · البطاقة الضريبية · العنوان ·
//     بيانات الحساب البنكي) أو بتتبعت وقت الرندر (أسماء الأطراف · التاريخ · رقم الطلب).
//   - كل تعديل بيعمل إصدار جديد في legal_tpl_versions (مين · إمتى · إيه اللي اتغير)
//     والإصدار القديم بيفضل محفوظ. مفيش تعديل في مكانه ومفيش مسح.
//   - الصفحات العامة (الشروط · الخصوصية · حذف الحساب) بتتخدم من نفس السجل:
//     فيه إصدار منشور ⇒ الصفحة بتترندر من القالب. مفيش إصدار منشور ⇒ الملف زي ما هو
//     (fallback مقصود عشان أي نشر ما يتغيّرش قبل ما حد ينشر من الشاشة).
//   - المستند اللي بيتطبع بيتسجل في legal_tpl_prints بالإصدار والمستخدم والوقت والبصمة.
//
// مفيش صياغة قانونية هنا: النص كله جاي من الملفات الموجودة أو من محمد/المحامي.
// ============================================================================
const fs = require('fs');
const path = require('path');
const D = require('./db');
const AL = require('./actionlog');

const READ_ROLES = ['admin', 'executive', 'legal', 'reviewer'];
const WRITE_ROLES = ['admin', 'executive', 'legal'];
const KINDS = { contract: 'عقود', print: 'مطبوعات', site: 'صفحات الموقع' };
const KIND_ORDER = ['contract', 'print', 'site'];

// قايمة المستندات القانونية اللي المحرك بيديرها. أي مستند جديد يتضاف هنا بسطر.
const DOCS = [
  { code: 'AGR-C-v4', title: 'شروط بوليصة العميل — إصدار ٤', kind: 'contract', format: 'md', file: 'docs/contracts/AGR-C-v4.md' },
  { code: 'AGR-S-v3', title: 'شروط بوليصة الجهة المشغّلة — إصدار ٣', kind: 'contract', format: 'md', file: 'docs/contracts/AGR-S-v3.md' },
  { code: 'AGR-P-v1', title: 'ملحق عقد مزود الخدمة (الناقل) — إصدار ١', kind: 'contract', format: 'md', file: 'docs/contracts/AGR-P-v1.md' },
  { code: 'BOL-TERMS', title: 'شروط بوليصة الشحن (المطبوعة)', kind: 'print', format: 'text', fromSettings: 'waybill_terms' },
  { code: 'AGREEMENT-TERMS', title: 'شروط الاتفاق (المطبوعة)', kind: 'print', format: 'text', fromSettings: 'agreement_terms' },
  { code: 'SITE-TERMS', title: 'الشروط والأحكام (صفحة الموقع)', kind: 'site', format: 'html', file: 'templates/legal/terms.html', public: ['/terms', '/terms.html', '/terms/ar'] },
  { code: 'SITE-PRIVACY', title: 'سياسة الخصوصية (صفحة الموقع)', kind: 'site', format: 'html', file: 'templates/legal/privacy.html', public: ['/privacy', '/privacy.html', '/privacy/ar'] },
  { code: 'SITE-ACCOUNT-DELETION', title: 'حذف الحساب (صفحة الموقع)', kind: 'site', format: 'html', file: 'templates/legal/account-deletion.html', public: ['/account-deletion', '/account-deletion.html'] },
];
const byCode = (c) => DOCS.find((d) => String(d.code).toLowerCase() === String(c || '').toLowerCase()) || null;
const nowISO = () => new Date().toISOString();
const clip = (v, n) => String(v == null ? '' : v).slice(0, n || 200000);
const bump = () => { try { D.bump(); } catch (e) {} };
const alog = (o) => { try { AL.log(Object.assign({ username: 'system', role: 'system', surface: 'dashboard' }, o)); } catch (e) { console.error('ALOG legal_tpl:', e && e.message); } };

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS legal_tpl (
    code TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL, format TEXT NOT NULL,
    public_path TEXT, body TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
    published_version INTEGER, status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT, updated_by TEXT, updated_at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS legal_tpl_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, version INTEGER NOT NULL,
    body TEXT NOT NULL, note TEXT, changed_by TEXT, changed_at TEXT,
    added INTEGER DEFAULT 0, removed INTEGER DEFAULT 0, UNIQUE(code, version))`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS legal_tpl_ref (code TEXT PRIMARY KEY, file_sha TEXT NOT NULL, at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS legal_tpl_prints (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, version INTEGER NOT NULL,
    printed_by TEXT, printed_at TEXT, kind TEXT, ref TEXT, hash TEXT, vars TEXT)`);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main): النوع عمود مستقل بدل ما يتلزق في ref — أنضف للتقارير.
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(legal_tpl_prints)').all().map((c) => c.name));
    if (!cols.has('kind')) D.db.exec('ALTER TABLE legal_tpl_prints ADD COLUMN kind TEXT');
    D.db.prepare("UPDATE legal_tpl_prints SET kind='pdf', ref=substr(ref,5) WHERE (kind IS NULL OR kind='') AND ref LIKE 'pdf:%'").run();
    D.db.prepare("UPDATE legal_tpl_prints SET kind='mail' WHERE (kind IS NULL OR kind='') AND ref LIKE 'mail:%'").run();
    D.db.prepare("UPDATE legal_tpl_prints SET ref=replace(ref,'mail:','') WHERE kind='mail' AND ref LIKE 'mail:%'").run();
    D.db.prepare("UPDATE legal_tpl_prints SET kind='print' WHERE kind IS NULL OR kind=''").run();
  } catch (e) { console.error('legal_tpl_prints.kind:', e && e.message); }
  ready = true;
}
ensure();

// ---------- المتغيرات ----------
// كل متغير مصدره معلوم: الإعدادات أو نداء الرندر. مفيش قيمة قانونية مكتوبة هنا.
function settingsVars() {
  const s = (D.getSettings && D.getSettings()) || {};
  const name = String(s.company_name == null ? '' : s.company_name).trim();
  let pct = '';
  try { pct = String(require('./legaladdr').fill('__AGENT_COMM_PCT__', '', '')).trim(); } catch (e) { pct = ''; }
  return {
    company_name: name,
    company_full: name ? 'شركة ' + name : '',
    brand_name: String(s.brand_name == null ? '' : s.brand_name).trim(),
    company_cr: String(s.company_cr == null ? '' : s.company_cr).trim(),
    company_tax_id: String(s.company_tax_id == null ? '' : s.company_tax_id).trim(),
    company_address: String(s.company_address == null ? '' : s.company_address).trim(),
    company_phone: String(s.company_phone == null ? '' : s.company_phone).trim(),
    bank_name: String(s.company_bank_name == null ? '' : s.company_bank_name).trim(),
    bank_iban: String(s.company_bank_iban == null ? '' : s.company_bank_iban).trim(),
    bank_holder: String(s.company_bank_holder == null ? '' : s.company_bank_holder).trim(),
    agent_comm_pct: pct,
    date: nowISO().slice(0, 10),
  };
}
const VAR_LABEL = {
  company_name: 'اسم الشركة', company_full: 'اسم الشركة الرسمي', brand_name: 'الاسم التجاري',
  company_cr: 'السجل التجاري', company_tax_id: 'البطاقة الضريبية', company_address: 'العنوان',
  company_phone: 'التليفون', bank_name: 'اسم البنك', bank_iban: 'رقم الحساب (IBAN)',
  bank_holder: 'صاحب الحساب', agent_comm_pct: 'نسبة عمولة الوكيل', date: 'التاريخ',
  version: 'إصدار المستند', party_a: 'الطرف الأول', party_b: 'الطرف الثاني', ref: 'رقم مرجعي',
};

function render(body, extra, version) {
  const v = Object.assign(settingsVars(), extra || {});
  if (version != null) v.version = String(version);
  const missing = [], empty = [];
  const out = String(body == null ? '' : body).replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/g, (m, k) => {
    if (!(k in v)) { if (missing.indexOf(k) < 0) missing.push(k); return m; }
    const val = v[k] == null ? '' : String(v[k]);
    if (!val && empty.indexOf(k) < 0) empty.push(k);
    return val;
  });
  return { text: out, missing, empty, vars: v };
}

// تحويل النص الموجود لقالب: استبدال القيم المدفونة بمتغيرات. مفيش كلمة قانونية بتتغير.
function toTemplate(code, raw) {
  let s = String(raw == null ? '' : raw);
  s = s.replace(/باسم شركة الشبكة العنكبوتية للنقل البري/g, 'باسم {{bank_holder}}');
  s = s.replace(/شركة الشبكة العنكبوتية للنقل البري/g, 'شركة {{company_name}}');
  s = s.replace(/الشبكة العنكبوتية للنقل البري/g, '{{company_name}}');
  s = s.replace(/EG910002079007900001000005137/g, '{{bank_iban}}');
  s = s.replace(/بنك مصر/g, '{{bank_name}}');
  return s;
}

// ---------- التخزين ----------
const rowOf = (code) => D.db.prepare('SELECT * FROM legal_tpl WHERE UPPER(code)=?').get(String(code || '').toUpperCase()) || null;
// التحميل الذاتي: أي مستهلك (بوليصة · مستندات تعاقدية · صفحة عامة) بياخد القوالب جاهزة من غير ما يعتمد على ترتيب الإقلاع.
function ensureSeeded() { try { ensure(); if (!Number(D.db.prepare('SELECT COUNT(*) c FROM legal_tpl').get().c)) seed(); } catch (e) { console.error('legal_tpl autoseed:', e && e.message); } }
const currentVersion = (code) => { ensureSeeded(); const r = rowOf(code); return r ? Number(r.version) : 0; };
const bodyAt = (code, version) => { ensureSeeded(); try { const v = D.db.prepare('SELECT body FROM legal_tpl_versions WHERE UPPER(code)=? AND version=?').get(String(code || '').toUpperCase(), Number(version) || 0); return v ? v.body : null; } catch (e) { return null; } };
// LEGAL-TPL-DRIFT (قرار main ٢٨ ديسمبر): لو ملف المستند في الريبو اتعدل بعد التحميل، القالب في القاعدة بيفضل
// هو المصدر — بس لازم يبان بوضوح إن الاتنين مختلفين، بدل ما حد يعدّل في ملف ويظن إن النظام بيقراه.
// مرجع الملف: بصمة الملف اللي القالب اتبنى منها (أو اللي اتعتمد إنه قديم). الانحراف = الملف اتغير بعد المرجع.
function fileSha(d) { try { return hashOf(fs.readFileSync(path.join(__dirname, d.file), 'utf8')); } catch (e) { return null; } }
function refSha(code) { try { const r = D.db.prepare('SELECT file_sha FROM legal_tpl_ref WHERE UPPER(code)=?').get(String(code || '').toUpperCase()); return r ? r.file_sha : null; } catch (e) { return null; } }
function setRef(code, sha) { D.db.prepare('INSERT INTO legal_tpl_ref(code,file_sha,at) VALUES(?,?,?) ON CONFLICT(code) DO UPDATE SET file_sha=excluded.file_sha, at=excluded.at').run(String(code).toUpperCase(), sha, nowISO()); }
function drift() {
  const out = [];
  for (const d of DOCS) {
    if (!d.file) continue;
    const row = rowOf(d.code); if (!row) continue;
    let raw = ''; try { raw = fs.readFileSync(path.join(__dirname, d.file), 'utf8'); } catch (e) { continue; }
    if (!String(raw).trim()) continue;
    const cur = hashOf(raw);
    const ref = refSha(d.code);
    // لو مفيش مرجع مسجّل: المرجع هو نص القالب نفسه (يعني الانحراف = الملف اتغير عن اللي القالب اتبنى منه).
    const differs = ref ? cur !== ref : toTemplate(d.code, raw).trim() !== String(row.body || '').trim();
    if (differs) out.push({ code: d.code, file: d.file, version: row.version });
  }
  return out;
}
const versionsOf = (code) => D.db.prepare('SELECT * FROM legal_tpl_versions WHERE UPPER(code)=? ORDER BY version DESC').all(String(code || '').toUpperCase());
const printsOf = (code, limit) => D.db.prepare('SELECT * FROM legal_tpl_prints WHERE UPPER(code)=? ORDER BY id DESC LIMIT ?').all(String(code || '').toUpperCase(), Number(limit) || 20);
function hashOf(s) { return require('crypto').createHash('sha256').update(String(s == null ? '' : s)).digest('hex').slice(0, 16); }
function lineDelta(a, b) {
  const oldLines = String(a || '').split('\n'), newLines = String(b || '').split('\n');
  const count = (arr) => { const m = new Map(); for (const l of arr) m.set(l, (m.get(l) || 0) + 1); return m; };
  const om = count(oldLines), nm = count(newLines);
  let added = 0, removed = 0;
  for (const [l, n] of nm) added += Math.max(0, n - (om.get(l) || 0));
  for (const [l, n] of om) removed += Math.max(0, n - (nm.get(l) || 0));
  return { added, removed };
}

function seed() {
  let n = 0;
  for (const d of DOCS) {
    if (rowOf(d.code)) continue;
    let raw = '';
    try {
      raw = d.fromSettings ? String((D.getSettings() || {})[d.fromSettings] || '') : fs.readFileSync(path.join(__dirname, d.file), 'utf8');
    } catch (e) { console.error('LEGAL_TPL_SEED_MISSING ' + d.code + ' ' + (d.file || d.fromSettings)); continue; }
    if (!String(raw).trim()) continue;
    const body = toTemplate(d.code, raw);
    const t = nowISO();
    D.db.prepare('INSERT INTO legal_tpl(code,title,kind,format,public_path,body,version,published_version,status,created_at,updated_by,updated_at) VALUES(?,?,?,?,?,?,1,NULL,?,?,?,?)')
      .run(d.code, d.title, d.kind, d.format, (d.public || [])[0] || null, body, 'draft', t, 'system:seed', t);
    D.db.prepare('INSERT INTO legal_tpl_versions(code,version,body,note,changed_by,changed_at,added,removed) VALUES(?,?,?,?,?,?,?,?)')
      .run(d.code, 1, body, 'نسخة أولى من النص الموجود', 'system:seed', t, body.split('\n').length, 0);
    n++;
  }
  if (n) { alog({ action: 'legal_tpl_seed', entity: 'legal_tpl', entity_id: 'seed', after: { inserted: n } }); bump(); }
  return n;
}

function saveVersion(code, body, u, note) {
  const cur = rowOf(code); if (!cur) throw new HttpErrLike(404, 'القالب غير موجود');
  const text = clip(body, 400000);
  if (!String(text).trim()) throw new HttpErrLike(400, 'القالب فاضي — اكتب النص أو ارجع');
  if (text === cur.body) return { ok: true, unchanged: true, version: cur.version };
  const next = Number(cur.version) + 1;
  const delta = lineDelta(cur.body, text);
  const t = nowISO();
  D.tx(() => {
    D.db.prepare('INSERT INTO legal_tpl_versions(code,version,body,note,changed_by,changed_at,added,removed) VALUES(?,?,?,?,?,?,?,?)')
      .run(cur.code, next, text, clip(note, 400) || null, u && u.username || 'system', t, delta.added, delta.removed);
    D.db.prepare("UPDATE legal_tpl SET body=?, version=?, status='draft', updated_by=?, updated_at=? WHERE code=?").run(text, next, u && u.username || 'system', t, cur.code);
  });
  alog({ action: 'legal_tpl_version', entity: 'legal_tpl', entity_id: cur.code, after: { version: next, added: delta.added, removed: delta.removed, by: u && u.username } });
  bump();
  return { ok: true, version: next, added: delta.added, removed: delta.removed };
}

function publish(code, u) {
  const cur = rowOf(code); if (!cur) throw new HttpErrLike(404, 'القالب غير موجود');
  D.db.prepare("UPDATE legal_tpl SET published_version=?, status='published', updated_by=?, updated_at=? WHERE code=?").run(cur.version, u && u.username || 'system', nowISO(), cur.code);
  alog({ action: 'legal_tpl_publish', entity: 'legal_tpl', entity_id: cur.code, after: { version: cur.version, by: u && u.username } });
  bump();
  return { ok: true, version: cur.version };
}

function recordPrint(code, u, ref, extraVars, kind) {
  ensureSeeded();
  const cur = rowOf(code); if (!cur) throw new HttpErrLike(404, 'القالب غير موجود');
  const r = render(cur.body, extraVars, cur.version);
  const t = nowISO();
  D.db.prepare('INSERT INTO legal_tpl_prints(code,version,printed_by,printed_at,kind,ref,hash,vars) VALUES(?,?,?,?,?,?,?,?)')
    .run(cur.code, cur.version, u && u.username || 'system', t, String(kind || 'bol'), clip(ref, 120) || null, hashOf(r.text), JSON.stringify({ party_a: (extraVars || {}).party_a || null, party_b: (extraVars || {}).party_b || null }));
  alog({ action: 'legal_tpl_print', entity: 'legal_tpl', entity_id: cur.code, after: { version: cur.version, ref: clip(ref, 120) || null } });
  return { code: cur.code, version: cur.version, hash: hashOf(r.text), at: t, text: r.text, missing: r.missing, empty: r.empty };
}

// الصفحة العامة: القالب المنشور هو المصدر. مفيش إصدار منشور ⇒ null (السيرفر يخدم الملف زي ما هو).
function publicPage(pathname) {
  ensureSeeded();
  const p = String(pathname || '').replace(/\/+$/, '') || '/';
  for (const d of DOCS) {
    if (d.kind !== 'site') continue;
    const hit = (d.public || []).some((x) => x.replace(/\/+$/, '') === p || x === String(pathname || ''));
    if (!hit) continue;
    const row = rowOf(d.code);
    if (!row || row.published_version == null) return null;
    const ver = D.db.prepare('SELECT * FROM legal_tpl_versions WHERE UPPER(code)=? AND version=?').get(String(d.code).toUpperCase(), row.published_version);
    const body = ver ? ver.body : row.body;
    const r = render(body, {}, row.published_version);
    let html = r.text;
    try { const s = D.getSettings() || {}; html = require('./legaladdr').fill(html, s.company_address, s.company_phone); } catch (e) {}
    return { code: d.code, version: row.published_version, html };
  }
  return null;
}

// ---------- PDF من السيرفر (LEGAL-TPL-PDF · قرار محمد ٢٨ ديسمبر ٢٠٢٦) ----------
// الـPDF تمثيل لنفس القالب: نفس النص، نفس المتغيرات، نفس الإصدار — مفيش مسار تاني للمستند.
// المحوّل من متغير البيئة WKHTMLTOPDF (افتراضي: wkhtmltopdf على الـPATH). لو مش موجود، رسالة واضحة مش فشل صامت.
const pdfDir = () => path.join(D.DATA_DIR, 'pdf');
const onPath = (bin) => { try { const dirs = String(process.env.PATH || '').split(':'); for (const d of dirs) { const f = path.join(d, bin); if (f && fs.existsSync(f)) return f; } } catch (e) {} return null; };
const firstOnPath = (list) => { for (const b of list) { const f = onPath(b); if (f) return f; } return null; };
// ترتيب المحوّل: PDF_ENGINE/WKHTMLTOPDF/CHROME_BIN من البيئة، وإلا كشف تلقائي (Chrome الأول لأنه بيتعامل مع العربي
// من غير X، وبعده wkhtmltopdf — ولو مفيش X بنلفّه بـxvfb-run).
function pdfTool() {
  const eng = String(process.env.PDF_ENGINE || '').trim().toLowerCase();
  const wk = String(process.env.WKHTMLTOPDF || '').trim();
  const ch = String(process.env.CHROME_BIN || '').trim();
  if (eng === 'chrome' || (ch && eng !== 'wkhtmltopdf')) return { kind: 'chrome', bin: ch || firstOnPath(['google-chrome', 'chromium', 'chromium-browser', 'chrome']) };
  if (eng === 'wkhtmltopdf' || wk) { const bin = wk || firstOnPath(['wkhtmltopdf']); const xv = onPath('xvfb-run'); return { kind: 'wk', bin: bin, wrap: xv || null }; }
  const chrome = firstOnPath(['google-chrome', 'chromium', 'chromium-browser', 'chrome']);
  if (chrome) return { kind: 'chrome', bin: chrome };
  const wkb = firstOnPath(['wkhtmltopdf']);
  if (wkb) return { kind: 'wk', bin: wkb, wrap: onPath('xvfb-run') };
  return null;
}
const pdfEngine = () => { const t = pdfTool(); return t ? t.bin : (String(process.env.WKHTMLTOPDF || process.env.CHROME_BIN || '').trim() || 'none'); };
function pdfMissing() {
  const x = new HttpErrLike(503, 'محرّك PDF مش متاح على السيرفر. ثبّت Chrome أو wkhtmltopdf على السيرفر، أو حدّد المسار في متغير البيئة WKHTMLTOPDF أو CHROME_BIN (أو PDF_ENGINE=chrome|wkhtmltopdf). الكود جاهز ومستني المحوّل بس.');
  x.code = 'PDF_ENGINE_MISSING'; return x;
}
function runPdf(html) {
  const tool = pdfTool();
  if (!tool || !tool.bin) return Promise.reject(pdfMissing());
  return new Promise((resolve, reject) => {
    const tmp = path.join(require('os').tmpdir(), 'legalpdf-' + process.pid + '-' + Date.now());
    const htmlFile = tmp + '.html', pdfFile = tmp + '.pdf';
    let args, cp;
    try {
      if (tool.kind === 'chrome') {
        fs.writeFileSync(htmlFile, html, 'utf8');
        args = ['--headless=new', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', '--no-pdf-header-footer', '--print-to-pdf=' + pdfFile, 'file://' + htmlFile];
      } else {
        args = ['--quiet', '--encoding', 'utf-8', '--page-size', 'A4', '--margin-top', '14mm', '--margin-bottom', '16mm', '--margin-left', '12mm', '--margin-right', '12mm', '-', '-'];
        if (tool.wrap) args = ['-a', tool.bin].concat(args);
      }
      cp = require('child_process').spawn(tool.wrap && tool.kind === 'wk' ? tool.wrap : tool.bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { try { fs.unlinkSync(htmlFile); } catch (e2) {} return reject(pdfMissing()); }
    const out = [], err = []; let done = false;
    const cleanup = () => { try { fs.unlinkSync(htmlFile); } catch (e) {} try { fs.unlinkSync(pdfFile); } catch (e) {} };
    const fail = (e) => { if (done) return; done = true; cleanup(); reject(e); };
    cp.on('error', (e) => { const x = pdfMissing(); x.detail = e && e.message; fail(x); });
    cp.stdout.on('data', (d) => out.push(d));
    cp.stderr.on('data', (d) => err.push(d));
    cp.on('close', (code) => {
      if (done) return; done = true;
      try {
        let buf = null;
        if (tool.kind === 'chrome') { if (fs.existsSync(pdfFile)) buf = fs.readFileSync(pdfFile); }
        else if (out.length) buf = Buffer.concat(out);
        cleanup();
        if (buf && buf.length && buf.slice(0, 5).toString() === '%PDF-') return resolve(buf);
        const msg = String(Buffer.concat(err)).replace(/\s+/g, ' ').trim().slice(0, 240);
        const x = new HttpErrLike(500, 'تحويل PDF فشل (' + code + '): ' + (msg || 'مفيش ملف ناتج'));
        x.code = 'PDF_CONVERT_FAILED'; reject(x);
      } catch (e) { cleanup(); reject(e); }
    });
    try { if (tool.kind !== 'chrome') { cp.stdin.on('error', () => {}); cp.stdin.end(html, 'utf8'); } else { cp.stdin.end(); } } catch (e) { fail(pdfMissing()); }
  });
}
// تنظيف الملفات القديمة: ملف الـPDF لإصدار مش حالي بيتشال بعد PDF_KEEP_DAYS يوم (افتراضي ٩٠).
// الصف بيفضل في السجل (التاريخ مابيتشالش) — بيتشال الملف الثقيل بس.
const PDF_KEEP_DAYS = () => { const n = Number(process.env.PDF_KEEP_DAYS || 0); return n > 0 ? n : 90; };
function purgePdfs(days) {
  const keepMs = (Number(days) > 0 ? Number(days) : PDF_KEEP_DAYS()) * 864e5;
  const now = Date.now(); let removed = 0;
  try {
    const rows = D.db.prepare("SELECT * FROM legal_tpl_prints WHERE kind='pdf'").all();
    const cur = {};
    for (const r of rows) {
      const c = String(r.code).toUpperCase();
      if (cur[c] == null) { const t = rowOf(c); cur[c] = t ? Number(t.version) : 0; }
      if (Number(r.version) === cur[c]) continue;                 // الإصدار الحالي مايتشالش
      const at = Date.parse(r.printed_at || '') || 0;
      if (now - at < keepMs) continue;
      const fp = path.join(pdfDir(), String(r.ref || ''));
      if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); removed++; } catch (e) {} }
    }
  } catch (e) { console.error('purgePdfs:', e && e.message); }
  return { removed: removed, keep_days: Math.round(keepMs / 864e5) };
}
const pdfSha = (buf) => require('crypto').createHash('sha256').update(buf).digest('hex').slice(0, 16);

// ---------- ماركداون بسيط للمعاينة/الطباعة (عرض بس، مفيش نص بيتغير) ----------
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function inline(s) {
  return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|\s)_([^_]+)_(?=\s|$|\.)/g, '$1<i>$2</i>');
}
function mdToHtml(md) {
  const lines = String(md || '').split('\n');
  const out = []; let para = [];
  const flush = () => { if (para.length) { out.push('<p>' + para.map(inline).join('<br>') + '</p>'); para = []; } };
  for (const raw of lines) {
    const l = raw.replace(/\s+$/, '');
    if (!l.trim()) { flush(); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(l);
    if (h) { flush(); const n = h[1].length; out.push('<h' + n + '>' + inline(h[2]) + '</h' + n + '>'); continue; }
    if (/^>\s?/.test(l)) { flush(); out.push('<blockquote>' + inline(l.replace(/^>\s?/, '')) + '</blockquote>'); continue; }
    if (/^[-*]\s+/.test(l)) { flush(); out.push('<li>' + inline(l.replace(/^[-*]\s+/, '')) + '</li>'); continue; }
    para.push(l);
  }
  flush();
  return out.join('\n').replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, '<ul>$1</ul>');
}
function docHtml(row, text, opts) {
  const o = opts || {};
  const head = '<div class="tpl-stamp">' + esc(row.code) + ' · إصدار ' + esc(row.version) + ' · ' + esc((o.at || nowISO()).slice(0, 16).replace('T', ' ')) + (o.by ? ' · ' + esc(o.by) : '') + '</div>';
  const bodyHtml = row.format === 'md' ? mdToHtml(text) : (row.format === 'html' ? text : '<pre class="tpl-pre">' + esc(text) + '</pre>');
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(row.title) + '</title><style>'
    + 'body{font-family:"Segoe UI",Tahoma,sans-serif;max-width:820px;margin:24px auto;padding:0 18px;line-height:1.9;color:#1b1b1b}'
    + '.tpl-stamp{font-size:12px;color:#666;border-bottom:1px solid #ddd;padding-bottom:8px;margin-bottom:18px;direction:ltr;text-align:left}'
    + 'h1,h2,h3{line-height:1.5}blockquote{margin:10px 0;padding:8px 12px;border-right:3px solid #ccc;color:#444}'
    + '.tpl-pre{white-space:pre-wrap;font-family:inherit}'
    + '@media print{body{margin:0;max-width:none}.tpl-stamp{position:fixed;bottom:0;left:0;right:0;border-top:1px solid #999;border-bottom:0;background:#fff}}'
    + '</style></head><body>' + (o.banner ? '<div class="tpl-stamp">' + o.banner + '</div>' : '') + head + bodyHtml + '</body></html>';
}

// ---------- المسارات ----------
class HttpErrLike extends Error { constructor(code, msg) { super(msg); this.status = code; this.statusCode = code; } }

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'legal-templates') return false;
  if (!u) throw forbid('سجّل الدخول');
  let owner = false; try { owner = !!require('./itperms').isOwner(u); } catch (e) { owner = false; }
  const canRead = READ_ROLES.indexOf(u.role) >= 0 || owner;
  const canWrite = WRITE_ROLES.indexOf(u.role) >= 0 || owner;
  if (!canRead) throw forbid('القوالب القانونية للإدارة والقانوني');
  seed();

  if (method === 'GET' && !p[1]) {
    const rows = D.db.prepare('SELECT * FROM legal_tpl ORDER BY kind, code').all().map((r) => ({
      code: r.code, title: r.title, kind: r.kind, kind_label: KINDS[r.kind] || r.kind, format: r.format,
      version: r.version, published_version: r.published_version, status: r.status,
      public_path: r.public_path, chars: String(r.body || '').length,
      updated_by: r.updated_by, updated_at: r.updated_at,
      vars: (String(r.body || '').match(/\{\{\s*[a-z_]+\s*\}\}/g) || []).map((x) => x.replace(/[{}]/g, '').trim()).filter((x, i, a) => a.indexOf(x) === i),
    }));
    const groups = KIND_ORDER.filter((k) => rows.some((r) => r.kind === k)).map((k) => ({ code: k, label: KINDS[k], rows: rows.filter((r) => r.kind === k) }));
    const dr = drift();
    if (dr.length) console.error('LEGAL_TPL_DRIFT ' + dr.map((x) => x.code + '@' + x.file).join(' '));
    return send(res, 200, { rows, groups, drift: dr, can_write: canWrite, var_labels: VAR_LABEL, settings_missing: (() => { const v = settingsVars(); return Object.keys(VAR_LABEL).filter((k) => k in v && !String(v[k]).trim()); })() }), true;
  }

  const code = p[1] ? decodeURIComponent(p[1]) : '';
  const def = byCode(code);
  const row = rowOf(code);
  if (!def || !row) throw nf('القالب غير موجود');

  if (method === 'GET' && !p[2]) {
    const r = render(row.body, {}, row.version);
    const vers = versionsOf(row.code).map((x) => ({ version: x.version, changed_by: x.changed_by, changed_at: x.changed_at, note: x.note, added: x.added, removed: x.removed, chars: String(x.body || '').length }));
    return send(res, 200, {
      doc: { code: row.code, title: row.title, kind: row.kind, kind_label: KINDS[row.kind] || row.kind, format: row.format, version: row.version, published_version: row.published_version, status: row.status, public_path: row.public_path, body: row.body, updated_by: row.updated_by, updated_at: row.updated_at },
      vars: r.vars, var_labels: VAR_LABEL, missing: r.missing, empty: r.empty,
      versions: vers, prints: printsOf(row.code, 10).map((x) => ({ version: x.version, kind: x.kind, printed_by: x.printed_by, printed_at: x.printed_at, ref: x.ref, hash: x.hash })),
      can_write: canWrite,
    }), true;
  }

  if (method === 'GET' && p[2] === 'preview') {
    const extra = {}; if (req && req.url) { try { const q = new URL(req.url, 'http://x').searchParams; ['party_a', 'party_b', 'ref'].forEach((k) => { if (q.get(k)) extra[k] = q.get(k); }); } catch (e) {} }
    const r = render(row.body, extra, row.version);
    const banner = 'معاينة — مش منشور. ' + (r.empty.length ? 'متغيرات فاضية في الإعدادات: ' + r.empty.map((k) => VAR_LABEL[k] || k).join(' · ') : 'كل المتغيرات متعبّية.');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    return res.end(docHtml(row, r.text, { banner, by: u.username })), true;
  }

  const drifted = drift().filter((x) => x.code === row.code);
  if (drifted.length && (method === 'GET' && (p[2] === 'print' || p[2] === 'preview'))) {
    throw new HttpErrLike(409, 'القالب مختلف عن ملف المستودع (' + def.file + ') — الطباعة والمعاينة مقفولة لحد ما تحلّ الانحراف: استورد نص الملف كإصدار جديد، أو ثبّت القالب كمرجع.');
  }
  if (method === 'POST' && p[2] === 'resolve') {
    if (!canWrite) throw forbid('حل انحراف القالب للإدارة والقانوني');
    const b = await readBody(req);
    const act = String((b && b.action) || '');
    if (!def.file) throw bad('القالب ده مالوش ملف في المستودع');
    if (act === 'import') {
      const raw = fs.readFileSync(path.join(__dirname, def.file), 'utf8');
      const r = saveVersion(row.code, toTemplate(row.code, raw), u, 'استيراد نص ملف المستودع');
      setRef(row.code, fileSha(def));
      alog({ action: 'legal_tpl_drift_import', entity: 'legal_tpl', entity_id: row.code, after: { version: r.version } });
      return send(res, 200, { ok: true, action: 'import', version: r.version }), true;
    }
    if (act === 'accept') {
      const sha = fileSha(def); if (!sha) throw bad('ملف المستودع مش موجود');
      setRef(row.code, sha);
      alog({ action: 'legal_tpl_drift_accept', entity: 'legal_tpl', entity_id: row.code, after: { version: row.version } });
      return send(res, 200, { ok: true, action: 'accept', version: row.version }), true;
    }
    throw bad('اختر: import (استورد نص الملف) أو accept (ثبّت القالب كمرجع)');
  }

  if (method === 'GET' && p[2] === 'print') {
    const extra = {}; if (req && req.url) { try { const q = new URL(req.url, 'http://x').searchParams; ['party_a', 'party_b', 'ref'].forEach((k) => { if (q.get(k)) extra[k] = q.get(k); }); } catch (e) {} }
    const rec = recordPrint(row.code, u, extra.ref, extra, 'print');
    const row2 = Object.assign({}, row, { version: rec.version });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    return res.end(docHtml(row2, rec.text, { by: u.username, at: rec.at })), true;
  }

  if (method === 'GET' && p[2] === 'pdf') {
    // تنزيل الـPDF المتولّد: بس لملف مسجّل في السجل لنفس القالب (مفيش قراءة أي ملف من الديسك بالاسم).
    const nm = String(p[3] || '').replace(/[^A-Za-z0-9._-]/g, '');
    const rec = D.db.prepare("SELECT * FROM legal_tpl_prints WHERE UPPER(code)=? AND kind='pdf' AND ref=? ORDER BY id DESC LIMIT 1").get(String(row.code).toUpperCase(), nm);
    if (!rec) throw nf('الملف غير مسجّل');
    const fp = path.join(pdfDir(), nm);
    if (!fs.existsSync(fp)) throw nf('الملف مش موجود على السيرفر');
    const buf = fs.readFileSync(fp);
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="' + nm + '"', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    return res.end(buf), true;
  }

  if (method === 'GET' && p[2] === 'versions') {
    return send(res, 200, { versions: versionsOf(row.code).map((x) => ({ version: x.version, changed_by: x.changed_by, changed_at: x.changed_at, note: x.note, added: x.added, removed: x.removed, body: x.body })) }), true;
  }

  if (method === 'PUT' && !p[2]) {
    if (!canWrite) throw forbid('تعديل القوالب القانونية للإدارة والقانوني');
    const b = await readBody(req);
    if (!('body' in b)) throw bad('مفيش نص في الطلب');
    const r = saveVersion(row.code, b.body, u, b.note);
    return send(res, 200, r), true;
  }

  if (method === 'POST' && p[2] === 'pdf') {
    if (!canWrite) throw forbid('توليد PDF للإدارة والقانوني');
    if (drifted.length) throw new HttpErrLike(409, 'القالب مختلف عن ملف المستودع (' + def.file + ') — توليد PDF مقفول لحد ما تحلّ الانحراف.');
    const b = (await readBody(req)) || {};
    const r = render(row.body, { party_a: b.party_a, party_b: b.party_b, ref: b.ref }, row.version);
    const buf = await runPdf(docHtml(row, r.text, { by: u.username }));
    const dir = pdfDir(); fs.mkdirSync(dir, { recursive: true });
    // الهوية = الإصدار + المتغيرات + النص المولّد (مش بايتات الـPDF، لأن المحوّل بيحط وقت إنشاء جوه الملف
    // فالبايتات بتختلف كل مرة). نفس الهوية = نفس الملف، مش ملف جديد.
    const sha = hashOf(String(r.text) + '|' + JSON.stringify({ party_a: b.party_a || null, party_b: b.party_b || null, ref: b.ref || null }));
    const name = row.code + '-v' + row.version + '-' + sha + '.pdf';
    const fp = path.join(dir, name);
    const prev = D.db.prepare("SELECT * FROM legal_tpl_prints WHERE UPPER(code)=? AND version=? AND kind='pdf' AND hash=? ORDER BY id DESC LIMIT 1").get(String(row.code).toUpperCase(), Number(row.version), sha);
    if (prev) {
      if (!fs.existsSync(fp)) fs.writeFileSync(fp, buf, { mode: 0o600 });
      try { purgePdfs(); } catch (e) {}
      return send(res, 200, { ok: true, reused: true, code: row.code, version: row.version, file: name, bytes: buf.length, sha: sha, pdf_sha: pdfSha(buf), at: prev.printed_at }), true;
    }
    fs.writeFileSync(fp, buf, { mode: 0o600 });
    const at = nowISO();
    D.db.prepare('INSERT INTO legal_tpl_prints(code,version,printed_by,printed_at,kind,ref,hash,vars) VALUES(?,?,?,?,?,?,?,?)')
      .run(row.code, row.version, u.username || 'system', at, 'pdf', name, sha, JSON.stringify({ bytes: buf.length, pdf_sha: pdfSha(buf), party_a: b.party_a || null, party_b: b.party_b || null, ref: b.ref || null }));
    alog({ action: 'legal_tpl_pdf', entity: 'legal_tpl', entity_id: row.code, after: { version: row.version, file: name, bytes: buf.length } });
    try { purgePdfs(); } catch (e) {}
    return send(res, 200, { ok: true, reused: false, code: row.code, version: row.version, file: name, bytes: buf.length, sha: sha, pdf_sha: pdfSha(buf), at: at }), true;
  }

  if (method === 'POST' && p[2] === 'send') {
    if (!canWrite) throw forbid('إرسال المستند للإدارة والقانوني');
    if (drifted.length) throw new HttpErrLike(409, 'القالب مختلف عن ملف المستودع (' + def.file + ') — الإرسال مقفول لحد ما تحلّ الانحراف.');
    const b = (await readBody(req)) || {};
    // قاعدة محمد: مفيش إرسال تلقائي — كل مستند بموافقة صريحة، والموافقة لازم تكون للإصدار الحالي بعينه.
    if (b.approved !== true) throw bad('الإرسال محتاج موافقة صريحة على المستند ده (approved=true) — مفيش إرسال تلقائي.');
    const to = String(b.to == null ? '' : b.to).trim().toLowerCase();
    const ML = require('./mail');
    if (!ML.deliverable(to)) throw bad('عنوان المستلم مش صالح للإرسال: ' + to);
    if (Number(b.version) !== Number(row.version)) throw new HttpErrLike(409, 'الإصدار المطلوب مش الإصدار الحالي (المطلوب v' + b.version + ' · الحالي v' + row.version + ') — اعمل PDF جديد وابعت من الإصدار الحالي.');
    const lastPdf = D.db.prepare("SELECT * FROM legal_tpl_prints WHERE UPPER(code)=? AND version=? AND kind='pdf' ORDER BY id DESC LIMIT 1").get(String(row.code).toUpperCase(), Number(row.version));
    if (!lastPdf) throw new HttpErrLike(409, 'مفيش PDF متولّد للإصدار الحالي — اضغط «أنشئ PDF» الأول.');
    const fp = path.join(pdfDir(), String(lastPdf.ref));
    if (!fs.existsSync(fp)) throw new HttpErrLike(409, 'ملف الـPDF مش موجود على السيرفر — أعد التوليد.');
    if (!ML.config()) throw new HttpErrLike(503, 'الإيميل مش مضبوط على السيرفر — اضبط SMTP الأول.');
    const buf = fs.readFileSync(fp);
    const fname = row.code + '-v' + row.version + '.pdf';
    const body = ML.render(row.title, ['إصدار v' + row.version, 'المستند مرفق مع الرسالة.'], null, null, { lang: 'ar' });
    const out = await ML.send([{ to: to, subject: row.title + ' — v' + row.version, text: body.text, html: body.html, attachments: [{ filename: fname, content: buf, contentType: 'application/pdf' }] }], ML.config());
    if (!out || !out.sent) throw new HttpErrLike(502, 'الإيميل مابعتش: ' + ((out && out.err) || 'العنوان محظور أو مش قابل للإرسال'));
    const at = nowISO();
    D.db.prepare('INSERT INTO legal_tpl_prints(code,version,printed_by,printed_at,kind,ref,hash,vars) VALUES(?,?,?,?,?,?,?,?)')
      .run(row.code, row.version, u.username || 'system', at, 'mail', to, lastPdf.hash, JSON.stringify({ file: lastPdf.ref }));
    alog({ action: 'legal_tpl_send', entity: 'legal_tpl', entity_id: row.code, after: { version: row.version, to: to, file: lastPdf.ref } });
    return send(res, 200, { ok: true, to: to, version: row.version, file: lastPdf.ref, message_id: (out.ids && out.ids[0]) || null }), true;
  }

  if (method === 'POST' && p[2] === 'publish') {
    if (!canWrite) throw forbid('نشر القالب للإدارة والقانوني');
    if (drifted.length) throw new HttpErrLike(409, 'القالب مختلف عن ملف المستودع (' + def.file + ') — النشر مقفول لحد ما تحلّ الانحراف.');
    return send(res, 200, publish(row.code, u)), true;
  }

  throw nf();
}

module.exports = { route, ensure, seed, render, settingsVars, publicPage, saveVersion, publish, recordPrint, toTemplate, currentVersion, bodyAt, drift, setRef, refSha, fileSha, purgePdfs, pdfTool, rowOf, DOCS, KINDS, VAR_LABEL };
