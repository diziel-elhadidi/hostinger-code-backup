'use strict';
// _browserharness — هارنس واجهة بمتصفح حقيقي (Chrome/puppeteer) على السيرفر الحقيقي.
//   ليه: jsdom مبيقدرش يشغّل Flutter (dynamic import + wasm)، وتطبيق الستاف كله Flutter.
//   وده كمان بيقيس الـDOM الحقيقي بعد ما app.js يشتغل (مش نص الملف).
//   الاستخدام:
//     const H = require('./_browserharness.js');
//     const s = await H.start('tag');            // دريل جديد + مستخدم admin + جلسة + سيرفر على منفذ
//     const { browser, page } = await H.open(s, '/');   // الكوكي متظبّطة، التطبيق بيقلع
//     await H.api(page, '/api/meta');            // fetch من جوه الصفحة بنفس الجلسة
//     await H.shot(page, '/downloads/x.png');
//     await s.close();
//   متطلب محلي: puppeteer (مش في package.json عن قصد — أداة قياس مش اعتماد منتج):
//     npm i --no-save puppeteer && npx puppeteer browsers install chrome
const path = require('node:path'), crypto = require('node:crypto'), fs = require('node:fs');
const U = require('./_uiharness.js');

async function start(tag, opts) {
  const DIR = U.makeEnv(tag || 'browser');
  const D = require('../db'); const { server } = require('../server');
  const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name));
  const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])).lastInsertRowid; };
  const o = opts || {};
  const pw = o.password || 'pw-browser-harness';
  const h = D.hashPw(pw);
  const uid = ins('users', { username: o.username || 'melhadidi', name: 'محمد', role: o.role || 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'melhadidi@diziel-staff.com' });
  const tok = crypto.randomBytes(24).toString('hex');
  ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 });   // sessionRow بيـhash بنفسه — التخزين بالتوكن الخام
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const cookie = 'sid=' + tok;
  return {
    D, server, port, cookie, uid, dir: DIR, password: pw,
    base: 'http://127.0.0.1:' + port,
    close: async () => { try { server.close(); } catch (e) { } }
  };
}

async function open(s, p, o) {
  // ٣١ ديسمبر ٢٠٢٦ (أمر main): puppeteer-core + كروم النظام — أخف ومش بينزّل متصفح،
  //   ومسجّل في devDependencies عشان `npm i --no-save` مايمسحهوش.
  let puppeteer = null;
  try { puppeteer = require('puppeteer'); } catch (e) { puppeteer = require('puppeteer-core'); }
  const _exe = process.env.PUPPETEER_EXECUTABLE_PATH || process.env.CHROME_PATH || '/usr/bin/google-chrome';
  const opt = o || {};
  const browser = await puppeteer.launch({ headless: true, executablePath: _exe, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: opt.width || 1280, height: opt.height || 900 });
  const errs = [];
  page.on('pageerror', e => errs.push(String(e && e.message || e).slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + String(m.text()).slice(0, 160)); });
  for (const c of String(s.cookie).split(';')) { const i = c.indexOf('='); await page.setCookie({ name: c.slice(0, i).trim(), value: c.slice(i + 1).trim(), domain: '127.0.0.1', path: '/' }); }
  const resp = await page.goto(s.base + (p || '/'), { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(opt.settle || 1200);
  page.errs = errs; page.httpStatus = resp ? resp.status() : 0;
  return { browser, page, status: page.httpStatus };
}

async function api(page, p, body) {
  return page.evaluate(async (pp, bb) => {
    const r = await fetch(pp, { method: bb ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-requested-with': 'app' }, body: bb ? JSON.stringify(bb) : undefined, credentials: 'same-origin' });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { }
    return { status: r.status, json: j, body: t.slice(0, 2000) };
  }, p, body || null);
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function shot(page, file) { try { fs.mkdirSync(path.dirname(file), { recursive: true }); } catch (e) { } await page.screenshot({ path: file, fullPage: false }); return file; }

module.exports = { start, open, api, shot, sleep };
