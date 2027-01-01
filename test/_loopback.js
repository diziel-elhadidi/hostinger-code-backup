'use strict';
// test/_loopback.js — 2026-12-21: بعض بيئات الاستضافة بتمنع اتصال TCP على 127.0.0.1
// (السيرفر بيسمع فعلًا، لكن أي connect بيرجع ECONNREFUSED). التيستات اللي بتشغّل سيرفر
// وبتكلمه على اللوكال بتبقى فاشلة كذبًا. الهيلبر ده بيكشف الحالة مرة واحدة ويخليها SKIP.
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const CACHE = path.join(require('node:os').tmpdir(), 'dz-loopback-cache.txt');

function probe() {
  return new Promise((resolve) => {
    const srv = net.createServer((s) => s.end('ok'));
    let done = false;
    const finish = (v) => { if (done) return; done = true; try { srv.close(); } catch (e) { } resolve(v); };
    srv.on('error', () => finish(false));
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      const sock = net.connect(port, '127.0.0.1');
      sock.setTimeout(1500, () => { sock.destroy(); finish(false); });
      sock.on('connect', () => { sock.destroy(); finish(true); });
      sock.on('error', () => finish(false));
    });
    setTimeout(() => finish(false), 3000);
  });
}

async function available() {
  try { const v = fs.readFileSync(CACHE, 'utf8').trim(); if (v === '1') return true; if (v === '0') return false; } catch (e) { }
  const ok = await probe();
  try { fs.writeFileSync(CACHE, ok ? '1' : '0'); } catch (e) { }
  return ok;
}

function skipMsg(what) {
  return 'SKIP: البيئة دي بتمنع الاتصال على 127.0.0.1 — ' + (what || 'قسم السيرفر') + ' مش قابل للاختبار هنا (شغّله على CI أو جهاز بيسمح باللوكال).';
}

module.exports = { available, skipMsg };
