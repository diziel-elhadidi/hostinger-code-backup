// sso.js — بوابة واحدة (2026-12-11): ops بيصدر توكن HMAC عمره 60 ثانية، مرة واحدة، للداشبورد/التيست
const crypto = require('crypto'), fs = require('fs'), path = require('path');
function secret() {
  const os = require('os');
  const cands = [process.env.DIZIEL_SSO_KEY, path.join(os.homedir(), 'ops-shared', 'sso.key'), '/home/u203575446/ops-shared/sso.key'];
  for (const c of cands) { try { if (c && fs.existsSync(c)) return fs.readFileSync(c, 'utf8').trim(); } catch (e) {} }
  throw new Error('sso key missing');
}
function b64u(b) { return Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function mint(u, aud) {
  const payload = JSON.stringify({ u: String(u.username), aud: aud, jti: crypto.randomBytes(12).toString('hex'), exp: Date.now() + 60000 });
  const p = b64u(payload);
  const sig = b64u(crypto.createHmac('sha256', secret()).update(p).digest());
  return p + '.' + sig;
}
async function route(ctx) {
  const { req, res, p, method, send, getUser } = ctx;
  if (p[0] !== 'sso') return false;
  const aud = p[1] === 'test' ? 'test' : 'dash';
  if (method !== 'GET') { send(res, 405, { error: 'GET فقط' }); return true; }
  let u = null; try { u = getUser(req); } catch (e) { u = null; }
  if (!u || !u.username) { send(res, 401, { error: 'يجب تسجيل الدخول أولًا' }); return true; }
  if (u.party) { send(res, 403, { error: 'هذه الجلسة ليست جلسة موظف' }); return true; }
  const role = String(u.role || '');
  if (aud === 'test' && !['admin', 'executive'].includes(role)) { send(res, 403, { error: 'التيست للإدارة والتنفيذيين فقط' }); return true; }
  let t; try { t = mint(u, aud); } catch (e) { send(res, 500, { error: 'مفتاح البوابة غير متاح' }); return true; }
  const host = aud === 'test' ? 'test.diziel.app' : 'dashboard.diziel.app';
  res.writeHead(302, { Location: 'https://' + host + '/sso?t=' + encodeURIComponent(t), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.end();
  return true;
}
module.exports = { route, mint };
