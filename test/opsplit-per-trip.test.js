"use strict";
// test/opsplit-per-trip.test.js — 2026-12-30: أُعيدت كتابته على **العلاقات** لا الأرقام.
//   السبب: النسب اتغيرت ٣ مرات (٢١-٢٥ ديسمبر ٣/٢٠/٢ · ٢٦ ديسمبر admin من الإعدادات · ٢٨ ديسمبر العمولة = الباقي).
//   الرقم بيتجمّد ويتكسر؛ العلاقة بتفضل صح مهما اتغيرت النسبة.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const BASE = path.join(ROOT, "..", "dz-tmp");
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, "dz-test-opsplit-"));
fs.writeFileSync(path.join(DIR, ".drill"), "1");
const HOME = path.join(DIR, "home"); fs.mkdirSync(HOME, { recursive: true });
process.env.NODE_ENV = "test"; process.env.DATA_DIR = DIR; process.env.HOME = HOME;
process.env.TMPDIR = BASE; process.env.BOOTFP_STORE = path.join(HOME, ".dz-security", "bootfp.json");

const D = require("../db");
const TS = require("../tripsplit");
const PL = require("../pricelayer");
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const CASES = [
  { label: "١٠ آلاف افتراضي", args: [10000, "single", null, 0] },
  { label: "٢٥ ألف افتراضي", args: [25000, "single", null, 0] },
  { label: "١٠ آلاف تخصيص ١٠/٥/٥", args: [10000, "single", null, 0, { admin_pct: 0.10, comm_pct: 0.05, agent_pct: 0.05 }] },
  { label: "١٠ آلاف من غير وكيل", args: [10000, "single", null, 0, { admin_pct: 0.03, comm_pct: 0.07, agent_pct: 0 }] },
  { label: "١٠ آلاف بأقصى نسبة", args: [10000, "single", null, 0, { admin_pct: 0.25, comm_pct: 0.25, agent_pct: 0.10 }] },
];

test("١) الإداري فوق السعر: invoice = price + admin", () => {
  for (const c of CASES) {
    const s = PL.splitPrice(...c.args);
    assert.strictEqual(r2(s.base), r2(s.price + s.admin), c.label + " · base");
    assert.strictEqual(r2(s.invoice), r2(s.price + s.admin), c.label + " · invoice");
    assert.strictEqual(r2(s.admin), r2(s.price * s.admin_pct), c.label + " · admin = price × pct");
  }
});

test("٢) مفيش قرش بيضيع ومفيش قرش بيتحسب مرتين", () => {
  for (const c of CASES) {
    const s = PL.splitPrice(...c.args);
    const sum = r2(s.cost_budget + s.insurance_reserved + s.agent + s.comm);
    assert.strictEqual(sum, r2(s.price + s.admin), c.label + " · المجموع " + sum + " لازم يساوي " + r2(s.price + s.admin));
  }
});

test("٣) العمولة = الباقي (قاعدة ٢٨ ديسمبر): comm = dizel_take", () => {
  for (const c of CASES) {
    const s = PL.splitPrice(...c.args);
    assert.strictEqual(r2(s.comm), r2(s.dizel_take), c.label + " · comm = dizel_take");
    assert.strictEqual(r2(s.dizel_take), r2(s.price + s.admin - (s.cost_budget + s.insurance_reserved) - s.agent), c.label + " · الباقي بعد العربية والوكيل");
  }
});

test("٤) نصيب العربية = owner_net = cost_budget", () => {
  for (const c of CASES) {
    const s = PL.splitPrice(...c.args);
    assert.strictEqual(r2(s.owner_net), r2(s.cost_budget), c.label + " · owner_net");
    assert.ok(s.cost_budget >= 0, c.label + " · نصيب العربية مش سالب");
  }
});

test("٥) التخصيص بيتقرا ومبيأثرش على غيره", () => {
  D.db.prepare("INSERT OR IGNORE INTO operations(code,status) VALUES('OP-TEST-A','جاري التنفيذ')").run();
  TS.setOverride("OP-TEST-A", { admin_fee_pct: 10, diesel_margin_pct: 5, agent_commission_pct: 5, reason: "اتفاق خاص" }, { username: "tester" });
  const a = TS.resolve("OP-TEST-A");
  assert.strictEqual(a.source, "trip", "التخصيص مصدره النقلة");
  assert.strictEqual(a.pct.admin_fee_pct, 0.10);
  const b = TS.resolve("OP-TEST-B");
  assert.strictEqual(b.source, "settings", "نقلة تانية على الإعدادات");
  assert.notStrictEqual(b.pct.admin_fee_pct, 0.10, "التخصيص ما سراش");
  const withOvr = PL.splitPrice(10000, "single", null, 0, { admin_pct: 0.10, comm_pct: 0.05, agent_pct: 0.05 });
  const plain = PL.splitPrice(10000, "single", null, 0);
  assert.notStrictEqual(r2(withOvr.admin), r2(plain.admin), "التخصيص بيغيّر الحساب فعلًا");
});

test("٦) الفاتورة بتقرا نسب النقلة وسلوك الفشل مسجّل (مش نص)", () => {
  const src = fs.readFileSync(path.join(ROOT, "invoices.js"), "utf8");
  assert.ok(/require\('\.\/tripsplit'\)/.test(src), "invoices بتحمّل tripsplit");
  assert.ok(/\.resolve\(/.test(src), "invoices بتنادي resolve");
  // ٢٠٢٦-١٢-٣٠: الفحص القديم كان بيدوّر على catch صامت في **الملف كله** فكان بيقع على
  //   IIFE مش متعلقة (request_expenses / parties / invoice_payments). الفحص الصح: حوالين نداء tripsplit نفسه.
  const at = src.indexOf("require('./tripsplit')");
  const win = src.slice(Math.max(0, at - 700), at + 700);
  assert.ok(/catch/.test(win), "حوالين نداء tripsplit فيه catch");
  assert.ok(/audit\(/.test(win), "فشل نداء tripsplit بيتسجل بـaudit — مش صامت");
  assert.ok(!/\{\s*return null;?\s*\}/.test(win), "الـcatch حوالين tripsplit مايرجّعش null بصمت");
});
