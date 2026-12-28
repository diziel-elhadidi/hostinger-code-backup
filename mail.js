'use strict';
// إرسال الإيميل من غير مكتبات خارجية: عميل SMTP صغير (TLS مباشر على 465، أو STARTTLS على 587) بتسجيل دخول AUTH LOGIN.
// الإعدادات (السيرفر واليوزر والباسورد) في ملف داخل DATA_DIR بصلاحية 600، ولا تُخزن في جدول الإعدادات حتى لا تصل للمتصفح.
const fs = require('node:fs'); const path = require('node:path'); const net = require('node:net'); const tls = require('node:tls'); const crypto = require('node:crypto');
const D = require('./db');

const FILE = path.join(D.DATA_DIR, 'smtp.json');
const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
// 2026-12-15: حارس العناوين المستحيل الوصول إليها. كل رسالة لعنوان مثل هذا ترتد، والارتدادات توسم حساب الإرسال.
// (١) دومينات محجوزة للاختبار (RFC 2606/6761) أو دومين غير موجود في الـDNS أصلًا.
// (٢) عناوين اتسجلت إنها ارتدت (DATA_DIR/bounced.json) — بتتخطى من غير ما نفتح جلسة SMTP.
const BLOCK_DOMAINS = new Set(['example.com', 'example.net', 'example.org', 'diziel.test', 'diziel.local', 'diziel.eg', 'test.diziel.app']);
const BLOCK_TLD = new Set(['test', 'invalid', 'local', 'localhost', 'example']);
// فحص-٠٠٢ (2026-12-22): قفل قايمة مسموحة — بيتفعّل بمفتاح mail_allowlist_only، وأي عنوان بره القايمة بيترفض قبل فتح جلسة SMTP
const AUDIT_ALLOW = new Set(['melhadidi93@gmail.com', 'melhadidi99@gmail.com']);
const AUDIT_ALLOW_RE = /^diziel\.eg(\+[^@]*)?@gmail\.com$/;
const SUPP = path.join(D.DATA_DIR, 'bounced.json');
const FAIL_LOG = path.join(D.DATA_DIR, 'mail-skipped.log');
function domainOf(to) { const i = String(to || '').trim().lastIndexOf('@'); return i < 0 ? '' : String(to).trim().toLowerCase().slice(i + 1); }
function loadSupp() { try { const s = JSON.parse(fs.readFileSync(SUPP, 'utf8')); if (!s || typeof s !== 'object') return {}; const now = new Date().toISOString(); let dirty = false; for (const k of Object.keys(s)) if (s[k] && s[k].until && s[k].until <= now) { delete s[k]; dirty = true; } if (dirty) { try { fs.writeFileSync(SUPP, JSON.stringify(s, null, 1), { mode: 0o600 }); } catch {} } return s; } catch { return {}; } }
function suppressedList() { const s = loadSupp(); return Object.keys(s).map(to => ({ to, at: s[to].at || null, until: s[to].until || null, why: s[to].why || '' })).sort((a, b) => String(b.at).localeCompare(String(a.at))); }
function blockedDomains() { return { domains: [...BLOCK_DOMAINS], tlds: [...BLOCK_TLD] }; }
function deliverable(to) {
  const em = String(to || '').trim().toLowerCase();
  if (!EMAIL_RE.test(em)) return false;
  const dom = domainOf(em);
  if (BLOCK_DOMAINS.has(dom) || BLOCK_TLD.has(dom.split('.').pop())) return false;
  const v = loadSupp()[em]; if (v && (!v.until || v.until > new Date().toISOString())) return false;
  // فحص-٠٠٢: القفل الفعلي — مفيش إرسال لأي عنوان بره القايمة طول ما المفتاح مفعّل
  if ((D.getSettings() || {}).mail_allowlist_only === true && !(AUDIT_ALLOW_RE.test(em) || AUDIT_ALLOW.has(em))) { skippedNote(em); return false; }
  return true;
}
function suppress(to, reason, days) { const em = String(to || '').trim().toLowerCase(); if (!EMAIL_RE.test(em)) return false; const s = loadSupp(); s[em] = { at: new Date().toISOString(), until: new Date(Date.now() + (days > 0 ? days : 30) * 864e5).toISOString(), why: String(reason || 'bounce').slice(0, 120) }; fs.mkdirSync(D.DATA_DIR, { recursive: true }); fs.writeFileSync(SUPP, JSON.stringify(s, null, 1), { mode: 0o600 }); return true; }
function unsuppress(to) { const em = String(to || '').trim().toLowerCase(); const s = loadSupp(); if (!s[em]) return false; delete s[em]; fs.writeFileSync(SUPP, JSON.stringify(s, null, 1), { mode: 0o600 }); return true; }
function skippedNote(to) { try { fs.appendFileSync(FAIL_LOG, `${new Date().toISOString()} skip ${to} ${domainOf(to)}\n`); } catch {} }
function config() { try { const c = JSON.parse(fs.readFileSync(FILE, 'utf8')); return c && c.host && c.user && c.pass ? c : null; } catch { return null; } }
function save(c) { fs.mkdirSync(D.DATA_DIR, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(c), { mode: 0o600 }); }
function clear() { try { fs.unlinkSync(FILE); } catch {} }
// ما يرجع للمتصفح: من غير الباسورد
const publicCfg = () => { const c = config(); return c ? { configured: true, host: c.host, port: c.port, user: c.user, from_name: c.from_name || '', site_url: c.site_url || '' } : { configured: false }; };
function validate(b, old) {
  const host = String(b.host || '').trim().toLowerCase(), port = +b.port || 465, user = String(b.user || '').trim(), pass = b.pass ? String(b.pass) : (old && old.user === user ? old.pass : '');
  if (!HOST_RE.test(host)) throw new Error('عنوان سيرفر الإيميل غير صحيح (مثال: smtp.hostinger.com)');
  if (![465, 587].includes(port)) throw new Error('البورت لازم يكون 465 أو 587');
  if (!EMAIL_RE.test(user)) throw new Error('اكتب الإيميل الذي سيُرسَل منه');
  if (!pass) throw new Error('اكتب باسورد الإيميل');
  let site = String(b.site_url || '').trim().replace(/\/+$/, ''); if (site && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(site)) throw new Error('رابط النظام لازم يبدأ بـ https://');
  return { host, port, user, pass, from_name: String(b.from_name || '').trim().slice(0, 60), site_url: site };
}

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const hdr = (s) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`;
const wrap = (s) => s.replace(/.{1,76}/g, '$&\r\n');
// ٢٨ ديسمبر ٢٠٢٦ (LEGAL-TPL-PDF): دعم مرفقات MIME multipart — الـPDF بيتبعت مرفق فعلي، مش لينك.
function encName(name) { const n = String(name || 'file.pdf'); const ascii = n.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_'); return { ascii, rfc: "UTF-8''" + encodeURIComponent(n) }; }
function message(c, to, subject, text, html, atts) {
  const bd = 'b' + crypto.randomBytes(12).toString('hex'); const dom = c.user.split('@')[1];
  const id = crypto.randomBytes(10).toString('hex') + '@' + dom;
  const files = (Array.isArray(atts) ? atts : []).filter((a) => a && a.content);
  const head = [`From: ${c.from_name ? hdr(c.from_name) + ' ' : ''}<${c.user}>`, `To: <${to}>`, `Subject: ${hdr(subject)}`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${id}>`, 'MIME-Version: 1.0'];
  if (files.length) {
    const altBd = 'a' + crypto.randomBytes(12).toString('hex');
    const parts = [
      `--${bd}`, `Content-Type: multipart/alternative; boundary="${altBd}"`, '',
      `--${altBd}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(b64(text)),
      `--${altBd}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(b64(html)), `--${altBd}--`,
    ];
    for (const f of files) {
      const nm = encName(f.filename);
      const buf = Buffer.isBuffer(f.content) ? f.content : Buffer.from(String(f.content), 'utf8');
      parts.push(`--${bd}`, `Content-Type: ${f.contentType || 'application/octet-stream'}; name="${nm.ascii}"`,
        `Content-Disposition: attachment; filename="${nm.ascii}"; filename*=${nm.rfc}`,
        'Content-Transfer-Encoding: base64', '', wrap(buf.toString('base64')));
    }
    parts.push(`--${bd}--`, '');
    const rawMixed = head.concat([`Content-Type: multipart/mixed; boundary="${bd}"`, '', ...parts]).join('\r\n');
    return { id, raw: rawMixed };
  }
  const raw = [`From: ${c.from_name ? hdr(c.from_name) + ' ' : ''}<${c.user}>`, `To: <${to}>`, `Subject: ${hdr(subject)}`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${id}>`, 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${bd}"`, '',
    `--${bd}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(b64(text)),
    `--${bd}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap(b64(html)), `--${bd}--`, ''].join('\r\n');
  return { id, raw };
}

// جلسة SMTP واحدة: كل أمر بيستنى الرد بالكود المتوقع
function session(c) {
  return new Promise((resolve, reject) => {
    let sock, buf = '', waiters = [], dead = null;
    // الرد ممكن يبقى كذا سطر (250-...) وبيخلص بسطر فيه مسافة بعد الكود (250 ...)
    const flush = () => { while (waiters.length) { const m = buf.match(/(?:^|\n)\d{3} [^\n]*\n/); if (!m) return; const end = m.index + m[0].length; const resp = buf.slice(0, end).trim(); buf = buf.slice(end); waiters.shift()(resp); } };
    const onData = (d) => { buf += d.toString('utf8'); flush(); };
    const read = () => new Promise((ok, no) => { if (dead) return no(dead); const t = setTimeout(() => no(new Error('سيرفر الإيميل ما ردّش')), 20000); waiters.push((r) => { clearTimeout(t); ok(r); }); flush(); });
    const cmd = async (line, want) => { if (line != null) sock.write(line + '\r\n'); const r = await read(); if (!String(r).startsWith(String(want))) throw new Error('رد سيرفر الإيميل: ' + String(r).split('\n').pop().slice(0, 140)); return r; };
    const attach = (s) => { sock = s; s.on('data', onData); s.on('error', (e) => { dead = e; for (const w of waiters.splice(0)) w('000 ' + e.message); }); s.setTimeout(30000, () => s.destroy(new Error('انتهى وقت الاتصال بسيرفر الإيميل'))); };
    const opts = { host: c.host, port: c.port, servername: c.host };
    const secure = c.port !== 587;   // 587 = STARTTLS، غيره TLS من الأول
    const s0 = secure ? tls.connect(opts) : net.connect(opts);
    s0.once(secure ? 'secureConnect' : 'connect', async () => {
      try {
        await cmd(null, 220); await cmd('EHLO diziel', 250);
        if (!secure) { await cmd('STARTTLS', 220); sock.removeAllListeners('data'); const s1 = tls.connect({ socket: sock, servername: c.host }); await new Promise((ok, no) => { s1.once('secureConnect', ok); s1.once('error', no); }); buf = ''; attach(s1); await cmd('EHLO diziel', 250); }
        await cmd('AUTH LOGIN', 334); await cmd(b64(c.user), 334); await cmd(b64(c.pass), 235);
        resolve({ cmd, write: (x) => sock.write(x), end: () => { try { sock.write('QUIT\r\n'); sock.end(); } catch {} } });
      } catch (e) { try { sock.destroy(); } catch {} reject(e); }
    });
    s0.once('error', (e) => reject(new Error('تعذّر الاتصال بسيرفر الإيميل: ' + e.message))); attach(s0);
  });
}
// mails: [{ to, subject, text, html }] كلهم في اتصال واحد. يرجع عدد ما أُرسل + أول خطأ

// 2026-12-17 (قرار محمد عبر main، بند ٣): تنبيه للمالك لما بريد الإرسال يقع — إشعار داخل النظام + سطر تدقيق،
// مرة كل ٦ ساعات عشان ما يغرقش. مفيش مسار إرسال بديل بالتصميم (الملاذ يدوي بقرار مدير النظام).
let _mailDownAt = 0;
function mailDown(reason) {
  const now = Date.now();
  if (now - _mailDownAt < 6 * 3600 * 1000) return;
  _mailDownAt = now;
  const why = String(reason == null ? '' : reason).slice(0, 160);
  try { D.audit('النظام', 'mail_down', 'settings', 'smtp', { reason: why }); } catch (e) {}
  try {
    const N = require('./notify');
    const ids = N.staff(['admin']) || [];
    if (ids.length) N.notify(ids, { title: 'بريد الإرسال واقع', body: 'إرسال الإيميل من النظام فشل: ' + why + ' — أكواد الدخول على البريد لن تصل حتى يتم الإصلاح.', type: 'mail_down', kind: 'mail_down', tag: 'mail_down:' + new Date().toISOString().slice(0, 13) });
  } catch (e) {}
}
async function send(mails, cfg) {
  const c = cfg || config(); if (!c) throw new Error('الإيميل غير مضبوط');
  const all = mails || [];
  const list = all.filter(m => deliverable(m.to));
  const skipped = all.length - list.length;
  if (skipped) for (const m of all) if (!deliverable(m.to)) skippedNote(m.to);
  if (!list.length) return { sent: 0, err: null, skipped, ids: [], last: null };
  let s; try { s = await session(c); } catch (e) { mailDown("تعذر فتح جلسة SMTP: " + ((e && e.message) || e)); throw e; }
  let sent = 0, err = null; const ids = []; let last = null;
  try {
    for (const m of list) {
      let stage = 'mail';
      try { await s.cmd(`MAIL FROM:<${c.user}>`, 250); stage = 'rcpt'; await s.cmd(`RCPT TO:<${m.to}>`, 25); await s.cmd('DATA', 354); stage = 'data';
        const msg = message(c, m.to, m.subject, m.text, m.html, m.attachments);
        s.write(msg.raw.replace(/\r\n\./g, '\r\n..') + '\r\n.\r\n'); const resp = await s.cmd(null, 250); sent++; ids.push(msg.id); last = String(resp).split('\n').pop().trim();
      } catch (e) { err = err || e.message;
        //         رفض دائم للعنوان نفسه (5xx عند RCPT) = العنوان لا يستلم → يُوضع في الحظر تلقائيًا ٣٠ يومًا
        if (stage === 'rcpt' && /^رد سيرفر الإيميل: 5/.test(String(e.message))) { try { suppress(m.to, e.message, 30); } catch {} }
        try { await s.cmd('RSET', 250); } catch { break; } }
    }
  } finally { s.end(); }
  if (err) mailDown(err);
  return { sent, err, ids, last, skipped };
}
// قالب بسيط عربي من اليمين للشمال، أو إنجليزي من الشمال لليمين (بند 444: كل عميل بلغته)
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
// بند 444: لغة البريد المرسل لحساب (عميل/مورد/سواق/موظف) من prefs.lang المحفوظ (PREFS.lang في server.js)، والعربي افتراضي
function langOf(u) { try { const p = JSON.parse((u && u.prefs) || '{}') || {}; return p.lang === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; } }
function render(title, lines, link, linkLabel, opts) {
  const lang = (opts && opts.lang === 'en') ? 'en' : 'ar';
  if (lang === 'en') {
    const text = [title, '', ...lines, '', link ? `${linkLabel || 'Open system'}: ${link}` : ''].join('\n');
    const html = `<!doctype html><html dir="ltr" lang="en"><body style="margin:0;background:#F2F5F7;font-family:Tahoma,Arial,sans-serif;color:#0A2230"><div style="max-width:560px;margin:24px auto;background:#fff;border-radius:12px;padding:24px;border:1px solid #DAE2E6">`
      + `<h2 style="margin:0 0 14px;font-size:18px">${esc(title)}</h2>${lines.map(l => `<p style="margin:6px 0;font-size:14px;line-height:1.7">${esc(l)}</p>`).join('')}`
      + (link ? `<p style="margin:20px 0 0"><a href="${esc(link)}" style="background:#0A2230;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;display:inline-block">${esc(linkLabel || 'Open system')}</a></p>` : '')
      + `<p style="margin:22px 0 0;font-size:12px;color:#566B76">Automated message from the Diziel system.</p></div></body></html>`;
    return { text, html };
  }
  const text = [title, '', ...lines, '', link ? `${linkLabel || 'افتح النظام'}: ${link}` : ''].join('\n');
  const html = `<!doctype html><html dir="rtl" lang="ar"><body style="margin:0;background:#F2F5F7;font-family:Tahoma,Arial,sans-serif;color:#0A2230"><div style="max-width:560px;margin:24px auto;background:#fff;border-radius:12px;padding:24px;border:1px solid #DAE2E6">`
    + `<h2 style="margin:0 0 14px;font-size:18px">${esc(title)}</h2>${lines.map(l => `<p style="margin:6px 0;font-size:14px;line-height:1.7">${esc(l)}</p>`).join('')}`
    + (link ? `<p style="margin:20px 0 0"><a href="${esc(link)}" style="background:#0A2230;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px;display:inline-block">${esc(linkLabel || 'افتح النظام')}</a></p>` : '')
    + `<p style="margin:22px 0 0;font-size:12px;color:#566B76">رسالة تلقائية من نظام ديزل.</p></div></body></html>`;
  return { text, html };
}
module.exports = { mailDown, config, save, clear, publicCfg, validate, send, render, langOf, EMAIL_RE, deliverable, suppress, unsuppress, loadSupp, suppressedList, blockedDomains, domainOf };
