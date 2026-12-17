// تشغيل فحص المسارات على السيرفر: أي اتصال لبره الجهاز بيترفض (تليجرام، دفع، خرائط...).
// مبيلمسش envguard: الفحص بيشتغل على نسخة في مجلد restore-drill-* (envguard بيقبله كتدريب).
const net = require('net'); const dns = require('dns');
const local = (h) => /^(localhost|127\.0\.0\.1|::1)$/.test(String(h));
global.__p3blocked = [];
const _c = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...a) {
  const o = a[0]; if (o && typeof o === 'object' && o.path) return _c.apply(this, a);
  const host = (o && typeof o === 'object') ? (o.host || o.hostname || 'localhost') : (typeof a[1] === 'string' ? a[1] : 'localhost');
  if (!local(host)) { global.__p3blocked.push(String(host)); const s = this; process.nextTick(() => s.destroy(new Error('blocked: ' + host))); return this; }
  return _c.apply(this, a);
};
const _lk = dns.lookup;
dns.lookup = function (h, ...a) { const cb = a[a.length - 1]; if (!local(h)) { global.__p3blocked.push(String(h)); return process.nextTick(() => cb(new Error('dns blocked: ' + h))); } return _lk.call(this, h, ...a); };
