'use strict';
// =====================================================================================
// taskplan.js — 2026-12-12: جدول المهام بسلسلة قرار ← مهمة ← إسناد ← تنفيذ
// DEC-xxx · TASK-xxx · ASN-xxx · EX-xxx — كل عدّاد وحده، وأرقام لا تتكرر.
// قاعدة صارمة: أي مهمة «منفذ» من غير دليل تتحول «تحت التنفيذ» تلقائيًا.
// =====================================================================================
const D = require('./db');

const PHASES = { 1: '١ قبل أول عميل', 2: '٢ قبل الجمهور', 3: '٣ بعد ما يشتغل' };
const PRIOS = { 1: '١ غرفة العمليات', 2: '٢ الفلوس', 3: '٣ الصلاحيات', 4: '٤ التطبيقات', 5: '٥ التقارير' };
const STATUSES = ['مخطط', 'تحت التنفيذ', 'منفذ', 'مقفول'];

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS task (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, title TEXT NOT NULL, dept TEXT,
    status TEXT DEFAULT 'مخطط', owner TEXT DEFAULT 'مش متحدد', priority INTEGER DEFAULT 5,
    decision TEXT, proof TEXT, phase INTEGER DEFAULT 1, docs INTEGER DEFAULT 0, docs_at TEXT,
    created_at TEXT, updated_at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS task_assign (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, task TEXT, who TEXT, by_who TEXT,
    at TEXT, until TEXT, ended_at TEXT, note TEXT)`);
  D.db.exec('CREATE TABLE IF NOT EXISTS seq (prefix TEXT PRIMARY KEY, n INTEGER)');
  try { D.db.exec('ALTER TABLE task ADD COLUMN agreed TEXT'); } catch (e) {}
  try { D.db.exec("UPDATE task SET agreed=title WHERE agreed IS NULL OR TRIM(agreed)=''"); } catch (e) {}
  D.db.exec(`CREATE TABLE IF NOT EXISTS task_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task TEXT NOT NULL, at TEXT, by_who TEXT,
    kind TEXT, before TEXT, after TEXT, note TEXT, needs_review INTEGER DEFAULT 0)`);
  try { D.db.exec("INSERT OR IGNORE INTO seq(prefix,n) SELECT 'DEC', COALESCE(MAX(CAST(REPLACE(ref,'DEC-','') AS INTEGER)),0) FROM doc_decision"); } catch (e) {}
  for (const p of ['TASK', 'ASN']) { try { D.db.exec("INSERT OR IGNORE INTO seq(prefix,n) VALUES('" + p + "',0)"); } catch (e) {} }
}

function next(prefix) {
  ensure();
  D.db.prepare('UPDATE seq SET n = n + 1 WHERE prefix=?').run(prefix);
  const n = D.db.prepare('SELECT n FROM seq WHERE prefix=?').get(prefix).n;
  return prefix + '-' + String(n).padStart(3, '0');
}

// قاعدة الدليل: لا «منفذ» بدون دليل
function fixStatus() {
  try { D.db.prepare("UPDATE task SET status='تحت التنفيذ' WHERE status='منفذ' AND COALESCE(TRIM(proof),'')=''").run(); } catch (e) {}
}

function list() {
  ensure(); fixStatus();
  const rows = D.db.prepare('SELECT * FROM task ORDER BY priority, id').all();
  const asn = D.db.prepare('SELECT * FROM task_assign ORDER BY id DESC').all();
  const byTask = {};
  for (const a of asn) if (!byTask[a.task]) byTask[a.task] = a;
  return rows.map((r) => Object.assign({}, r, { assign: byTask[r.code] || null, phaseLabel: PHASES[r.phase] || '', prioLabel: PRIOS[r.priority] || '' }));
}

function create(b, by) {
  ensure();
  const title = String(b.title || '').trim();
  if (!title) throw Object.assign(new Error('المهمة لازم يكون ليها وصف'), { status: 400 });
  const code = next('TASK');
  const now = new Date().toISOString();
  D.db.prepare('INSERT INTO task(code,title,dept,status,owner,priority,decision,proof,phase,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, title, b.dept || '', b.status || 'مخطط', b.owner || 'مش متحدد', +b.priority || 5, b.decision || '', b.proof || '', +b.phase || 1, now, now);
  try { D.db.prepare("UPDATE task SET agreed=? WHERE code=? AND (agreed IS NULL OR TRIM(agreed)='')").run(title, code); } catch (e) {}
  D.bump();
  fixStatus();
  return { code };
}

function assign(b, by) {
  ensure();
  const t = D.db.prepare('SELECT * FROM task WHERE code=?').get(b.task);
  if (!t) throw Object.assign(new Error('المهمة غير موجودة'), { status: 404 });
  const code = next('ASN');
  const now = new Date().toISOString();
  D.db.prepare('UPDATE task_assign SET ended_at=? WHERE task=? AND ended_at IS NULL').run(now, b.task);
  D.db.prepare('INSERT INTO task_assign(code,task,who,by_who,at,until,note) VALUES(?,?,?,?,?,?,?)')
    .run(code, b.task, b.who || 'مش متحدد', by || 'محمد', now, b.until || '', b.note || '');
  D.db.prepare('UPDATE task SET owner=?, updated_at=? WHERE code=?').run(b.who || 'مش متحدد', now, b.task);
  D.bump();
  return { code };
}

function proof(b) {
  ensure();
  const now = new Date().toISOString();
  D.db.prepare('UPDATE task SET proof=?, status=?, docs=1, docs_at=?, updated_at=? WHERE code=?')
    .run(b.proof || '', b.status || 'منفذ', now, now, b.task);
  D.bump(); fixStatus();
  return { ok: true };
}

// ---------- بنود الأقسام الجديدة (لا بند بدون أثر حقيقي) ----------
const SEED = [
  ['landing', 'الصفحة العامة للموقع', 'منفذ', 1, 'public/index.html + GET / = 200', 1],
  ['landing', 'نموذج طلب على الموقع', 'منفذ', 2, 'landing-rfq.js — طلب من الموقع بيسجّل عميل محتمل', 1],
  ['landing', 'صفحة لكل ميزة', 'مخطط', 4, '', 1],
  ['landing', 'فحص المدخلات وحد الطلبات', 'مخطط', 4, '', 1],
  ['provider_app', 'تطبيق الشريك على Google Play', 'منفذ', 4, 'https://play.google.com/store/apps/details?id=app.diziel.partner', 1],
  ['provider_app', 'قطع غيار', 'مخطط', 4, '', 2],
  ['provider_app', 'سولار', 'مخطط', 4, '', 2],
  ['provider_app', 'زيوت', 'مخطط', 4, '', 2],
  ['provider_app', 'كروت', 'مخطط', 4, '', 2],
  ['provider_app', 'كاوتش', 'مخطط', 4, '', 2],
  ['provider_app', 'ربط المزود بالعربيات', 'مخطط', 4, '', 2],
  ['licenses', 'تنبيه قبل انتهاء الترخيص', 'منفذ', 1, 'licalert.js + licgate.js + جدول lic_alert_log', 1],
  ['licenses', 'تراخيص النقل والشركة', 'مخطط', 1, '', 2],
  ['licenses', 'رخصة السواق والعربية', 'مخطط', 1, '', 2],
  ['insurance', 'موافقة التأمين على النقلة', 'منفذ', 2, 'GET /api/insurance-approval = 200', 1],
  ['insurance', 'الحوادث والنزاعات', 'منفذ', 2, 'شاشة incidents (entity.incidents)', 1],
  ['insurance', 'تأمينات اجتماعية: تسجيل الموظف', 'مخطط', 3, '', 2],
  ['insurance', 'تأمينات اجتماعية: اشتراك شهري', 'مخطط', 3, '', 2],
  ['insurance', 'تأمينات اجتماعية: نسبة الشركة والموظف', 'مخطط', 3, '', 2],
  ['insurance', 'تأمينات اجتماعية: آخر سداد', 'مخطط', 3, '', 2],
  ['insurance', 'تأمين عربيات: وثيقة لكل عربية', 'مخطط', 2, '', 2],
  ['insurance', 'تأمين عربيات: تجديد', 'مخطط', 2, '', 2],
  ['insurance', 'تأمين عربيات: تنبيه قبل الانتهاء', 'مخطط', 2, '', 2],
  ['insurance', 'تأمين البضاعة: تغطية الشحنة', 'مخطط', 2, '', 3],
  ['insurance', 'تأمين البضاعة: حد المسؤولية', 'مخطط', 2, '', 3],
  ['insurance', 'تأمين البضاعة: الاستثناءات', 'مخطط', 2, '', 3],
  ['insurance', 'تأمين البضاعة: الربط بالبوليصة', 'مخطط', 2, '', 3],
  ['insurance', 'تأمين السائقين: وثيقة السواق', 'مخطط', 2, '', 2],
  ['insurance', 'تأمين السائقين: صلاحية الوثيقة', 'مخطط', 2, '', 2],
  ['insurance', 'تأمين السائقين: تنبيه قبل الانتهاء', 'مخطط', 2, '', 2],
  ['insurance', 'مطالبة مربوطة بالنقلة والبوليصة والعربية والسواق', 'مخطط', 2, '', 3],
  ['insurance', 'حالة المطالبة (مفتوحة/مسددة/مرفوضة) + الدليل', 'مخطط', 2, '', 3],
  ['fuel_wallet', 'محفظة لكل عربية ورصيدها', 'منفذ', 2, 'GET /api/fueladmin = 200 · wallet.balance', 1],
  ['fuel_wallet', 'تعبئة: الكمية والسعر والمحطة والتاريخ والسواق', 'منفذ', 2, 'fueladmin topups (addTopup/decideTopup) + جدول fuel_topups', 1],
  ['fuel_wallet', 'تنبيه لو الرصيد خلص أو الاستهلاك شاذ', 'منفذ', 2, 'fuel_alerts + seenAlert في fueladmin', 1],
  ['fuel_wallet', 'استهلاك لكل نقلة وربطه بالتكلفة', 'مخطط', 2, '', 2],
  ['fuel_wallet', 'تقرير فرق السولار (المتوقع مقابل الفعلي)', 'مخطط', 5, '', 2],
  ['fuel_wallet', 'ربط المحفظة بديزل', 'مخطط', 2, '', 3],
  ['app_admin', 'التلات تطبيقات: نسخة وتاريخ وحجم', 'منفذ', 4, '٣ APK على الداشبورد: client 63.9MB · staff 59.1MB · partner 65.4MB', 1],
  ['app_admin', 'صلاحيات مستخدمي التطبيقات ومين له حق الدخول', 'منفذ', 3, 'devices.js + بوابات الأدوار على مسارات التطبيقات', 1],
  ['app_admin', 'البناء والنشر: مين بنى ومن أنهي كود وأنهي بيز', 'مخطط', 4, '', 2],
  ['app_admin', 'التحديثات: مين على أنهي نسخة ومين متأخر', 'مخطط', 4, '', 2],
  ['app_admin', 'جوجل بلاي: الحالة والمراجعة والرفض', 'مخطط', 4, '', 2],
];

function seedTasks() {
  ensure();
  const n0 = D.db.prepare('SELECT count(*) c FROM task').get().c;
  if (n0) return 0;
  const now = new Date().toISOString();
  let n = 0;
  for (const [dept, title, status, prio, proofTxt, phase] of SEED) {
    const code = next('TASK');
    D.db.prepare('INSERT INTO task(code,title,dept,status,owner,priority,decision,proof,phase,docs,docs_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, title, dept, status, 'مش متحدد', prio, '', proofTxt, phase, proofTxt ? 1 : 0, proofTxt ? now : null, now, now);
    n++;
  }
  D.bump();
  return n;
}

// ---------- صفحة ----------

// TASKPLAN-ESC (٣١ ديسمبر ٢٠٢٦): `esc` كان **معرّف جوه نص HTML** (سطر ١٩٦ جوه القالب) مش في الكود،
// والقالب بينادي `${esc(k)}` على السيرفر ⇒ ReferenceError ⇒ صفحة جدول المهام بترجع ٥٠٠ للمالك والأدمن.
// التعريف هنا (نطاق الموديول) بيخدم الرسم على السيرفر؛ نسخة المتصفح جوه القالب زي ما هي.
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function page(deptLabels) {
  const rows = list();
  const data = JSON.stringify(rows).replace(/</g, '\\u003e');
  const noDec = rows.filter((r) => !r.decision).length;
  const noAsn = rows.filter((r) => !r.assign).length;
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>جدول المهام</title><style>
:root{--bg:#f6f8fb;--card:#fff;--ink:#14212e;--mut:#5d6f82;--line:#dde5ee;--acc:#1f6feb;--bad:#d93025;--ok:#1f9d55}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 system-ui,"Segoe UI",Tahoma,sans-serif}
.wrap{max-width:1200px;margin:0 auto;padding:18px}
h1{font-size:22px;margin:0 0 4px}.sub{color:var(--mut);font-size:13px;margin-bottom:14px}
.sum{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.sum button{border:1px solid var(--line);background:var(--card);border-radius:11px;padding:8px 12px;font:inherit;cursor:pointer;display:flex;flex-direction:column;align-items:center;min-width:74px}
.sum b{font-size:17px}.sum span{font-size:11px;color:var(--mut)}
.bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.bar select,.bar input{padding:9px 11px;border:1px solid var(--line);border-radius:10px;font:inherit;background:var(--card)}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}
th,td{padding:8px 10px;text-align:right;border-bottom:1px solid var(--line);font-size:13px;vertical-align:top}
th{background:#eef3f9;font-size:12px;color:var(--mut);font-weight:700}
tr:last-child td{border-bottom:0}
.code{font-weight:700;color:var(--acc)}
.pill{display:inline-block;padding:1px 8px;border-radius:999px;font-size:12px;font-weight:700}
.p1{background:#e4f6ea;color:#146b3a}.p2{background:#fff4d6;color:#7a5b00}.p3{background:#e8eef6;color:#33475b}.p4{background:#f3e8ff;color:#5b21b6}
.no{color:var(--bad)}.mut{color:var(--mut)}
</style>
<div class="wrap"><h1>جدول المهام</h1>
<div class="sub">قرار ← مهمة ← إسناد ← تنفيذ · كل رقم قابل للضغط · الحالة بتتقرا من السلسلة</div>
<div class="sum" id="sum"></div>
<div class="bar">
<input id="q" placeholder="بحث…">
<select id="fd"><option value="all">كل الأقسام</option>${Object.entries(deptLabels).map(([k, v]) => '<option value="' + esc(k) + '">' + esc(v) + '</option>').join('')}</select>
<select id="fs"><option value="all">كل الحالات</option>${STATUSES.map((s) => '<option value="' + esc(s) + '">' + esc(s) + '</option>').join('')}</select>
<select id="fp"><option value="all">كل الأولويات</option>${Object.entries(PRIOS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}</select>
<select id="fo"><option value="all">كل المالكين</option><option value="none">مش متحدد</option>${[...new Set(rows.map((r) => r.owner).filter((o) => o && o !== 'مش متحدد'))].map((o) => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('')}</select>
<a href="/api/doccenter" style="align-self:center;color:var(--acc)">التوثيق</a>
</div>
<div id="cnt" class="sub"></div>
<table><thead><tr><th>المهمة</th><th>القسم</th><th>الحالة</th><th>المالك</th><th>الأولوية</th><th>الدليل</th><th>القرار</th><th>الإسناد</th><th>آخر تحديث</th></tr></thead><tbody id="tb"></tbody></table>
</div>
<script>var ROWS=${data},DL=${JSON.stringify(deptLabels)},NOASN=${noAsn},NODEC=${noDec};
var q=document.getElementById('q'),fd=document.getElementById('fd'),fs=document.getElementById('fs'),fp=document.getElementById('fp'),fo=document.getElementById('fo'),tb=document.getElementById('tb'),cnt=document.getElementById('cnt'),SUM=document.getElementById('sum');
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function render(){var t=(q.value||'').trim().toLowerCase(),d=fd.value,s=fs.value,p=fp.value,o=fo.value;
var rows=ROWS.filter(function(x){
 if(d!=='all'&&x.dept!==d)return false;
 if(s!=='all'&&x.status!==s)return false;
 if(p!=='all'&&String(x.priority)!==p)return false;
 if(o==='none'&&x.owner!=='مش متحدد')return false;
 if(o!=='all'&&o!=='none'&&x.owner!==o)return false;
 if(t){var h=(x.code+' '+x.title+' '+(x.proof||'')).toLowerCase();if(h.indexOf(t)<0)return false}
 return true});
cnt.textContent=rows.length+' / '+ROWS.length;
tb.innerHTML=rows.map(function(x){
 var st=x.status==='منفذ'?'p1':(x.status==='تحت التنفيذ'?'p2':(x.status==='مقفول'?'p3':'p4'));
 var asn=x.assign?('<b>'+esc(x.assign.code)+'</b> · '+esc(x.assign.who)+(x.assign.until?' · لحد '+esc(String(x.assign.until).slice(0,10)):'')):'<span class="no">مفيش إسناد</span>';
 var dec=x.decision?('<b>'+esc(x.decision)+'</b>'):'<span class="no">من غير قرار</span>';
 return '<tr><td><span class="code">'+esc(x.code)+'</span><br>'+esc(x.title)+'</td><td>'+esc(DL[x.dept]||x.dept||'—')+'</td><td><span class="pill '+st+'">'+esc(x.status)+'</span></td><td>'+esc(x.owner)+'</td><td>'+esc(x.prioLabel)+'</td><td>'+(x.proof?'<span title="'+esc(x.proof)+'">'+esc(String(x.proof).slice(0,60))+'</span>':'<span class="no">مفيش دليل</span>')+'</td><td>'+dec+'</td><td>'+asn+'</td><td class="mut">'+esc(String(x.updated_at||'').slice(0,16).replace('T',' '))+'</td></tr>'}).join('');
}
function box(n,l,k){return '<button data-k="'+k+'"><b>'+n+'</b><span>'+l+'</span></button>'}
SUM.innerHTML=box(ROWS.length,'كل المهام','all')+box(ROWS.filter(function(x){return x.status==='منفذ'}).length,'منفذ','s:منفذ')+box(ROWS.filter(function(x){return x.status==='تحت التنفيذ'}).length,'تحت التنفيذ','s:تحت التنفيذ')+box(ROWS.filter(function(x){return x.status==='مخطط'}).length,'مخطط','s:مخطط')+box(NOASN,'مهام من غير إسناد','o:none')+box(NODEC,'من غير قرار','all');
SUM.addEventListener('click',function(e){var b=e.target.closest('[data-k]');if(!b)return;var k=b.getAttribute('data-k');
 if(k.indexOf('s:')===0){fs.value=k.slice(2);fo.value='all'}else if(k.indexOf('o:')===0){fo.value=k.slice(2);fs.value='all'}else{fs.value='all';fo.value='all'}
 render()});
[q,fd,fs,fp,fo].forEach(function(el){el.addEventListener('input',render);el.addEventListener('change',render)});
render();
</script></html>`;
}

// ---------- كتابة المالك من التطبيق: إسناد مهمة موجودة وتحديث حالتها (TASK-090) ----------
// الهوية من الجلسة (u) — الهيدر وحده ليس تحقق هوية، ونطلب أيضًا JSON من نفس الأصل.
const TASK_RE = /^TASK-\d{3,}$/;
const LIMITS = { task: 12, who: 60, until: 40, note: 500, proof: 2000 };

function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > limit) { reject({ status: 413, message: 'الطلب كبير' }); try { req.destroy(); } catch (e) {} return; } chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject({ status: 400, message: 'JSON غير صالح' }); } });
    req.on('error', () => reject({ status: 400, message: 'قراءة الطلب فشلت' }));
  });
}

function requestOk(req) {
  const h = req.headers || {};
  if (String(h['x-requested-with'] || '') !== 'app') return 'هيدر الطلب مطلوب';
  if (!String(h['content-type'] || '').toLowerCase().includes('application/json')) return 'نوع المحتوى لازم JSON';
  const host = String(h.host || '').toLowerCase();
  const src = String(h.origin || h.referer || '').toLowerCase();
  if (src) { try { const u2 = new URL(src); if (host && u2.host.toLowerCase() !== host) return 'مصدر الطلب ليس الموقع نفسه'; } catch (e) { return 'مصدر الطلب غير صالح'; } }
  return '';
}

function txt(v, max) { const s = String(v == null ? '' : v).trim(); return s.length > max ? s.slice(0, max) : s; }

function audit(kind, task, before, after, ok, err, actor) {
  try {
    D.db.prepare('INSERT INTO action_log (at,username,role,surface,action,entity,entity_id,item_code,before_json,after_json,detail,ok,err) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(new Date().toISOString(), String(actor || 'owner'), 'owner', 'taskplan', kind, 'task', task, task,
        before ? JSON.stringify(before) : '', after ? JSON.stringify(after) : '', kind + ' من التطبيق', ok ? 1 : 0, err ? String(err).slice(0, 200) : '');
  } catch (e) { /* سجل التدقيق ما يوقفش العملية */ }
}

async function route(ctx) {
  const { req, res, method, u, send } = ctx;
  const p = ctx.p || [];
  let owner = false;
  try { owner = require('./backupx').isOwner(u); } catch (e) {}
  if (!owner) { try { const P = require('./perms'); owner = typeof P.isOwner === 'function' ? P.isOwner(u) : false; } catch (e) {} }
  // 109227878: الأدمن يقرا الجدول على التيست. الكتابة تفضل للمالك لحد ما صلاحية الأدمن تتحدد.
  const isAdmin = !!(u && String(u.role) === 'admin');
  if (!owner && !isAdmin) { send(res, 403, { error: 'جدول المهام للمالك أو الأدمن' }); return true; }
  seedTasks();
  const url = new URL(req.url, 'http://x');
  if (method === 'GET' && url.searchParams.get('format') === 'json') {
    send(res, 200, { count: list().length, tasks: list() }); return true;
  }
  if (method === 'GET') {
    const labels = {};
    try { for (const d of require('./perms').depts()) labels[d.key] = d.label; } catch (e) {}
    try { for (const d of D.db.prepare('SELECT key,label FROM dept').all()) labels[d.key] = d.label; } catch (e) {}
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(page(labels)); return true;
  }
  const canWrite = owner || isAdmin;   // 109238968: الأدمن على التيست له إسناد وتحديث
  // UI-004 (2026-12-23، قرار main): كارت التنبيه في #/dashboard بينادي POST taskplan/tasks
  // والراوت ده مكانش موجود ⇒ كل اختيار كان بيرجع 405. الحارس هنا **نفس** حارس assign بالحرف
  // (owner || isAdmin) عشان مايبقاش عندنا بابين بقفلين مختلفين لنفس الحاجة، والإنشاء بيمر على
  // create() نفسه: status='مخطط' وowner='مش متحدد'، والـassign اللي الواجهة بتناديه بعده بيحددهم.
  if (method === 'POST' && p[1] === 'tasks') {
    if (!canWrite) { send(res, 403, { error: 'الإسناد وتحديث الحالة للمالك أو الأدمن' }); return true; }
    const whyT = requestOk(req);
    if (whyT) { send(res, 400, { error: whyT }); return true; }
    let bodyT;
    try { bodyT = await readJson(req, 8000); } catch (e) { send(res, (e && e.status) || 400, { error: (e && e.message) || 'طلب غير صالح' }); return true; }
    const titleT = txt(bodyT.title, 200);
    if (!titleT) { send(res, 400, { error: 'عنوان المهمة مطلوب' }); return true; }
    const actorT = String((u && u.username) || 'owner');
    let madeT;
    try { madeT = create({ title: titleT, dept: 'operations' }, actorT); }
    catch (e) { audit('task_create', '', null, null, 0, e && e.message, actorT); send(res, (e && e.status) || 500, { error: (e && e.message) || 'إنشاء المهمة فشل' }); return true; }
    audit('task_create_done', madeT.code, null, { title: titleT, dept: 'operations' }, 1, '', actorT);
    send(res, 200, { ok: true, code: madeT.code }); return true;
  }
  if (method === 'POST' && (p[1] === 'assign' || p[1] === 'proof')) {
    if (!canWrite) { send(res, 403, { error: 'الإسناد وتحديث الحالة للمالك أو الأدمن' }); return true; }
    const why = requestOk(req);
    if (why) { send(res, 400, { error: why }); return true; }
    let body;
    try { body = await readJson(req, 8000); } catch (e) { send(res, (e && e.status) || 400, { error: (e && e.message) || 'طلب غير صالح' }); return true; }
    const task = txt(body.task, LIMITS.task).toUpperCase();
    if (!TASK_RE.test(task)) { send(res, 400, { error: 'كود المهمة غير صالح' }); return true; }
    const row = D.db.prepare('SELECT * FROM task WHERE code=?').get(task);
    if (!row) { send(res, 404, { error: 'المهمة غير موجودة' }); return true; }
    const actor = String((u && u.username) || 'owner');
    const before = { status: row.status, owner: row.owner, proof: row.proof || '' };
    if (p[1] === 'assign') {
      const who = txt(body.who, LIMITS.who);
      if (!who) { send(res, 400, { error: 'اسم المسؤول مطلوب' }); return true; }
      const until = txt(body.until, LIMITS.until), note = txt(body.note, LIMITS.note);
      audit('task_assign', task, before, null, 1, '', actor);
      try { assign({ task, who, until, note }, actor); } catch (e) { audit('task_assign', task, before, null, 0, e && e.message, actor); send(res, 500, { error: 'الإسناد فشل' }); return true; }
      const after = D.db.prepare('SELECT code,status,owner,updated_at FROM task WHERE code=?').get(task);
      audit('task_assign_done', task, null, after, 1, '', actor);
      try { D.db.prepare('INSERT INTO task_log (task,at,by_who,kind,before,after,note,needs_review) VALUES (?,?,?,?,?,?,?,0)').run(task, new Date().toISOString(), actor, 'assign', JSON.stringify(before), JSON.stringify(after), note || ''); } catch (e) {}
      send(res, 200, { ok: true, task, owner: after.owner, status: after.status }); return true;
    }
    const status = txt(body.status, 20) || row.status;
    if (!STATUSES.includes(status)) { send(res, 400, { error: 'حالة غير معروفة' }); return true; }
    const proofTxt = txt(body.proof, LIMITS.proof) || String(row.proof || '').trim();
    if ((status === 'منفذ' || status === 'مقفول') && !proofTxt) { send(res, 400, { error: 'لا إغلاق بدون إثبات' }); return true; }
    audit('task_status', task, before, null, 1, '', actor);
    try { proof({ task, proof: proofTxt, status }); } catch (e) { audit('task_status', task, before, null, 0, e && e.message, actor); send(res, 500, { error: 'تحديث الحالة فشل' }); return true; }
    const after2 = D.db.prepare('SELECT code,status,owner,updated_at FROM task WHERE code=?').get(task);
    audit('task_status_done', task, null, after2, 1, '', actor);
    const said = txt(body.text, LIMITS.proof);
    let review = false;
    if (said && said !== String(row.agreed || '').trim()) review = true;
    try { D.db.prepare('INSERT INTO task_log (task,at,by_who,kind,before,after,note,needs_review) VALUES (?,?,?,?,?,?,?,?)')
      .run(task, new Date().toISOString(), actor, 'status', JSON.stringify(before), JSON.stringify({ status: after2.status, proof: proofTxt }), said || '', review ? 1 : 0); } catch (e) {}
    send(res, 200, { ok: true, task, status: after2.status, review_required: review, agreed: String(row.agreed || '') }); return true;
  }
  send(res, 405, { error: 'للقراءة فقط الآن' }); return true;
}

module.exports = { route, ensure, list, create, assign, proof, seedTasks, next };

// 2026-12-22 (قرار محمد 222136154 — شرط أول): تعبئة task.agreed من title عند الإقلاع.
// مكانها هنا مش في db.js: db.js ملف CRITICAL في schemaguard، وسطر «UPDATE task SET» فيه بيخلي
// الحارس يفترض إن الكود بيكتب في جدول مش موجود على قاعدة جديدة ⇒ يرمي في STRICT ⇒ السيرفر يموت بدري.
// التعريف الوحيد للجدول فضل هنا (فوق، سطر ١٤) — مفيش تعريف تاني.
function bootBackfill() {
  ensure();
  D.db.exec("UPDATE task SET agreed=title WHERE agreed IS NULL OR TRIM(agreed)=''");
}
module.exports.bootBackfill = bootBackfill;
