'use strict';
// ============================================================================
// drvtraining.js — تدريب واختبار السواقين (بند «تدريب واختبار السواقين»)
//
// اللي كان موجود بالاسم التاني: ملف السائق (drivers) وتقييمه (power / power_label)،
// ودليل التصرفات (disputeguide.js)، وأدلة الأدوار (guide.js). اللي كان ناقص: **محتوى تدريب
// واختبار بنتيجة على ملف السواق** — مفيش ولا سؤال ولا نتيجة مربوطة بالسجل.
//
// القواعد:
//   - المحتوى وحدة تدريب (TM) فيها نص وسؤال/أسئلة، ونسبة نجاح. الوحدة تقدر تتقفل (active=0)
//     وبتختفي من السواق من غير ما تتشالش (تاريخ النتائج بيفضل).
//   - الاختبار بيتصحح على السيرفر (grade) — الإجابة الصح مابتتبعتش للسواق في الأسئلة.
//   - النتيجة بتتسجل في training_attempts وبتتكتب على ملف السواق (training_state / training_score /
//     training_at). «مجتاز» = عدّى كل الوحدات المفتوحة، غير كده «قيد التدريب».
//   - السواق يشوف وحداته ونتائجه بس (سجل السواق بتاعه هو من الجلسة، مش من الطلب).
//
//   GET  /api/training/modules              الوحدات (ستاف: كلها / سواق: المفتوحة)
//   POST /api/training/modules              إنشاء وحدة { code?, title, title_en?, body?, questions, pass_score? }
//   POST /api/training/modules/:code/off    إيقاف وحدة { reason? }
//   POST /api/training/:module/attempt      السواق يقدّم إجابات { answers:[…] }
//   GET  /api/training/me                   السواق: وحداته ونتائجه وحالته
//   GET  /api/training/driver/:code         ستاف: ملف تدريب سواق
// ============================================================================
const D = require('./db');
const NT = require('./notify');

const STAFF_READ = ['admin', 'executive', 'operations', 'ops_mgr', 'fleet_mgr', 'data', 'reviewer', 'reports'];
const STAFF_WRITE = ['admin', 'executive', 'operations', 'ops_mgr', 'data'];
const PASS_DEFAULT = 70;

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const need = (u, roles, msg) => { if (!u || !roles.includes(u.role)) throw forbid(msg); };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);

D.db.exec(`CREATE TABLE IF NOT EXISTS training_modules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  title_en TEXT,
  body TEXT,
  body_en TEXT,
  questions TEXT NOT NULL,
  pass_score INTEGER NOT NULL DEFAULT 70,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT,
  updated_at TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS training_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  driver TEXT NOT NULL,
  module TEXT NOT NULL,
  score INTEGER NOT NULL,
  passed INTEGER NOT NULL DEFAULT 0,
  answers TEXT,
  at TEXT,
  by TEXT,
  created_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS training_attempts_driver ON training_attempts(driver, module)');
for (const [c, t] of [['training_state', 'TEXT'], ['training_score', 'INTEGER'], ['training_at', 'TEXT']]) {
  try { D.db.exec('ALTER TABLE drivers ADD COLUMN ' + c + ' ' + t); } catch (e) { /* العمود موجود */ }
}

function nextCode(table, prefix) {
  const r = D.db.prepare(`SELECT code FROM ${table} WHERE code LIKE '${prefix}-%' ORDER BY id DESC LIMIT 1`).get();
  const n = r ? (parseInt(String(r.code).slice(prefix.length + 1), 10) || 0) + 1 : 1;
  return prefix + '-' + String(n).padStart(4, '0');
}

// ---------- التصحيح (منطق نقي — بيختبر لوحده) ----------
// questions: [{ q, q_en?, options:[…], answer: <فهرس> }] — answers: [<فهرس> أو نص الخيار]
function grade(questions, answers, passScore) {
  const qs = Array.isArray(questions) ? questions : [];
  const ans = Array.isArray(answers) ? answers : [];
  const wrong = [];
  let right = 0;
  qs.forEach((q, i) => {
    const want = q && q.answer;
    const got = ans[i];
    const ok = (typeof want === 'number' && Number(got) === want) || (typeof want === 'string' && String(got) === want);
    if (ok) right++; else wrong.push(i + 1);
  });
  const score = qs.length ? Math.round((right / qs.length) * 100) : 0;
  const pass = Number(passScore) > 0 ? Number(passScore) : PASS_DEFAULT;
  return { score, passed: score >= pass, right, total: qs.length, wrong, pass_score: pass };
}

// الأسئلة اللي بتتبعت للسواق: من غير الإجابة الصح
function publicQuestions(questions) {
  return (Array.isArray(questions) ? questions : []).map((q) => ({ q: q && q.q, q_en: (q && q.q_en) || null, options: (q && Array.isArray(q.options)) ? q.options.slice() : [] }));
}

function parseQ(s) { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function moduleRow(code) { return D.db.prepare('SELECT * FROM training_modules WHERE code=?').get(String(code || '')) || null; }
function modules(activeOnly) { const rows = D.db.prepare('SELECT * FROM training_modules ORDER BY id').all(); return activeOnly ? rows.filter((r) => Number(r.active) === 1) : rows; }
function attemptsOf(driver) { return D.db.prepare('SELECT * FROM training_attempts WHERE driver=? ORDER BY id DESC').all(String(driver || '')); }

function createModule(b, u) {
  need(u, STAFF_WRITE, 'إنشاء وحدة تدريب للتشغيل والأسطول والإدارة');
  const title = clip(b && b.title, 200);
  if (!title) throw err('اكتب عنوان وحدة التدريب');
  const questions = Array.isArray(b && b.questions) ? b.questions : null;
  if (!questions || !questions.length) throw err('الوحدة لازم فيها سؤال واحد على الأقل');
  if (questions.length > 100) throw err('١٠٠ سؤال أقصى في الوحدة');
  for (const [i, q] of questions.entries()) {
    if (!q || !clip(q.q, 400)) throw err('السؤال رقم ' + (i + 1) + ' فاضي');
    if (!Array.isArray(q.options) || q.options.length < 2) throw err('السؤال رقم ' + (i + 1) + ' لازم يكون فيه اختيارين على الأقل');
    if (!(typeof q.answer === 'number' && q.answer >= 0 && q.answer < q.options.length)) throw err('السؤال رقم ' + (i + 1) + ': الإجابة الصح لازم تكون رقم اختيار صحيح');
  }
  const pass = Number(b && b.pass_score);
  const code = nextCode('training_modules', 'TM');
  D.db.prepare('INSERT INTO training_modules(code,title,title_en,body,body_en,questions,pass_score,active,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,1,?,?,?)')
    .run(code, title, clip(b && b.title_en, 200) || null, clip(b && b.body, 8000) || null, clip(b && b.body_en, 8000) || null, JSON.stringify(questions), Number.isFinite(pass) && pass > 0 && pass <= 100 ? Math.round(pass) : PASS_DEFAULT, (u && u.username) || null, D.now(), D.now());
  try { D.audit((u && u.username) || 'system', 'training_module_create', 'training', code, { title, questions: questions.length }); } catch (e) { }
  return moduleRow(code);
}
function deactivate(code, b, u) {
  need(u, STAFF_WRITE, 'إيقاف وحدة تدريب للتشغيل والأسطول والإدارة');
  const m = moduleRow(code); if (!m) throw nf('وحدة التدريب غير موجودة');
  D.db.prepare('UPDATE training_modules SET active=0, updated_at=? WHERE code=?').run(D.now(), m.code);
  try { D.audit((u && u.username) || 'system', 'training_module_off', 'training', m.code, { reason: clip(b && b.reason, 200) }); } catch (e) { }
  return moduleRow(m.code);
}

// ---------- السواق ----------
function driverOf(u) {
  if (!u) return null;
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  // SELF-READ (٣١ ديسمبر ٢٠٢٦): صف المتصل نفسه — بيتخطى فلتر التيست (forSelfRead). مفيش قايمة ولا عدّ.
  try { const _q = () => D.db.prepare('SELECT code, name, user_id, training_state, training_score, training_at FROM drivers WHERE user_id=?').get(Number(u.id)) || null; return D.forSelfRead ? D.forSelfRead(_q) : _q(); } catch (e) { return null; }
}
// TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
function driverByCode(code) { try { return D.db.prepare('SELECT code, name, user_id, training_state, training_score, training_at FROM drivers WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }

function summaryFor(driverCode) {
  const d = driverByCode(driverCode); if (!d) throw nf('السواق غير موجود');
  const act = modules(true);
  const atts = attemptsOf(driverCode);
  const best = {};
  for (const a of atts) { const cur = best[a.module]; if (!cur || Number(a.score) > Number(cur.score)) best[a.module] = a; }
  const rows = act.map((m) => { const bq = best[m.code] || null; return { code: m.code, title: m.title, title_en: m.title_en, pass_score: m.pass_score, best_score: bq ? bq.score : null, passed: bq ? !!bq.passed : false, at: bq ? bq.at : null }; });
  const passedAll = rows.length > 0 && rows.every((r) => r.passed);
  const state = !rows.length ? 'مفيش وحدات' : (passedAll ? 'مجتاز' : 'قيد التدريب');
  return { driver: d.code, name: d.name, state, modules: rows, attempts: atts.length };
}

function syncDriver(driverCode) {
  const s = summaryFor(driverCode);
  const scores = s.modules.map((m) => m.best_score).filter((x) => x != null);
  const score = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  try { D.db.prepare('UPDATE drivers SET training_state=?, training_score=?, training_at=? WHERE code=?').run(s.state, score, D.now(), driverCode); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'drvtraining.js:syncDriver' }); } catch (x) { } }
  return s;
}

function attempt(moduleCode, b, u) {
  const d = driverOf(u);
  if (!d) throw forbid('الاختبار لحساب سواق مربوط بسجل سواق');
  const m = moduleRow(moduleCode);
  if (!m) throw nf('وحدة التدريب غير موجودة');
  if (Number(m.active) !== 1) throw err('الوحدة ' + m.code + ' متوقفة');
  const answers = Array.isArray(b && b.answers) ? b.answers : null;
  if (!answers) throw err('مفيش إجابات في الطلب');
  const qs = parseQ(m.questions);
  const g = grade(qs, answers, m.pass_score);
  const code = nextCode('training_attempts', 'TA');
  D.db.prepare('INSERT INTO training_attempts(code,driver,module,score,passed,answers,at,by,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(code, d.code, m.code, g.score, g.passed ? 1 : 0, JSON.stringify(answers), D.now(), (u && u.username) || null, D.now());
  const s = syncDriver(d.code);
  try { D.audit((u && u.username) || 'system', 'training_attempt', 'drivers', d.code, { module: m.code, score: g.score, passed: g.passed }); } catch (e) { }
  try {
    const ids = NT.staff(['operations', 'ops_mgr', 'fleet_mgr']);
    if (ids && ids.length) NT.safe(() => NT.notify(ids, {
      title: (g.passed ? 'السواق اجتاز: ' : 'السواق مااجتازش: ') + (d.name || d.code),
      title_en: (g.passed ? 'Driver passed: ' : 'Driver failed: ') + (d.name || d.code),
      body: m.title + ' — ' + g.score + '٪ (النجاح ' + g.pass_score + '٪). حالته: ' + s.state,
      body_en: m.title + ' — ' + g.score + '% (pass ' + g.pass_score + '%).',
      url: '/staff/#/drivers/' + encodeURIComponent(d.code), type: 'training', tag: 'ta-' + code,
    }));
  } catch (e) { }
  return Object.assign({ attempt: code }, g, { module: m.code, driver: d.code, state: s.state });
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'training') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');

  // سواق (تطبيق السواق) أو حساب بوابة بسجل سواق
  const drv = driverOf(u);
  if (drv && !STAFF_READ.includes(u.role)) {
    if (method === 'GET' && p[1] === 'me' && !p[2]) {
      const s = summaryFor(drv.code);
      const list = modules(true).map((m) => { const bq = attemptsOf(drv.code).find((a) => a.module === m.code) || null; return { code: m.code, title: m.title, title_en: m.title_en, body: m.body, body_en: m.body_en, questions: publicQuestions(parseQ(m.questions)), pass_score: m.pass_score, best_score: bq ? bq.score : null, passed: bq ? !!bq.passed : false }; });
      send(ctx.res, 200, { driver: drv.code, name: drv.name, state: s.state, modules: list }); return true;
    }
    if (method === 'POST' && p[1] && p[2] === 'attempt') { send(ctx.res, 200, attempt(decodeURIComponent(p[1]), await readBody(ctx.req), u)); return true; }
    throw forbid('شاشة التدريب للسواق: وحداته واختباره بس');
  }

  if (!STAFF_READ.includes(u.role)) throw forbid('التدريب للتشغيل والأسطول والإدارة');
  if (method === 'GET' && p[1] === 'modules' && !p[2]) { send(ctx.res, 200, { rows: modules(false).map((m) => Object.assign({}, m, { questions: publicQuestions(parseQ(m.questions)), questions_count: parseQ(m.questions).length })) }); return true; }
  if (method === 'POST' && p[1] === 'modules' && !p[2]) { if (!STAFF_WRITE.includes(u.role)) throw forbid('إنشاء وحدة تدريب للتشغيل والأسطول والإدارة'); send(ctx.res, 200, createModule(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[1] === 'modules' && p[3] === 'off') { if (!STAFF_WRITE.includes(u.role)) throw forbid('إيقاف وحدة تدريب للتشغيل والأسطول والإدارة'); send(ctx.res, 200, deactivate(decodeURIComponent(p[2]), await readBody(ctx.req), u)); return true; }
  if (method === 'GET' && p[1] === 'driver' && p[2]) { send(ctx.res, 200, summaryFor(decodeURIComponent(p[2]))); return true; }
  return false;
}

module.exports = { route, grade, publicQuestions, createModule, deactivate, attempt, summaryFor, modules, moduleRow, attemptsOf, driverOf, PASS_DEFAULT, STAFF_READ, STAFF_WRITE };
