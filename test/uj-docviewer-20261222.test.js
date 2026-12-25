'use strict';
// ============================================================================
// test/uj-docviewer-20261222.test.js — ٢٢ ديسمبر ٢٠٢٦
//   UJ-AR-06    سجل الوصول للمستندات — العارض المحمي: كل فتح بيتسجل، والرخصة ممنوعة على غير صاحبها،
//               والصفحة بتطلع مختومة باسم الفاتح ووقته، وبدون أي زر تنزيل.
//   UJ-NOTIF-06 طلبات فتح مستند / كود توقيع — الإشعار مايسكتش: نفس الـtag كان بيبلع الإشعار لمدة ساعة،
//               فكود التوقيع الجديد كان بيتولد وميوصلش للعميل.
//   UJ-CT-03    التوقيع: رفض الاسم القصير مايحرقش الكود، ولينت الإشعارات بيسجّل الـurl من غير TDZ.
// التشغيل: node test/uj-docviewer-20261222.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

// 2026-12-25 (أمر main): شرط بيئي صريح — pylibs/PIL مبني لـcpython-39، ومفيش python 3.9 على السيرفر.
// الإعفاء معناه «البيئة مش قادرة تشغّل الفحص»، مش «الفحص عدّى». لو ٣٫٩ موجود الفحص بيشتغل كامل.
(function envGate() {
  if (String(process.env.DZ_FORCE_PY39_OK || '') === '1') return;
  // نفس اختيار docacl.js: (مفسّر + مجلد مكتبات) لازم يحمّلوا PIL فعلاً. 3.9+pylibs المبندل، أو 3.11+pylibs311.
  const home = process.env.HOME || '';
  const pairs = [
    { bin: process.env.DIZIEL_PYTHON || '', lib: process.env.DIZIEL_PYLIB || '' },
    { bin: '/opt/alt/python39/bin/python3.9', lib: path.join(__dirname, '..', 'pylibs') },
    { bin: '/usr/bin/python3.9', lib: path.join(__dirname, '..', 'pylibs') },
    { bin: '/opt/alt/python311/bin/python3.11', lib: home + '/pylibs311' }
  ];
  for (const c of pairs) {
    if (!c.bin) continue;
    try { fs.accessSync(c.bin, fs.constants.X_OK); } catch (e) { continue; }
    const r = cp.spawnSync(c.bin, ['-c', 'import PIL, PIL.ImageDraw, PIL.ImageFont; print("OK")'], { encoding: 'utf-8', timeout: 25000, env: Object.assign({}, process.env, { PYTHONPATH: c.lib }) });
    if (r && r.status === 0 && String(r.stdout || '').indexOf('OK') >= 0) return;
  }
  console.log('SKIP(ENV_NO_PY39): مفيش (python + PIL) شغالين — docmark.py مش قابل للقياس في البيئة دي');
  process.exit(2);
})();
const DIR = path.join(os.homedir(), '.dz-test-uj-docviewer-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
try { const ip = require.resolve(path.join(ROOT, 'itperms')); require.cache[ip] = { id: ip, filename: ip, loaded: true, exports: { isOwner: () => false, adminOwnerReady: () => true } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
// جداول العارض والعقود — زي docacl-migrate.js؛ التيست بيشتغل على قاعدة فاضية
D.db.exec(`
CREATE TABLE IF NOT EXISTS document_access_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT, operation_id INTEGER NOT NULL, attachment_id INTEGER NOT NULL,
 doc_kind TEXT NOT NULL, requester_id INTEGER NOT NULL, requester_role TEXT NOT NULL,
 reason TEXT NOT NULL CHECK(length(trim(reason))>0), status TEXT NOT NULL DEFAULT 'pending',
 created_at TEXT NOT NULL DEFAULT (datetime('now')), decided_by INTEGER, decided_at TEXT, decision_note TEXT,
 expires_at TEXT, revoked_by INTEGER, revoked_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS uq_dar_open ON document_access_requests(requester_id, attachment_id) WHERE status IN ('pending','approved');
CREATE TABLE IF NOT EXISTS document_access_log (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER, user_id INTEGER NOT NULL, role TEXT NOT NULL,
 attachment_id INTEGER, owner_ref TEXT, action TEXT NOT NULL, platform TEXT, ip TEXT,
 ts TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS client_contracts(id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT, kind TEXT, from_place TEXT, to_place TEXT, status TEXT, price REAL, price_cur TEXT, price_basis TEXT, total_price REAL, contract_no TEXT, valid_until TEXT, price_at TEXT, price_note TEXT, ops_terms TEXT, ins_type TEXT, cargo_value REAL, ins_rate REAL, ins_premium REAL, price_by TEXT, created_at TEXT);
`);
const NT = require(path.join(ROOT, 'notify'));
const ACL = require(path.join(ROOT, 'docacl'));
const CS = require(path.join(ROOT, 'contractsign'));

const HttpErr = class extends Error { constructor(status, msg) { super(msg); this.status = status; } };
const bad = (m) => new HttpErr(400, m), forbid = (m = 'غير مسموح') => new HttpErr(403, m), nf = (m = 'غير موجود') => new HttpErr(404, m);
function mkRes() { const r = {}; r.writeHead = (s, h) => { r.status = s; r.headers = h || {}; }; r.end = (b) => { r.body = b; }; r.setHeader = () => { }; return r; }
const send = (res, st, body, h) => { res.writeHead(st, h); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const now = D.now();

// ---------- مستند حقيقي على القرص: صورة ٤٠٠×٣٠٠ ----------
// 2026-12-25 (أمر main): توليد PNG بـNode (zlib) بدل python+PIL — السيرفر مش فيه python على PATH ولا PIL مثبتة.
function writePngNode(file, w, h) { // writePngNode
  const zlib = require('node:zlib');
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const off = y * (w * 3 + 1); raw[off] = 0;
    for (let x = 0; x < w; x++) { const p = off + 1 + x * 3; raw[p] = 240; raw[p + 1] = 244; raw[p + 2] = 248; }
  }
  const crcT = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); crcT[n] = c >>> 0; }
  const crc = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type, 'ascii'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(body)); return Buffer.concat([len, body, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(file, png);
}
const FILES = path.join(DIR, 'files'); fs.mkdirSync(FILES, { recursive: true });
const STORED = 'lic-' + process.pid + '.png';
const pngPath = path.join(FILES, STORED);
let pngErr = '';
try { writePngNode(pngPath, 400, 300); } catch (e) { pngErr = String((e && e.message) || e); }
ok(!pngErr && fs.existsSync(pngPath) && fs.statSync(pngPath).size > 100, 'UJ-AR-06 · ملف الرخصة التجريبي اتعمل على القرص', pngErr || null);

const D_INS = (entity, ref, kind, name, mime) => Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
  .run(entity, ref, kind, name, mime, fs.statSync(pngPath).size, STORED, '', now, 'qa').lastInsertRowid);
const attId = D_INS('drivers', 'DRV-T1', 'رخصة قيادة', 'رخصة السواق.png', 'image/png');
const attTruck = D_INS('trucks', 'TRK-T1', 'رخصة عربية', 'رخصة العربية.png', 'image/png');

const uAdmin = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,created_at) VALUES(?,?,?,?,?,1,?)").run('qa-admin', 'مشرف الفحص', 'admin', 's', 'h', now).lastInsertRowid);
const uDriver = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('qa-drv', 'سواق تاني', 'driver', 's', 'h', 'DRV-OTHER', now).lastInsertRowid);
const admin = { id: uAdmin, username: 'qa-admin', name: 'مشرف الفحص', role: 'admin' };
const otherDriver = { id: uDriver, username: 'qa-drv', name: 'سواق تاني', role: 'driver', party: 'DRV-OTHER' };

const callViewer = async (u, id) => {
  const res = mkRes();
  const req = { url: '/api/doc-viewer/' + id, socket: { remoteAddress: '10.0.0.9' }, headers: {} };
  let err = null;
  try {
    const handled = await ACL.route({ req, res, p: ['doc-viewer', String(id)], method: 'GET', u, send, readBody: async () => ({}), bad, nf, forbid });
    if (!handled) err = new Error('not handled');
  } catch (e) { err = e; }
  return { res, err };
};

(async () => {
  // ================= UJ-AR-06 — العارض المحمي =================
  const v1 = await callViewer(admin, attId);
  ok(!v1.err && v1.res.status === 200, 'UJ-AR-06 · الأدمن بيفتح الرخصة على العارض المحمي (200)', v1.err && v1.err.message);
  const html = String(v1.res.body || '');
  ok(/text\/html/.test(String(v1.res.headers['Content-Type'] || '')), 'UJ-AR-06 · العارض بيرجّع صفحة HTML مش ملف بينزّل');
  ok(/data:image\/png;base64,/.test(html), 'UJ-AR-06 · الصورة المختومة جوّه الصفحة كـdata URL (مفيش رابط ينزّل الملف)');
  ok(html.indexOf('مشرف الفحص') >= 0, 'UJ-AR-06 · العلامة المائية فيها اسم الفاتح');
  ok(/\d{4}\.\d{2}\.\d{2} الساعة \d{2}:\d{2}/.test(html), 'UJ-AR-06 · العلامة المائية فيها وقت الفتح بتوقيت القاهرة');
  ok(html.indexOf('ممنوع التصوير أو التنزيل') >= 0 && !/تنزيل الملف|download/i.test(html), 'UJ-AR-06 · مفيش زر/رابط تنزيل في العارض');
  ok(/beforeprint/.test(html) && /visibilitychange/.test(html) && /contextmenu/.test(html), 'UJ-AR-06 · حماية من الطباعة والتصوير (قناع عند فقد التركيز + منع الطباعة والكليك اليمين)');
  ok(/no-store/.test(String(v1.res.headers['Cache-Control'] || '')), 'UJ-AR-06 · الرد no-store (مايتخزنش على الجهاز)');
  ok(/frame-ancestors|SAMEORIGIN/.test(String(v1.res.headers['X-Frame-Options'] || '') + String(v1.res.headers['Content-Security-Policy'] || '')), 'UJ-AR-06 · الصفحة ماتتحطّش جوّه موقع تاني');

  const logs = D.db.prepare("SELECT * FROM document_access_log WHERE attachment_id=? AND action='viewed' ORDER BY id").all(attId);
  ok(logs.length === 1 && String(logs[0].platform || '') === 'viewer', 'UJ-AR-06 · الفتح اتسجل سطر viewed في document_access_log', logs.length);
  ok(String(logs[0].owner_ref || '') === 'DRV-T1' && +logs[0].user_id === uAdmin, 'UJ-AR-06 · السجل فيه صاحب الرخصة والمستخدم اللي فتح', JSON.stringify({ own: logs[0].owner_ref, u: logs[0].user_id }));

  const v2 = await callViewer(admin, attTruck);
  ok(!v2.err && v2.res.status === 200, 'UJ-AR-06 · رخصة العربية بتفتح بنفس العارض', v2.err && v2.err.message);
  const logs2 = D.db.prepare("SELECT COUNT(*) c FROM document_access_log WHERE attachment_id=? AND action='viewed'").get(attTruck);
  ok(logs2.c === 1, 'UJ-AR-06 · كل فتح لرخصة العربية بيتسجل لوحده', logs2.c);

  const v3 = await callViewer(otherDriver, attId);
  ok(v3.err && v3.err.status === 403, 'UJ-AR-06 · سواق تاني مايفتحش رخصة مش بتاعته (403)', v3.err && v3.err.message);
  const denied = D.db.prepare("SELECT COUNT(*) c FROM document_access_log WHERE attachment_id=? AND action='denied' AND user_id=?").get(attId, uDriver);
  ok(denied.c === 1, 'UJ-AR-06 · المحاولة المرفوضة اتسجلت denied', denied.c);

  // ================= UJ-AR-06 — الهجرة: too_large / trip_closed =================
  const M2 = require(path.join(ROOT, 'docacl-migrate2'));
  const mig = M2.apply(D.db);
  ok(mig.changed === true, 'UJ-AR-06 · هجرة CHECK على document_access_log اشتغلت (الجدول القديم كان بيرفض too_large/trip_closed)');
  const kept = D.db.prepare('SELECT COUNT(*) c FROM document_access_log').get().c;
  ok(kept >= 3, 'UJ-AR-06 · الهجرة حافظت على الصفوف الموجودة', kept);
  ACL.logRow({ user_id: uAdmin, role: 'admin', attachment_id: attId, action: 'too_large', platform: 'viewer' });
  ACL.logRow({ user_id: uAdmin, role: 'admin', attachment_id: attId, action: 'trip_closed', platform: 'viewer' });
  const c1 = D.db.prepare("SELECT COUNT(*) c FROM document_access_log WHERE action='too_large'").get().c;
  const c2 = D.db.prepare("SELECT COUNT(*) c FROM document_access_log WHERE action='trip_closed'").get().c;
  ok(c1 === 1 && c2 === 1, 'UJ-AR-06 · too_large و trip_closed بيتكتبوا فعلًا بعد الهجرة', JSON.stringify({ c1, c2 }));

  // ================= UJ-NOTIF-06 — الإشعار مايسكتش =================
  const lintPath = path.join(DIR, 'notify-lint.log');
  try { fs.unlinkSync(lintPath); } catch (e) { }
  const errLines = [];
  const oldErr = console.error;
  console.error = (...a) => { errLines.push(a.join(' ')); };
  let sentLint = 0;
  try { sentLint = NT.notify([uAdmin], { title: 'تحديث على النقلة', body: 'النقلة OP-123 اتحدثت وحالتها اتغيرت.', url: '/staff/#/ops/OP-123', tag: 'lint-check-1' }); } catch (e) { errLines.push(String(e && e.message)); }
  console.error = oldErr;
  ok(sentLint > 0, 'UJ-NOTIF-06 · الإشعار اتسجل رغم مشكلة النص (اللينت مايكسرش الإرسال)', sentLint);
  const lintTxt = fs.existsSync(lintPath) ? fs.readFileSync(lintPath, 'utf8') : '';
  ok(lintTxt.length > 0, 'UJ-NOTIF-06 · سطر اللينت اتكتب في notify-lint.log (مش مبلوع في catch)');
  ok(/"url":"\/staff\/#\/ops\/OP-123"/.test(lintTxt), 'UJ-NOTIF-06 · سطر اللينت فيه الـurl الصح (TDZ اتصلح)', lintTxt.slice(0, 160));
  ok(!errLines.some((x) => /Cannot access 'url' before initialization/.test(x)), 'UJ-NOTIF-06 · مفيش خطأ TDZ على url', errLines.slice(0, 2).join(' | '));

  // ================= UJ-NOTIF-06 — تنبيهات أمنية بnonce =================
  const BKSRC = fs.readFileSync(path.join(ROOT, 'backupotp.js'), 'utf8');
  ok(/tag: 'backupotp-' \+ u\.username \+ '-' \+ purpose \+ '-' \+ Date\.now\(\)/.test(BKSRC), 'UJ-NOTIF-06 · تنبيه طلب كود النسخة الاحتياطية بnonce لكل طلب (مش tag ثابت)' );
  const BKCSRC = fs.readFileSync(path.join(ROOT, 'bkconfirm.js'), 'utf8');
  ok(/tag: 'bkconfirm-' \+ user\.username \+ '-' \+ action \+ '-' \+ Date\.now\(\)/.test(BKCSRC), 'UJ-NOTIF-06 · تنبيه تأكيد عملية النسخة الاحتياطية بnonce لكل طلب');
  const a1 = NT.notify([uAdmin], { title: 'طلب كود تأكيد', body: 'طلب كود تأكيد لعملية نسخ احتياطي.', url: '/staff/#/backup', tag: 'backupotp-x-sign-' + Date.now() });
  const a2 = NT.notify([uAdmin], { title: 'طلب كود تأكيد', body: 'طلب كود تأكيد لعملية نسخ احتياطي.', url: '/staff/#/backup', tag: 'backupotp-x-sign-' + (Date.now() + 1) });
  ok(a1 === 1 && a2 === 1, 'UJ-NOTIF-06 · طلبين كود ورا بعض = إشعارين للتنبيه الأمني', JSON.stringify({ a1, a2 }));

  // ================= UJ-CT-03 / UJ-NOTIF-06 — كود توقيع جديد لكل طلب =================
  try { D.db.exec(`CREATE TABLE IF NOT EXISTS client_contracts(id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT, kind TEXT, from_place TEXT, to_place TEXT, status TEXT, price REAL, price_cur TEXT, price_basis TEXT, total_price REAL, contract_no TEXT, valid_until TEXT, price_at TEXT, price_note TEXT, ops_terms TEXT, ins_type TEXT, cargo_value REAL, ins_rate REAL, ins_premium REAL, price_by TEXT, created_at TEXT)`); } catch (e) { }
  CS.ensure();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('C-CT2', 'عميل عقد ٢', 'عميل', 'نشط', now);
  const uClient = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('cct2', 'العميل التاني', 'portal', 's', 'h', 'C-CT2', now).lastInsertRowid);
  const client = { id: uClient, username: 'cct2', role: 'portal', party: 'C-CT2' };
  D.setSetting('contract_sign', { code_ttl_min: 10 });
  const cid = Number(D.db.prepare(`INSERT INTO client_contracts(party_code,kind,from_place,to_place,status,price,price_cur,price_basis,total_price,contract_no,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`).run('C-CT2', 'trip', 'القاهرة', 'أسوان', 'بانتظار العميل', 15000, 'EGP', 'trip', 15000, 'CTR-2026-9X', now).lastInsertRowid);

  const s1 = CS.start(cid, client, {});
  const n1 = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uClient);
  const code1 = (String(n1.body).match(/(\d{6})/) || [])[1];
  ok(s1.users === 1 && !!code1, 'UJ-NOTIF-06 · أول طلب كود بيوصل في إشعار', s1.users);

  const s2 = CS.start(cid, client, {});
  const n2 = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uClient);
  const code2 = (String(n2.body).match(/(\d{6})/) || [])[1];
  ok(s2.users === 1 && !!code2 && n2.id !== n1.id, 'UJ-NOTIF-06 · إعادة طلب الكود بتوصل إشعار جديد (مش بتسكت)', JSON.stringify({ users: s2.users, n1: n1.id, n2: n2.id }));
  ok(n1.tag !== n2.tag, 'UJ-NOTIF-06 · كل طلب كود له tag مختلف فمفيش منع تكرار غلط', n1.tag + ' / ' + n2.tag);

  let err = null;
  try { CS.sign(cid, { full_name: 'مح', code: code2 }, client, {}); } catch (e) { err = e; }
  ok(err && /اسمك الكامل/.test(err.message), 'UJ-CT-03 · الاسم القصير مرفوض', err && err.message);
  let signed = null;
  try { signed = CS.sign(cid, { full_name: 'محمد أحمد علي', code: code2 }, client, { ip: '41.33.9.9' }); } catch (e) { signed = e; }
  ok(signed && signed.ok === true, 'UJ-CT-03 · رفض الاسم القصير مايحرقش الكود — نفس الكود بيمضي بعده', signed && (signed.message || JSON.stringify(signed)));

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
