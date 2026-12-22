'use strict';
// monitor/token.js — توكن قراءة المراقبة (٢٢ ديسمبر ٢٠٢٦، قرار main).
//
// الحارس الخارجي معندوش شل على برود ولا جلسة دخول، عنده curl على الدومين بس.
// فبيقرا /api/monitor/status بتوكن — نفس توكن monitor/tick (ملف في مجلد البيانات).
// مفيش سر جديد، مفيش POST، ومفيش أي كتابة: التوكن بيتقري بس ومبيتنشئش هنا.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function tokenFile(D) { return path.join(D.DATA_DIR, 'monitor-tick.token'); }

function readToken(D) {
  try { const t = fs.readFileSync(tokenFile(D), 'utf8').trim(); return t.length >= 32 ? t : ''; } catch (e) { return ''; }
}

// التوكن من الهيدر أولًا، وبعدها من ?token= (نفس ترتيب monitor/tick)
function tokenFromReq(req) {
  try {
    const h = String((req && req.headers && req.headers['x-monitor-token']) || '');
    if (h) return h;
    const u = String((req && req.url) || '');
    const q = new URL(u, 'http://x').searchParams.get('token');
    return q ? String(q) : '';
  } catch (e) { return ''; }
}

// مقارنة بوقت ثابت على البصمة — فرق الطول ما يبانش في زمن الرد
function tokenOk(tok, D) {
  const want = readToken(D);
  const got = String(tok || '');
  if (!want || !got) return false;
  const a = crypto.createHash('sha256').update(got).digest();
  const b = crypto.createHash('sha256').update(want).digest();
  try { return crypto.timingSafeEqual(a, b); } catch (e) { return false; }
}

// القرار اللي الراوت بيستخدمه: نداء واحد، وأي خطأ = رفض
function allow(req, D) {
  try { return tokenOk(tokenFromReq(req), D); } catch (e) { return false; }
}

module.exports = { tokenFile, readToken, tokenFromReq, tokenOk, allow };
