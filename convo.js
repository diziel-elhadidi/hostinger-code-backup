'use strict';
// EX-000060 (2026-12-12) — «المحادثة والقرارات» على تيست.
// الشريط يقرأ الأقسام من جدول dept، والظهور يمر عبر perms.can() على السيرفر:
// غير المسموح له لا يصله القسم في الرد أصلًا، وليس مخفيًا بـCSS.
// الردود عيّنة من القاعدة (لا أي موديل أو مفتاح API متوصل). الشاشة تقول ذلك للمستخدم.
const D = require('./db');
const P = require('./perms');

const DECISION = 'EX-000060';
const NEW_SCREENS = ['conversation', 'browser', 'features-hub', 'audit-hub'];
const SCREEN_OF = { features: 'features-hub', audit: 'audit-hub' };
// الشاشات الموجودة بالفعل في النظام، متجمعة تحت أقسامها. بتعرض في صفحة القسم.
const DEPT_PAGES = {
  admin: [['hq', 'المقر'], ['decisions', 'القرارات'], ['depts', 'الأقسام'], ['approvals', 'الموافقات'], ['partners', 'الشركاء']],
  features: [['features', 'مصفوفة المميزات'], ['growth', 'مركز النمو']],
  audit: [['audit', 'سجل التدقيق'], ['actlog', 'سجل النشاط'], ['opslog', 'سجل التغييرات']],
  it: [['itperms', 'صلاحيات IT'], ['security', 'الأمان والتوثيق'], ['backup', 'النسخ الاحتياطي'], ['apikeys', 'مفاتيح API']],
  marketing: [['invites', 'حملات الدعوة'], ['features', 'مصفوفة المميزات'], ['sitestats', 'استخدام الموقع'], ['acquirers', 'تقرير المستقطبين']],
  content: [['docs', 'التوثيق'], ['reviews', 'المراجعات']],
  sales: [['clients', 'العملاء'], ['leads', 'العملاء المحتملون'], ['offers', 'الطلبات والعروض'], ['squotes', 'عروض أسعار العملاء'], ['interactions', 'سجل التواصل']],
  operations: [['operations', 'العمليات المنفذة'], ['opsboard', 'لوحة العمليات'], ['tracking', 'خريطة التتبع'], ['fleet', 'جاهزية الأسطول'], ['waybills', 'بوالص الشحن'], ['shortages', 'العجز'], ['incidents', 'النزاعات والحوادث'], ['places', 'الأماكن']],
  accounting: [['ledger', 'الحسابات'], ['journal', 'دفتر اليومية'], ['cashbook', 'دفتر الخزينة'], ['trialbal', 'ميزان المراجعة'], ['income', 'قائمة الدخل'], ['tax', 'الضرايب'], ['expenses', 'المصروفات']],
  users: [['users', 'المستخدمين'], ['employees', 'الموظفين'], ['drivers', 'السائقين'], ['clients', 'العملاء'], ['suppliers', 'الملاك والوكلاء']]
};

let ready = false;
function ensure() {
  if (ready) return; ready = true;
  D.db.exec(`CREATE TABLE IF NOT EXISTS convo_msg (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    side TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    body TEXT,
    meta TEXT,
    source TEXT,
    created_at TEXT NOT NULL)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS convo_msg_u ON convo_msg(username, id)');
  try { P.ensure(); P.seedDepts(); } catch (e) {}
  try { P.seedOwner(screens()); } catch (e) {}
}
function screenOf(k) { return SCREEN_OF[k] || ('dept-' + k); }
function screens() {
  const out = NEW_SCREENS.slice();
  try { for (const d of P.depts()) if (!d.parent && d.active && d.key !== 'system') out.push(screenOf(d.key)); } catch (e) {}
  return out;
}

function nav(u) {
  ensure();
  const items = [
    { key: 'conversation', label: 'المحادثة والقرارات', href: '#/conversation', screen: 'conversation' },
    { key: 'browser', label: 'المستعرض', href: '#/sec/browser', screen: 'browser' }
  ];
  for (const d of P.depts()) {
    if (d.parent || !d.active || d.key === 'system') continue;
    items.push({ key: d.key, label: d.label, href: '#/sec/' + d.key, screen: screenOf(d.key) });
  }
  return items.map((it) => {
    const pages = (DEPT_PAGES[it.key] || []).map(([k, l]) => ({ key: k, label: l, can: P.can(u, k, 'view') })).filter((x) => x.can);
    return { key: it.key, label: it.label, href: it.href, can: P.can(u, it.screen, 'view'), pages };
  });
}

const REPLIES = [
  [/فاتور/, 'الفاتورة تحتاج ملفًا حقيقيًا مرفوعًا على الشحنة. ولا توجد فواتير موصولة بهذه الشاشة بعد، فلن أفتح شيئًا من عندي.'],
  [/قرار/, 'تُسجَّل القرارات في سجل القرارات بكود مثل DEC-150. وهذه الشاشة تقرأ آخرها وتعرضها، ولا تُنشئ قرارًا.'],
  [/مستعرض|موقع|رابط/, 'المستعرض غير مبني بعد. والقسم موجود في الشريط لتختاره، والشاشة نفسها تأتي بعد ذلك.'],
  [/صلاحي/, 'الصلاحيات تعمل عبر can() في perms.js. هذه الشاشة مفتوحة للمالك فقط حتى تفوّض أحدًا.'],
  [/تقدر تعمل|بتعرف/, 'أعرض المحادثة والقرارات وأقرأ آخر القرارات. ولا أفعل شيئًا آخر من هذه الشاشة.']
];
function fakeReply(text) {
  const t = String(text || '');
  for (const [re, out] of REPLIES) if (re.test(t)) return out;
  return 'وصلتني. والمساعد غير موصول بعد، فلن أرد ردًا حقيقيًا — وقد سُجّلت الرسالة في المحادثة باسمك.';
}

function iso(ms) { return new Date(ms).toISOString(); }
function seed(username) {
  const now = Date.now();
  const rows = [
    ['user', 'attach', 'هذه صورة الفاتورة التي يفتحها المساعد، والعمل يسير عليها.', { name: 'فاتورة-عيّنة.png', note: 'مرفق عيّنة — لا ملف حقيقي' }],
    ['user', 'text', 'اعرض عليّ شكل المحادثة والقرارات على تيست.', null],
    ['assistant', 'reply', 'صارت الشاشة على تيست: الشريط أعلاه بالـ١٢ قسمًا، والفقاعات، وبطاقة القرار، والإثبات. والردود هنا عيّنة — والمساعد غير موصول بعد.', { quote: 'اعرض عليّ شكل المحادثة والقرارات على تيست', reaction: '❤' }],
    ['assistant', 'decision', '', { code: DECISION, state: 'مفتوح', title: 'شاشة المحادثة والقرارات على تيست — الشريط بالـ١٢ قسم، والظهور من can()' }],
    ['assistant', 'proof', 'يُسجَّل الإثبات عندما تنفّذ شيئًا.', {}],
    ['user', 'text', 'حسنًا، اتركها كذلك حتى أوصل المساعد.', null]
  ];
  const ins = D.db.prepare('INSERT INTO convo_msg(username,side,kind,body,meta,source,created_at) VALUES(?,?,?,?,?,?,?)');
  rows.forEach((r, i) => ins.run(username, r[0], r[1], r[2], r[3] ? JSON.stringify(r[3]) : null, 'seed', iso(now - (rows.length - i) * 60000)));
}
function thread(username) {
  ensure();
  let rows = D.db.prepare('SELECT id,side,kind,body,meta,source,created_at FROM convo_msg WHERE username=? ORDER BY id').all(username);
  if (!rows.length) { seed(username); rows = D.db.prepare('SELECT id,side,kind,body,meta,source,created_at FROM convo_msg WHERE username=? ORDER BY id').all(username); }
  return rows.map((r) => { let m = null; try { m = r.meta ? JSON.parse(r.meta) : null; } catch (e) {} return { id: r.id, side: r.side, kind: r.kind, body: r.body, meta: m, source: r.source, at: r.created_at }; });
}
function add(username, side, kind, body, meta) {
  const ins = D.db.prepare('INSERT INTO convo_msg(username,side,kind,body,meta,source,created_at) VALUES(?,?,?,?,?,?,?)');
  const r = ins.run(username, side, kind, body, meta ? JSON.stringify(meta) : null, 'demo', new Date().toISOString());
  return { id: Number(r.lastInsertRowid), side, kind, body, meta: meta || null, source: 'demo', at: new Date().toISOString() };
}
function decisions() {
  try { return D.db.prepare('SELECT code,title,status,decided_on FROM sys_decisions WHERE code IS NOT NULL ORDER BY id DESC LIMIT 4').all(); } catch (e) { return []; }
}

// ===== EX-000061: مكان مفتاح مزوّد النموذج. المفتاح ميجيش في الكود ولا في git — من متغير بيئة أو صف إعدادات. =====
const ENVKEY = ['DIZIEL_ASSIST_KEY', 'DIZIEL_ASSIST_API_KEY', 'OPENAI_API_KEY'];
function setting(k) { try { const r = D.db.prepare('SELECT value FROM settings WHERE key=?').get(k); return r && r.value != null ? String(r.value) : null; } catch (e) { return null; } }
function provider() {
  const env = process.env || {};
  const pick = (names) => { for (const n of names) if (env[n]) return env[n]; return null; };
  const key = pick(ENVKEY) || setting('assistant_api_key');
  return {
    configured: !!key,
    key: key || '',
    name: pick(['DIZIEL_ASSIST_PROVIDER']) || setting('assistant_provider') || 'openai-compatible',
    base: String(pick(['DIZIEL_ASSIST_BASE_URL']) || setting('assistant_base_url') || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: pick(['DIZIEL_ASSIST_MODEL']) || setting('assistant_model') || '',
    from: pick(ENVKEY) ? 'env' : (setting('assistant_api_key') ? 'settings' : null)
  };
}
function status() {
  const p = provider();
  return { configured: p.configured, provider: p.configured ? p.name : null, model: p.model || null, source: p.from, ready: p.configured && !!p.model, decision: 'EX-000061' };
}
const SAMPLE_PREFIX = 'هذه عيّنة. والمساعد في انتظار مفتاح المزوّد — وأول ما يُضاف تأتي الردود من المزوّد نفسه حرفًا بعد حرف. ';
function sseHead(res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
}
function sse(res, obj) { try { res.write('data: ' + JSON.stringify(obj) + String.fromCharCode(10, 10)); } catch (e) {} }
function streamSample(res, text) {
  sseHead(res);
  const parts = String(text).match(/.{1,5}/gs) || [''];
  let i = 0;
  const tick = () => {
    if (i >= parts.length) { sse(res, { done: true, sample: true }); return res.end(); }
    sse(res, { delta: parts[i++] });
    setTimeout(tick, 20);
  };
  tick();
}
async function streamProvider(res, messages) {
  const p = provider();
  const url = new URL(p.base + '/chat/completions');
  const lib = url.protocol === 'http:' ? require('node:http') : require('node:https');
  sseHead(res);
  const body = JSON.stringify({ model: p.model, stream: true, messages });
  const req = lib.request({ hostname: url.hostname, port: url.port || (url.protocol === 'http:' ? 80 : 443), path: url.pathname + url.search, method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + p.key, Accept: 'text/event-stream' } }, (r) => {
    if (r.statusCode !== 200) { sse(res, { error: 'المزوّد رفض الطلب (' + r.statusCode + ')', error_en: 'The provider rejected the request (' + r.statusCode + ')' }); return res.end(); }
    let buf = '';
    r.on('data', (ch) => {
      buf += ch.toString('utf8');
      let idx;
      while ((idx = buf.indexOf(String.fromCharCode(10))) >= 0) {
        const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
        if (line.indexOf('data:') !== 0) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') { sse(res, { done: true }); return res.end(); }
        try { const j = JSON.parse(data); const d = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content; if (d) sse(res, { delta: d }); } catch (e) {}
      }
    });
    r.on('end', () => { sse(res, { done: true }); try { res.end(); } catch (e) {} });
  });
  req.on('error', () => { sse(res, { error: 'تعذر الوصول للمزوّد', error_en: 'Could not reach the provider' }); try { res.end(); } catch (e) {} });
  req.end(body);
}

async function route({ req, res, p, method, u, send, readBody }) {
  if (p[0] !== 'convo') return false;
  if (!u) return send(res, 401, { error: 'سجّل الدخول' }), true;
  ensure();
  if (p[1] === 'status' && method === 'GET') return send(res, 200, status()), true;
  if (p[1] === 'nav' && method === 'GET') return send(res, 200, { items: nav(u), decision: DECISION, assistant: 'demo' }), true;
  if (!P.can(u, 'conversation', 'view')) return send(res, 403, { error: 'شاشة المحادثة ليست من صلاحيتك.' }), true;
  if (p[1] === 'thread' && method === 'GET') return send(res, 200, { messages: thread(u.username), decision: DECISION, assistant: 'demo', decisions: decisions() }), true;
  if (p[1] === 'send' && method === 'POST') {
    const b = await readBody(req);
    const text = String((b && b.body) || '').trim().slice(0, 2000);
    if (!text) return send(res, 400, { error: 'الرسالة فاضية' }), true;
    const mine = add(u.username, 'user', 'text', text, null);
    const reply = add(u.username, 'assistant', 'text', fakeReply(text), { sample: true });
    return send(res, 200, { messages: [mine, reply], assistant: 'demo' }), true;
  }
  if (p[1] === 'stream' && method === 'POST') { const b = await readBody(req); const text = String((b && b.body) || '').trim().slice(0, 2000); if (!text) return send(res, 400, { error: 'الرسالة فاضية' }), true; add(u.username, 'user', 'text', text, null); const pv = provider(); if (pv.configured && pv.model) { const hist = thread(u.username).slice(-12).map((m) => ({ role: m.side === 'user' ? 'user' : 'assistant', content: String(m.body || '') })); streamProvider(res, hist); return true; } streamSample(res, SAMPLE_PREFIX + fakeReply(text)); return true; }
  if (p[1] === 'decisions' && method === 'GET') return send(res, 200, { rows: decisions() }), true;
  return false;
}

module.exports = { route, ensure, DECISION, screens, nav, status, provider };
