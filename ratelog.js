'use strict';
// سجل كل 429 (قرار محمد 2026-12-15): مفيش حد معدل بيتجاوز من غير ما يبان في لوج
const fs = require('fs'); const path = require('path'); const D = require('./db');
function note(url, body) {
  try {
    const st = (D.reqCtx && D.reqCtx.getStore && D.reqCtx.getStore()) || {};
    const line = JSON.stringify({ at: new Date().toISOString(), url: String(url || '').split('?')[0], user: st.user || null, role: st.role || null, ip: st.ip || null, rid: st.rid || null, error: (body && body.error) || null, code: (body && body.code) || null });
    fs.appendFileSync(path.join(D.DATA_DIR, 'rate-429.log'), line + '\n', { mode: 0o600 });
  } catch (e) { }
}
module.exports = { note };
