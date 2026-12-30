'use strict';
// test/overload-decree-907-1229.test.js — OVERLOAD-DECREE-907 على قاعدة حقيقية (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس: شرائح القرار ٩٠٧ (٣٥/٥٠/١٠٠) بتطلع رقم الغرامة الصح · منع الكوبري فوق ٢٥٪ بإجراء من الإعدادات
// ('flag' افتراضي يعدّي ويسجّل، 'block' يرفض) · النولون المكافئ استرشادي ومش بيغيّر أي سعر.
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const madeStub = !fs.existsSync(dbPath);
if (madeStub) fs.writeFileSync(dbPath, 'module.exports = {};\n');

// إعدادات حقيقية في جدول settings — مش كائن مكتوب في التيست
db.exec('CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT)');
const AUDITS = [];
function getSettings() {
  const out = {};
  for (const r of db.prepare('SELECT k, v FROM settings').all()) {
    try { out[r.k] = JSON.parse(r.v); } catch (e) { out[r.k] = r.v; }
  }
  return out;
}
const stub = {
  db, now: () => new Date().toISOString(),
  tx: (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  audit: (who, action, entity, code, extra) => { AUDITS.push({ who, action, entity, code, extra }); },
  noTest: () => '', getSettings, setSetting: (k, v) => db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run(k, JSON.stringify(v)),
  bump: () => {},
  getRow: (t, code) => { try { return db.prepare('SELECT * FROM ' + t + ' WHERE code=?').get(code) || null; } catch (e) { return null; } },
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const A = require('../axleload');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

(async () => {
  // ---------- الشرائح ----------
  const cfg = A.decree();
  ok('القرار مفعّل', cfg.enabled === true, cfg.enabled);
  ok('استرشادي', cfg.advisory === true, cfg.advisory);
  ok('٣ شرائح: ٣٥ · ٥٠ · ١٠٠', JSON.stringify(cfg.brackets.map((b) => b.egp_per_ton)) === '[35,50,100]', cfg.brackets);
  ok('منع الكوبري على ٢٥٪', cfg.bridge_ban_pct === 25, cfg.bridge_ban_pct);

  // المثال المرجعي: حد ٢٠ طن · زيادة ٦ أطنان = ٣٠٪
  ok('غرامة ٦ أطنان على حد ٢٠ = ٣٢٠ جنيه', A.feeFromBrackets(6, 20, cfg) === 320, A.feeFromBrackets(6, 20, cfg));
  const a30 = A.assess(26000, 20000);
  ok('assess: ٣٢٠ جنيه', a30.fee_egp === 320, a30.fee_egp);
  ok('assess: band=fine', a30.band === 'fine', a30.band);
  ok('assess: الزيادة ٣٠٪', a30.over_pct === 30, a30.over_pct);
  ok('assess: الكوبري ممنوع (فوق ٢٥٪)', a30.bridge_banned === true, a30.bridge_banned);
  ok('assess: شرائح مطبقة', a30.brackets_applied === true, a30.brackets_applied);
  const a275 = A.assess(25500, 20000);
  ok('٢٧٫٥٪ = ٢٧٠ جنيه', a275.fee_egp === 270, a275.fee_egp);
  ok('٢٧٫٥٪ الكوبري ممنوع', a275.bridge_banned === true, a275.bridge_banned);
  const a20 = A.assess(24000, 20000);
  ok('٢٠٪ = ٧٠ + ١٠٠ = ١٧٠ جنيه', a20.fee_egp === 170, a20.fee_egp);
  ok('٢٠٪ الكوبري مسموح', a20.bridge_banned === false, a20.bridge_banned);
  ok('٢٠٪ الحالة NONE', a20.bridge_state === 'NONE', a20.bridge_state);
  const a4 = A.assess(21000, 20000);
  ok('٥٪ زيادة = إعفاء كامل', a4.band === 'grace' && a4.fee_egp === 0, { band: a4.band, fee: a4.fee_egp });

  // ---------- إجراء الكوبري من الإعدادات ----------
  ok('الافتراضي flag من غير صف في الإعدادات', A.bridgeAction() === 'flag' && db.prepare('SELECT COUNT(*) c FROM settings').get().c === 0, A.bridgeAction());
  ok('الافتراضي: الحالة FLAG', a30.bridge_state === 'FLAG', a30.bridge_state);
  db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run('overload_bridge_action', JSON.stringify('block'));
  ok('الإعداد block بيتقرا', A.bridgeAction() === 'block', A.bridgeAction());
  ok('block: الحالة BLOCK', A.assess(26000, 20000).bridge_state === 'BLOCK', A.assess(26000, 20000).bridge_state);
  db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run('overload_bridge_action', JSON.stringify('flag'));
  ok('رجوع flag', A.assess(26000, 20000).bridge_state === 'FLAG', null);
  db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run('overload_bridge_action', JSON.stringify('كلام فاضي'));
  ok('قيمة غلط = الافتراضي flag', A.bridgeAction() === 'flag', A.bridgeAction());
  db.prepare('DELETE FROM settings WHERE k=?').run('overload_bridge_action');

  // ---------- النولون المكافئ ----------
  ok('نولون ٣٠٠٠ على ٢٠ طن = ١٥٠ للطن', A.tonEquivalent(3000, 20) === 150, A.tonEquivalent(3000, 20));
  ok('حمولة صفر = null', A.tonEquivalent(3000, 0) === null, A.tonEquivalent(3000, 0));
  const call = async (segments, query) => {
    const out = { status: null, body: null };
    const ctx = {
      p: segments, method: 'GET', u: { username: 'ops1', role: 'operations' }, req: { url: '/api/' + segments.join('/') + (query ? '?' + query : '') },
      res: {}, send: (res, s, o) => { out.status = s; out.body = o; return true; },
      bad: (m) => { out.bad = m; }, forbid: (m) => { out.forbid = m; },
    };
    await A.route(ctx);
    return out;
  };
  const te = await call(['axleload', 'ton-equivalent'], 'freight=3000&tons=20');
  ok('راوت النولون رجع 200', te.status === 200, te);
  ok('الرقم ١٥٠ للطن', te.body && te.body.per_ton === 150, te.body);
  ok('معلّم استرشادي', te.body && te.body.advisory === true && /استرشادي/.test(te.body.note), te.body && te.body.note);
  const teBad = await call(['axleload', 'ton-equivalent'], 'freight=0&tons=20');
  ok('نولون صفر = رفض', !!teBad.bad, teBad);

  // ---------- gateOp: block يرفض · flag يعدي ويسجّل ----------
  db.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, truck TEXT, tons REAL, load_weight REAL, status TEXT)');
  db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY, axle_config TEXT, gross_kg REAL, empty_kg REAL)');
  db.exec('CREATE TABLE axle_configs (code TEXT PRIMARY KEY, seq INTEGER, title TEXT, vehicle TEXT, axles_json TEXT, axle_count INTEGER, printed_tons REAL, axle_sum REAL, verified INTEGER, note TEXT, active INTEGER, created_at TEXT, updated_at TEXT)');
  db.prepare('INSERT INTO axle_configs (code,seq,title,vehicle,axles_json,axle_count,printed_tons,axle_sum,verified,active) VALUES (?,?,?,?,?,?,?,?,?,?)').run('A01', 1, 'محورين', 'قلاب', '[7,13]', 2, 20, 20, 1, 1);
  db.prepare('INSERT INTO trucks (code, axle_config, gross_kg, empty_kg) VALUES (?,?,?,?)').run('TR-1', 'A01', 20000, 8000);
  db.prepare('INSERT INTO operations (code, truck, tons, status) VALUES (?,?,?,?)').run('OP-1', 'TR-1', 18, 'planned');   // ٨ + ١٨ = ٢٦ طن إجمالي على حد ٢٠ = ٣٠٪

  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const full = db.prepare("SELECT * FROM operations WHERE code='OP-1'").get();
  const rowBefore = JSON.stringify(db.prepare("SELECT * FROM operations WHERE code='OP-1'").get());

  // ---------- flag: النقلة بتعدي وبتتسجل ----------
  AUDITS.length = 0;
  const flagged = A.gateOp(full, { username: 'ops1' }, bad);
  ok('flag: النقلة عدّت', !!flagged, flagged);
  ok('flag: الحمولة اتقرأت صح (مش no_tare)', flagged && flagged.band === 'fine', flagged && flagged.band);
  ok('flag: الوزن الإجمالي ٢٦ طن', flagged && flagged.weight === 26, flagged && flagged.weight);
  ok('flag: الحد ٢٠ طن', flagged && flagged.limit === 20, flagged && flagged.limit);
  ok('flag: الزيادة ٣٠٪', flagged && flagged.pct === 30, flagged && flagged.pct);
  ok('flag: الغرامة ٣٢٠', flagged && flagged.fee_egp === 320, flagged && flagged.fee_egp);
  ok('flag: حالة الكوبري FLAG', flagged && flagged.bridge_state === 'FLAG', flagged && flagged.bridge_state);
  ok('flag: سجل مراجعة تشغيل', AUDITS.some((x) => x.action === 'axle_bridge_flag' && /كوبري/.test(x.extra.note || '')), AUDITS.map((x) => x.action));
  ok('flag: صف النقلة ما اتغيّرش', JSON.stringify(db.prepare("SELECT * FROM operations WHERE code='OP-1'").get()) === rowBefore, null);

  // ---------- block: النقلة بتترفض وصفها ما بيتغيّرش ----------
  db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run('overload_bridge_action', JSON.stringify('block'));
  AUDITS.length = 0;
  let threw = null;
  try { A.gateOp(full, { username: 'ops1' }, bad); } catch (e) { threw = e; }
  ok('block: النقلة اترفضت', !!threw && threw.status === 400, threw && threw.message);
  ok('block: الرسالة بتقول كوبري والنسبة', !!threw && /كوبري/.test(threw.message) && /30%/.test(threw.message) && /25/.test(threw.message), threw && threw.message);
  ok('block: صف النقلة زي ما هو بالحرف', JSON.stringify(db.prepare("SELECT * FROM operations WHERE code='OP-1'").get()) === rowBefore, db.prepare("SELECT * FROM operations WHERE code='OP-1'").get());
  ok('block: سجل منع', AUDITS.some((x) => x.action === 'axle_bridge_block'), AUDITS.map((x) => x.action));
  ok('block: مفيش سجل flag', !AUDITS.some((x) => x.action === 'axle_bridge_flag'), AUDITS.map((x) => x.action));

  // ---------- نفس الحالة من بوابة الوزن ----------
  let threwW = null;
  try { A.gateWeigh(full, 18, 'ops1', bad); } catch (e) { threwW = e; }
  ok('block: بوابة الوزن بترفض كمان', !!threwW && threwW.status === 400 && /كوبري/.test(threwW.message), threwW && threwW.message);
  ok('block: صف النقلة لسه زي ما هو بعد بوابة الوزن', JSON.stringify(db.prepare("SELECT * FROM operations WHERE code='OP-1'").get()) === rowBefore, null);

  // ---------- رجوع flag: نفس النقلة بتعدي ----------
  db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run('overload_bridge_action', JSON.stringify('flag'));
  const flagged2 = A.gateOp(full, { username: 'ops1' }, bad);
  ok('رجوع flag: النقلة عدّت تاني', !!flagged2 && flagged2.bridge_state === 'FLAG', flagged2 && flagged2.bridge_state);
  db.prepare('DELETE FROM settings WHERE k=?').run('overload_bridge_action');

  // ---------- نقلة زيادة بسيطة: مفيش كوبري ----------
  db.prepare("UPDATE operations SET tons=12 WHERE code='OP-1'").run();   // ٨ + ١٢ = ٢٠ = الحد بالظبط
  const okRow = A.gateOp(db.prepare("SELECT * FROM operations WHERE code='OP-1'").get(), { username: 'ops1' }, bad);
  ok('عند الحد بالظبط: مفيش منع كوبري', !!okRow && okRow.bridge_state === 'NONE', okRow && okRow.bridge_state);
  db.prepare("UPDATE operations SET tons=18 WHERE code='OP-1'").run();

  // ---------- الرسايل قوالب كاملة مش أجزاء ----------
  ok('قالب منع الكوبري كامل بمتغيّراته', /\{pct\}/.test(A.MSG.BRIDGE_BLOCK) && /\{limit\}/.test(A.MSG.BRIDGE_BLOCK) && /\{ban\}/.test(A.MSG.BRIDGE_BLOCK), A.MSG.BRIDGE_BLOCK);
  const filled = A.fill(A.MSG.BRIDGE_BLOCK, { pct: 30, limit: 20, ban: 25 });
  ok('التعبئة ما بتسيبش متغيّر فاضي', !/\{\w+\}/.test(filled), filled);
  ok('الرسالة النهائية جملة واحدة فيها الأرقام', /ممنوع كوبري/.test(filled) && /30%/.test(filled) && /20 طن/.test(filled) && /25%/.test(filled), filled);
  ok('قالب الوزن كامل', /\{weight\}/.test(A.MSG.BLOCK_WEIGH) && /\{allowed\}/.test(A.MSG.BLOCK_WEIGH), A.MSG.BLOCK_WEIGH);
  ok('قالب التحميل كامل', /\{weight\}/.test(A.MSG.BLOCK_OP) && /\{block\}/.test(A.MSG.BLOCK_OP), A.MSG.BLOCK_OP);
  ok('سلّم الحالات قوالب', /\{grace\}/.test(A.MSG.LADDER_GRACE) && /\{allow\}/.test(A.MSG.LADDER_BLOCK), A.MSG.LADDER_GRACE);

  // ---------- meta بيوري الإجراء الحالي ----------
  const m = A.meta();
  ok('meta فيه إجراء الكوبري', m.overload_bridge_action === 'flag', m.overload_bridge_action);

  if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
  console.log('OVERLOAD-DECREE-907 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  try { if (madeStub) fs.unlinkSync(dbPath); } catch (e) { /* noop */ }
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
