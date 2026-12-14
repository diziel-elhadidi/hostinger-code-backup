'use strict';
// هارنس اختبار لموديول dash.js: HTTP حقيقي على 127.0.0.1:3999، بقاعدة بيانات الاختبار، ومن غير أي بوتات.
// المستخدم بيتحدد من هيدر x-test-role (لاختبار الصلاحيات) — ده هارنس مش كود إنتاج.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const APP = process.env.APP_DIR || (process.env.HOME + '/domains/test.diziel.app/nodejs');
process.chdir(APP);
const D = require(path.join(APP, 'db'));
const DASH = require(path.join(APP, 'dash'));

class HttpErr extends Error { constructor(code, msg) { super(msg); this.status = code; } }
const send = (res, status, body, headers = {}) => {
  const isStr = typeof body === 'string';
  res.writeHead(status, Object.assign({ 'Content-Type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers));
  res.end(isStr ? body : JSON.stringify(body));
};
const readBody = (req, limit = 64 * 1024) => new Promise((ok, no) => {
  let n = 0; const ch = [];
  req.on('data', (c) => { n += c.length; if (n > limit) { no(new HttpErr(413, 'الطلب كبير')); req.destroy(); return; } ch.push(c); });
  req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch { no(new HttpErr(400, 'JSON غير صالح')); } });
  req.on('error', no);
});
const ROLE = { operations: 'operations', admin: 'admin', reviewer: 'reviewer', portal: 'portal', driver: 'driver' };

const srv = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const role = String(req.headers['x-test-role'] || '');
  const u = role && ROLE[role] ? { id: 1, username: 'test-' + role, name: 'Test ' + role, role } : null;
  try {
    if (url.pathname === '/dashboard' || url.pathname === '/dashboard/external') {
      if (!u || ['portal', 'driver', 'agent', 'applicant'].includes(u.role)) {
        return send(res, 401, '<!doctype html><html dir="rtl"><meta charset="utf-8"><title>محتاج تسجيل دخول</title><body style="font-family:system-ui;padding:40px;text-align:center"><h1>محتاج تسجيل دخول</h1></body>', { 'Content-Type': 'text/html; charset=utf-8' });
      }
      const fp = path.join(APP, 'private', 'dash.html');
      if (!fs.existsSync(fp)) return send(res, 404, 'Not found');
      return send(res, 200, fs.readFileSync(fp, 'utf8'), { 'Content-Type': 'text/html; charset=utf-8' });
    }
    if (url.pathname.startsWith('/api/')) {
      const p = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean).map(decodeURIComponent);
      const handled = await DASH.route({ req, res, p, method: req.method, u, send, readBody, url, HttpErr });
      if (!handled) return send(res, 404, { error: 'مسار غير موجود' });
      return;
    }
    send(res, 404, 'Not found');
  } catch (e) {
    if (e instanceof HttpErr) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: 'خطأ داخلي' });
  }
});
srv.listen(3999, '127.0.0.1', () => console.log('harness on 3999'));
