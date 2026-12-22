'use strict';
// test/fx-views.test.js — ٢٢ ديسمبر ٢٠٢٦ (قرار main): فيوهات مركز العملات.
//
// المشكلة: v_ledger_unified و v_fin_by_currency معرّفين في schema.sql من ٢١ ديسمبر، لكن db.js بيبني
// جزء من schema.sql بس، فالفيوهات مكانتش بتتعمل في أي مسار. fxcenter.js بيقرا منهم من غير حراسة،
// فمركز العملات كان بيرمي "no such table" على برود.
//
// التيست بيثبت تلات حاجات بالتنفيذ:
//   ١) النص في fx-views.js مطابق حرفيًا لنص schema.sql (مفيش SQL مكتوب من دماغ حد).
//   ٢) من غير الفيوهات fxcenter.build بيفشل (ده العيب اللي كان).
//   ٣) بعد ensure، fxcenter.build بيرجّع أرقام — والأرقام بتتطابق مع حساب مستقل محسوب بإيد في التيست.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const F = require('../fx-views');

function runChild(withFix) {
  const DIR = fs.mkdtempSync(path.join(BASE, 'dz-fx-'));
  fs.writeFileSync(path.join(DIR, '.drill'), '1');
  const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
  const code = `
const D = require('./db');
${withFix ? "require('./fx-views').ensure(D.db);" : ''}
// بيانات محسوبة بالإيد: EGP ١٠٠٠ معتمد · USD ١٠٠ بسعر ٥٠ · USD ٥٠ قبل السعر · USD ٢٥ ملغي · EGP ٧٠٠ بانتظار الاعتماد
const ins = D.db.prepare("INSERT INTO ledger(code,date,type,party,net,currency,void,review,is_test) VALUES(?,?,?,?,?,?,?,?,0)");
ins.run('L1','2026-12-02','فاتورة عميل','P1',1000,'EGP',null,'معتمد');
ins.run('L2','2026-12-02','فاتورة عميل','P1',100,'USD',null,'معتمد');
ins.run('L3','2026-11-01','فاتورة عميل','P2',50,'USD',null,'معتمد');
ins.run('L4','2026-12-03','فاتورة عميل','P2',25,'USD','نعم','معتمد');
ins.run('L5','2026-12-04','فاتورة عميل','P3',700,'EGP',null,'بانتظار الاعتماد');
// أعمدة fx_rates بتختلف بين المسارات، فبناخد الموجود فعلًا بدل ما نفترض
const have = new Set(D.db.prepare("SELECT name FROM pragma_table_info('fx_rates')").all().map((r) => r.name));
const row = { currency: 'USD', rate_date: '2026-12-01', rate_to_egp: 50, note: 't', is_test: 0, set_by: 'qa' };
const useCols = Object.keys(row).filter((k) => have.has(k));
D.db.prepare('INSERT INTO fx_rates(' + useCols.join(',') + ') VALUES(' + useCols.map(() => '?').join(',') + ')').run(...useCols.map((k) => row[k]));
const FX = require('./fxcenter');
let out = null, err = null;
try { out = FX.build({ url: '/api/fin/currency?test=0' }, 0); } catch (e) { err = String(e && e.message || e); }
console.log('RESULT=' + JSON.stringify({ out: out, err: err }));
`;
  const env = Object.assign({}, process.env, { NODE_ENV: 'test', DATA_DIR: DIR, HOME: HOME_DIR, TMPDIR: BASE, BOOTFP_STORE: path.join(HOME_DIR, '.dz-security', 'bootfp.json') });
  delete env.DZ_SRC_DB;
  const r = spawnSync(process.execPath, ['-e', code], { cwd: ROOT, env, encoding: 'utf8', timeout: 180000 });
  const m = String(r.stdout || '').match(/RESULT=(\{.*\})/);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  if (!m) throw new Error('الطفل مرجّعش نتيجة: ' + String(r.stdout || '').slice(0, 300) + ' | ' + String(r.stderr || '').slice(0, 500));
  return JSON.parse(m[1]);
}

function schemaBlocks() {
  const sql = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
  const grab = (name) => {
    const i = sql.indexOf('CREATE VIEW IF NOT EXISTS ' + name + ' AS');
    assert.ok(i >= 0, 'مفيش تعريف ' + name + ' في schema.sql');
    const j = sql.indexOf(';', i);
    return sql.slice(i, j + 1);
  };
  return { v_ledger_unified: grab('v_ledger_unified'), v_fin_by_currency: grab('v_fin_by_currency') };
}

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

test('نص الفيوهين في fx-views.js مطابق لنص schema.sql بالحرف', () => {
  const blocks = schemaBlocks();
  const joined = F.VIEWS.join('\n');
  for (const [name, sql] of Object.entries(blocks)) {
    assert.ok(joined.includes(sql), 'النص مش مطابق في ' + name);
  }
  assert.strictEqual(F.VIEWS.length, 2);
});

test('من غير الفيوهات fxcenter بيفشل — ده العيب اللي كان', () => {
  const r = runChild(false);
  assert.ok(r.err && /no such table/i.test(r.err), 'المتوقع فشل no such table، طلع: ' + JSON.stringify(r.err));
});

test('بعد ensure، fxcenter بيرجّع أرقام مطابقة للحساب المستقل', () => {
  const r = runChild(true);
  assert.strictEqual(r.err, null, 'لسه بيفشل: ' + JSON.stringify(r.err));
  assert.ok(r.out && Array.isArray(r.out.centers), 'مفيش centers في الرد: ' + JSON.stringify(r.out).slice(0, 300));
  const by = {};
  for (const c of r.out.centers) by[String(c.currency_code)] = c;

  // EGP: صف واحد حي من اتنين · ١٠٠٠ جنيه · مكتمل
  assert.ok(by.EGP, 'مفيش EGP: ' + JSON.stringify(r.out.centers));
  assert.strictEqual(by.EGP.n_rows, 2, 'EGP n_rows');
  assert.strictEqual(by.EGP.n_live, 1, 'EGP n_live');
  assert.strictEqual(by.EGP.total_original, 1000, 'EGP total_original');
  assert.strictEqual(by.EGP.total_egp, 1000, 'EGP total_egp');
  assert.strictEqual(by.EGP.n_uncovered, 0, 'EGP n_uncovered');
  assert.strictEqual(by.EGP.fx_status, 'مكتمل', 'EGP fx_status');
  assert.strictEqual(by.EGP.included_in_unified, true, 'EGP included_in_unified');

  // USD: ٣ صفوف · حي ٢ · ١٥٠ أصلي · ٥٠ غير مغطى (من غير سعر) · ٥٠٠٠ جنيه · ملغي ٢٥
  assert.ok(by.USD, 'مفيش USD: ' + JSON.stringify(r.out.centers));
  assert.strictEqual(by.USD.n_rows, 3, 'USD n_rows');
  assert.strictEqual(by.USD.n_live, 2, 'USD n_live');
  assert.strictEqual(by.USD.total_original, 150, 'USD total_original');
  assert.strictEqual(by.USD.uncovered_original, 50, 'USD uncovered_original');
  assert.strictEqual(by.USD.total_egp, 5000, 'USD total_egp — ١٠٠ دولار × ٥٠');
  assert.strictEqual(by.USD.n_uncovered, 1, 'USD n_uncovered');
  assert.strictEqual(by.USD.void_total, 25, 'USD void_total');
  assert.strictEqual(by.USD.fx_status, 'ناقص', 'USD fx_status');
  assert.strictEqual(by.USD.included_in_unified, false, 'USD included_in_unified');

  // حساب مستقل: الجنيه المغطى لازم يساوي مجموع net×rate المحسوب بالإيد = 100×50
  const rates = r.out.unified && r.out.unified.rates_used;
  assert.ok(Array.isArray(rates), 'مفيش rates_used');
  const usdRate = rates.find((x) => x.currency === 'USD');
  assert.ok(usdRate, 'USD مش في rates_used: ' + JSON.stringify(rates));
  assert.strictEqual(usdRate.rate, 50, 'سعر الدولار المستخدم');
  assert.strictEqual(usdRate.net_egp, 5000, 'صافي الدولار بالجنيه = ١٠٠ × ٥٠');
});
