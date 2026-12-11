'use strict';
// فحص إن لينك الدليل بيفتح (مهمة ٧): GET · https بس · ٣ ثواني للعملية كلها · ممنوع أي عنوان داخلي (SSRF).
// العنوان بيتحلّ ويتفحص، والاتصال بيروح لنفس الـIP اللي اتفحص (تغيير الـDNS بعد الفحص ما ينفعش). كل تحويلة بتتفحص من الأول.
const dns = require('node:dns');
const net = require('node:net');
const https = require('node:https');

const TIMEOUT_MS = 3000;
const MAX_REDIRECTS = 3;

const blocked = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(ip, bits, 'ipv4');
// IPv6: المسموح العام بس (2000::/3)، ومنه بنشيل اللي بيلف على IPv4 أو للتوثيق
const global6 = new net.BlockList(); global6.addSubnet('2000::', 3, 'ipv6');
for (const [ip, bits] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) blocked.addSubnet(ip, bits, 'ipv6');

function publicIp(ip) {
  const f = net.isIP(ip);
  if (f === 4) return !blocked.check(ip, 'ipv4');
  if (f === 6) return global6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
  return false;
}

async function hop(url, signal) {
  let u; try { u = new URL(url); } catch (e) { return { error: 'bad_url' }; }
  if (u.protocol !== 'https:') return { error: 'https_only' };
  if (u.username || u.password) return { error: 'bad_url' };
  if (u.port && u.port !== '443') return { error: 'bad_port' };
  const host = u.hostname.replace(/^\[|\]$/g, '');
  let list;
  if (net.isIP(host)) list = [{ address: host, family: net.isIP(host) }];
  else { try { list = await dns.promises.lookup(host, { all: true }); } catch (e) { return { error: 'dns' }; } }
  if (!list.length || !list.every((a) => publicIp(a.address))) return { error: 'internal_address' };
  if (signal.aborted) return { error: 'timeout' };
  const pin = list[0];
  return new Promise((resolve) => {
    const req = https.request(u, {
      method: 'GET', signal, agent: false, headers: { 'user-agent': 'diziel-evidence-check', accept: '*/*' },
      lookup: (h, o, cb) => (o && o.all ? cb(null, [pin]) : cb(null, pin.address, pin.family)),
    }, (res) => { const out = { status: res.statusCode, location: res.headers.location }; res.destroy(); resolve(out); });
    req.on('error', (e) => resolve({ error: signal.aborted ? 'timeout' : (e.code || 'network') }));
    req.end();
  });
}

// → { ok, code }  — code = كود الرد (نص) أو سبب الرفض
async function check(url) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let next = String(url || '');
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const r = await Promise.race([hop(next, signal), new Promise((res) => { if (signal.aborted) res({ error: 'timeout' }); else signal.addEventListener('abort', () => res({ error: 'timeout' }), { once: true }); })]);
    if (r.error) return { ok: false, code: r.error };
    if (r.status >= 300 && r.status < 400 && r.location) { try { next = new URL(r.location, next).href; } catch (e) { return { ok: false, code: 'bad_redirect' }; } continue; }
    return { ok: r.status >= 200 && r.status < 300, code: String(r.status) };
  }
  return { ok: false, code: 'too_many_redirects' };
}

module.exports = { check, publicIp };
