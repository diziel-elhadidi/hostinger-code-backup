process.env.DATA_DIR = process.env.HOME + '/domains/dashboard.diziel.app/ops-data';
const D = require('./db'); const crypto = require('node:crypto');
const B = 'https://dashboard.diziel.app';
const pw = 'Adm!' + crypto.randomBytes(9).toString('base64url');
(async () => {
  const h = D.hashPw(pw);
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,review_account,created_at) VALUES(?,?,?,?,?,1,0,1,?)").run('tmp.adm5','tmp.adm5','admin',h.salt,h.hash,D.now()).lastInsertRowid);
  try {
    const r = await fetch(B + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': 'staff' }, body: JSON.stringify({ username: 'tmp.adm5', password: pw }) });
    const ck = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map(c => c.split(';')[0]).join('; ');
    const anon = await fetch(B + '/tasks'); console.log('anon', anon.status);
    const g = await fetch(B + '/tasks', { headers: { cookie: ck } });
    const html = await g.text();
    console.log('STATUS', g.status, 'cards', (html.match(/class="card"/g)||[]).length);
    const f = await fetch(B + '/tasks?status=%D8%AE%D9%84%D8%B5', { headers: { cookie: ck } });
    const fh = await f.text();
    console.log('filter-done', f.status, 'cards', (fh.match(/class="card"/g)||[]).length);
    require('fs').writeFileSync('/tmp/tasks_page.html', html);
    console.log('saved');
  } finally { try { D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(id); D.db.prepare('DELETE FROM users WHERE id=?').run(id); } catch {} console.log('cleaned'); }
})();
