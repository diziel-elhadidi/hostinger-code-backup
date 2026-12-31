'use strict';
// _flutterharness — قيادة تطبيق الستاف (Flutter Web) بمتصفح حقيقي.
//   Flutter بيرسم على canvas، فمفيش DOM للعناصر: بنضغط بالإحداثيات، وبعد ما نفعّل
//   شجرة الـsemantics (flt-semantics-placeholder) بنقرا aria-label ونضغط بالـlabel.
const H = require('./_browserharness.js');

const SEL = {
  user: { x: 640, y: 196 }, pass: { x: 640, y: 256 }, login: { x: 640, y: 324 },
  locOk: { x: 325, y: 860 },   // «موافق» على شاشة الموقع
};

async function waitFor(fn, ms, step) {
  const t0 = Date.now(); const s = step || 300;
  while (Date.now() - t0 < (ms || 15000)) { try { if (await fn()) return true; } catch (e) { } await H.sleep(s); }
  return false;
}

async function enableSemantics(page) {
  await page.evaluate(() => { const p = document.querySelector('flt-semantics-placeholder'); if (p) p.click(); });
  await H.sleep(1200);
}

// الدخول: بنكتب بالإحداثيات لأن Flutter مبيخلقش input إلا وقت التركيز
async function login(s, page, o) {
  const opt = o || {};
  await page.mouse.click(SEL.user.x, SEL.user.y); await H.sleep(300);
  await page.keyboard.type(opt.username || 'melhadidi', { delay: 25 });
  await page.mouse.click(SEL.pass.x, SEL.pass.y); await H.sleep(300);
  await page.keyboard.type(opt.password || s.password, { delay: 25 });
  await page.mouse.click(SEL.login.x, SEL.login.y);
  await H.sleep(opt.settle || 7000);
  // شاشة الموقع (تظهر مرة واحدة) — «موافق» أو «مش موافق»
  if (!opt.keepLocation) { await page.mouse.click(SEL.locOk.x, SEL.locOk.y); await H.sleep(4000); }
  await enableSemantics(page);
  return page;
}

async function sem(page) {
  return page.evaluate(() => [...document.querySelectorAll('flt-semantics')]
    .map(e => ({ role: e.getAttribute('role') || '', label: (e.getAttribute('aria-label') || '').trim() }))
    .filter(x => x.label));
}

async function labels(page) { return (await sem(page)).map(x => x.label); }

async function clickLabel(page, text) {
  const box = await page.evaluate((t) => {
    const el = [...document.querySelectorAll('flt-semantics')].find(e => ((e.getAttribute('aria-label') || '').indexOf(t) >= 0));
    if (!el) return null; const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  }, text);
  if (!box) return false;
  await page.mouse.click(box.x, box.y); await H.sleep(1800);
  return true;
}

// شريط التابات تحت ثابت — الضغط بالـlabel بيلاقي عقدة غلط أحيانًا، فبنجيب الإحداثي من الشريط
// الإحداثيات دي معايَرة تجريبيًا (مش من الشكل): الضغط على ١٦٠ = الأقسام، ٤٨٠ = مهامي، ٨٠٠ = الرئيسية، ١١٢٠ = حسابي
const TAB_POS = { 'الأقسام': { x: 160, y: 830 }, 'مهامي': { x: 480, y: 830 }, 'حسابي': { x: 800, y: 830 }, 'الرئيسية': { x: 1120, y: 830 } };
async function tab(page, name) {
  const p = TAB_POS[name];
  if (!p) return clickLabel(page, name);
  await page.mouse.click(p.x, p.y); await H.sleep(2200); await enableSemantics(page); return true;
}

module.exports = { SEL, login, sem, labels, clickLabel, tab, enableSemantics, waitFor };
