'use strict';
// test/todo-landing-knowledge-json.test.js — ٢٨ ديسمبر ٢٠٢٦ · todo-01M9ZFAV9V3MHCXS418EF0FA7F
// البند: «/landing-knowledge.json على برود = 404» — الملف كان في جذر الريبو مش في public/، فمساعد صفحة الطلب
// كان بيشتغل بلا معرفة. الفحص سلوكي: طلب حقيقي على معالج السيرفر، ولازم ٢٠٠ + JSON سليم + نفس محتوى الملف.
const fs = require('node:fs'); const path = require('node:path');
const { boot, harness } = require('./_ujops');
boot('landing-knowledge');
const H = harness();
const { server } = require('../server');
const handle = server._events.request;
const { Readable } = require('node:stream');

function call(url, method) {
  const req = new Readable({ read() {} });
  req.method = method || 'GET'; req.url = url; req.headers = { host: '127.0.0.1' };
  req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket; req.push(null);
  const chunks = []; let status = 0; const hdr = {};
  const res = { statusCode: 0, headersSent: false, finished: false };
  res.setHeader = (k, v) => { hdr[String(k).toLowerCase()] = v; }; res.getHeader = (k) => hdr[String(k).toLowerCase()];
  res.removeHeader = () => {}; res.getHeaders = () => hdr;
  res.writeHead = (c, h) => { status = c; res.statusCode = c; res.headersSent = true; if (h) for (const k of Object.keys(h)) hdr[k.toLowerCase()] = h[k]; return res; };
  res.write = (b) => { if (b) chunks.push(Buffer.from(b)); return true; };
  res.end = (b) => { if (b) chunks.push(Buffer.from(b)); res.finished = true; return res; };
  res.on = () => res; res.once = () => res; res.emit = () => false; res.removeListener = () => res;
  return Promise.resolve().then(() => handle(req, res)).then(() => ({ status: status || res.statusCode, text: Buffer.concat(chunks).toString('utf8'), headers: hdr })).catch((e) => ({ status: (e && e.status) || 500, text: String((e && e.message) || e), headers: hdr }));
}

(async () => {
  const r = await call('/landing-knowledge.json');
  H.ok('الرابط بيرجّع ٢٠٠ (كان ٤٠٤)', r.status === 200, String(r.status));
  let j = null; try { j = JSON.parse(r.text); } catch (e) { j = null; }
  H.ok('الرد JSON سليم', !!j && typeof j === 'object', String(r.text).slice(0, 120));
  H.ok('الرد نوعه application/json', /application\/json/.test(String(r.headers['content-type'] || '')), String(r.headers['content-type']));
  const onDisk = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'landing-knowledge.json'), 'utf8'));
  H.ok('نفس محتوى ملف المعرفة اللي المساعد بيقراه', JSON.stringify(j) === JSON.stringify(onDisk), 'المحتوى مختلف عن الملف');
  const post = await call('/landing-knowledge.json', 'POST');
  H.ok('الرابط قراءة بس (POST مش بيرجّع الملف)', post.status !== 200 || !String(post.text).includes('{'), String(post.status));
  H.done();
})();
