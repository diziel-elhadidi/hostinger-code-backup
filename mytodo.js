'use strict';
// «المطلوب مني» — قايمة اللي واقف على المالك. مصدر واحد: data/mytodo.json
// قراءة + تعليم خلص/فتح + ملاحظة، وكل تغيير بيتسجل في data/mytodo-log.jsonl (مين، إمتى، إيه قبل وإيه بعد).
// الصفحة للمالك. وعلى بيئة التيست بس: حساب demo كمان (عشان محمد يجرّب من التطبيق بالحساب اللي فاتحه).
const fs = require('fs');
const path = require('path');
const D = require('./db');

const dir = () => D.DATA_DIR || path.join(__dirname, 'data');
const fileJson = () => path.join(dir(), 'mytodo.json');
const fileLog = () => path.join(dir(), 'mytodo-log.jsonl');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cairo = (d) => new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' });

function load() {
  let j;
  try { j = JSON.parse(fs.readFileSync(fileJson(), 'utf8')); } catch (e) { return { items: [], updated: null, error: 'mytodo.json مش موجود أو مش صالح' }; }
  j.items = Array.isArray(j.items) ? j.items : [];
  j.items.forEach((it, i) => { if (!it.id) it.id = 'mt-' + String(i + 1).padStart(2, '0'); if (!Array.isArray(it.notes)) it.notes = []; });
  return j;
}
function save(j) {
  j.updated = cairo(Date.now());
  const tmp = fileJson() + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(j, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, fileJson());
  try { fs.chmodSync(fileJson(), 0o600); } catch (e) {}
}
function logline(o) {
  try { fs.appendFileSync(fileLog(), JSON.stringify(Object.assign({ at: new Date().toISOString(), at_cairo: cairo(Date.now()) }, o)) + '\n', { mode: 0o600 }); } catch (e) {}
  try { fs.chmodSync(fileLog(), 0o600); } catch (e) {}
}
function allowed(u) {
  try { if (require('./itperms').isOwner(u)) return true; } catch (e) {}
  try { return !!D.isTestEnv() && String(u && u.username || '') === 'demo' && u.role === 'admin'; } catch (e) { return false; }
}
// 2026-12-15 (قرار محمد): البند اللي مطلوب منك انت تقدر تعلّمه خلص — مش المالك بس.
function isOwnerU(u) { try { return require('./itperms').isOwner(u); } catch (e) { return false; } }
function canAct(u, it) {
  if (!u || !it) return false;
  if (isOwnerU(u)) return true;
  const un = String(u.username || ''), ro = String(u.role || '');
  if (it.assignee && String(it.assignee) === un) return true;
  if (it.assignee_role && String(it.assignee_role) === ro) return true;
  if (Array.isArray(it.assignees) && it.assignees.map(String).indexOf(un) >= 0) return true;
  return false;
}
function canSee(u, it) { return isOwnerU(u) || canAct(u, it); }
function permsOf(u, it) {
  const owner = isOwnerU(u), mine = canAct(u, it);
  return { view: owner || mine, done: owner || mine, note: owner || mine, owner: owner, mine: mine && !owner,
    allowed_ar: owner ? 'المالك: كل حاجة' : mine ? 'مطلوب منك: تعليم خلص + ملاحظة' : 'للقراءة بس' };
}

function readBody(req, limit) {
  return new Promise((resolve) => {
    let b = ''; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > (limit || 200000)) { req.destroy(); resolve({}); } else b += c; });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

function itemView(it, u) {
  const done = it.status_class === 'done' || it.done === true;
  const p = permsOf(u || {}, it);
  return { id: it.id, title: it.title || '', q: it.q || '', status: it.status || (done ? 'خلص' : 'واقف على محمد'), done: !!done,
    since: it.since || '', blocks: it.blocks || '', note: it.note || '', notes: it.notes || [],
    done_at: it.done_at || null, done_by: it.done_by || null,
    assignee: it.assignee || it.assignee_role || (Array.isArray(it.assignees) && it.assignees.length ? it.assignees.join(', ') : null),
    can: { view: p.view, done: p.done, note: p.note }, allowed_ar: p.allowed_ar };
}

function page(j) {
  const items = j.items.map((x) => itemView(x));
  const wait = items.filter((x) => !x.done).length;
  const data = JSON.stringify(items).replace(/</g, '\\u003c');
  return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>المطلوب مني</title><style>'
    + '*{box-sizing:border-box}body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;background:#f6f8fb;color:#1f2a44;margin:0;padding:16px 12px 60px}'
    + '.wrap{max-width:860px;margin:0 auto}h1{font-size:21px;margin:0 0 3px}'
    + '.sub{color:#5b6b7c;font-size:12.5px;margin-bottom:14px}'
    + '.bar{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}'
    + '.bar input{flex:1 1 180px;padding:10px 12px;border:1px solid #d7dee9;border-radius:10px;font-size:14px;font-family:inherit}'
    + '.bar select{padding:10px 12px;border:1px solid #d7dee9;border-radius:10px;font-size:13px;font-family:inherit;background:#fff}'
    + '.card{background:#fff;border:1px solid #dde3ec;border-radius:13px;padding:12px 14px;margin-bottom:10px;cursor:pointer}'
    + '.card.open{border-color:#0b6ea8;box-shadow:0 2px 10px rgba(11,110,168,.08)}'
    + '.hd{display:flex;gap:10px;align-items:flex-start}.num{flex:0 0 28px;height:28px;border-radius:50%;background:#eef3fa;color:#0b6ea8;font-weight:800;font-size:12.5px;display:flex;align-items:center;justify-content:center}'
    + '.t{font-weight:800;font-size:14px;line-height:1.5;flex:1}.done .t{text-decoration:line-through;color:#7c8899}'
    + '.meta{display:flex;flex-wrap:wrap;gap:5px 12px;font-size:11.8px;color:#5b6b7c;margin-top:5px}'
    + '.st{font-weight:800;padding:2px 9px;border-radius:999px}.st.wait{background:#fff3d6;color:#8a5a00}.st.done{background:#e4f6ea;color:#1a7f4b}'
    + '.det{display:none;margin-top:10px;border-top:1px dashed #e2e8f1;padding-top:10px;font-size:13px}'
    + '.card.open .det{display:block}'
    + '.q{color:#41506a;margin-bottom:6px}.n{font-size:12.5px;color:#6b4f10;background:#fff9ec;border:1px solid #f0dfb6;border-radius:9px;padding:7px 10px;margin-top:6px}'
    + '.notes{margin-top:8px;display:flex;flex-direction:column;gap:6px}'
    + '.nt{background:#f2f6fb;border-radius:9px;padding:7px 10px;font-size:12.5px;color:#243b57}.nt b{color:#0b6ea8;font-weight:700}.nt .w{display:block;color:#7b8798;font-size:11px;margin-top:2px}'
    + '.acts{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}'
    + '.btn{border:0;border-radius:9px;padding:9px 14px;font-size:13px;font-weight:700;font-family:inherit;cursor:pointer}'
    + '.ok{background:#1a7f4b;color:#fff}.re{background:#eef3fa;color:#0b6ea8}.gh{background:#fff;color:#0b6ea8;border:1px solid #cdd9e8}'
    + 'textarea{width:100%;min-height:64px;border:1px solid #d7dee9;border-radius:9px;padding:9px;font-family:inherit;font-size:13px;margin-top:8px}'
    + '.empty{text-align:center;color:#7b8798;padding:30px 0;font-size:14px}'
    + '</style><div class="wrap"><h1>المطلوب مني</h1>'
    + '<div class="sub">' + items.length + ' بند · واقف: <b>' + wait + '</b> · آخر تحديث ' + esc(j.updated || '—') + '</div>'
    + '<div class="bar"><input id="q" placeholder="بحث في البنود…"><select id="f"><option value="all">الكل</option><option value="wait">واقف</option><option value="done">خلص</option></select></div>'
    + '<div id="list"></div></div>'
    + '<script>var ITEMS=' + data + ';var ME=' + JSON.stringify({ u: null }) + ';'
    + 'var q=document.getElementById("q"),f=document.getElementById("f"),L=document.getElementById("list");'
    + 'function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;","\\"":"&quot;"}[c]})}'
    + 'function render(){var t=(q.value||"").trim();var st=f.value;var rows=ITEMS.filter(function(x){if(st==="wait"&&x.done)return false;if(st==="done"&&!x.done)return false;'
    + 'if(t&&((x.title+" "+x.q+" "+x.blocks+" "+x.since+" "+(x.note||"")).indexOf(t)<0))return false;return true});'
    + 'if(!rows.length){L.innerHTML="<div class=\\"empty\\">مفيش بند مطابق</div>";return}'
    + 'L.innerHTML=rows.map(function(x,i){var ns=(x.notes||[]).map(function(n){return "<div class=\\"nt\\">"+esc(n.text)+"<span class=\\"w\\">"+esc(n.by||"")+" · "+esc(n.at||"")+"</span></div>"}).join("");'
    + 'return "<div class=\\"card"+(x.done?" done":"")+"\\" data-id=\\""+x.id+"\\"><div class=\\"hd\\"><div class=\\"num\\">"+(i+1)+"</div><div class=\\"t\\">"+esc(x.title)+"</div></div>"'
    + '+"<div class=\\"meta\\"><span class=\\"st "+(x.done?"done":"wait")+"\\">"+esc(x.status)+"</span><span>مستني من: <b>"+esc(x.since||"—")+"</b></span><span>بيوقف: <b>"+esc(x.blocks||"—")+"</b></span></div>"'
    + '+"<div class=\\"det\\">"+(x.q?"<div class=\\"q\\">"+esc(x.q)+"</div>":"")+(x.note?"<div class=\\"n\\">"+esc(x.note)+"</div>":"")'
    + '+(x.done?"<div class=\\"q\\">خلص: "+esc(x.done_at||"")+" · "+esc(x.done_by||"")+"</div>":"")'
    + '+(ns?"<div class=\\"notes\\">"+ns+"</div>":"")'
    + '+"<textarea id=\\"tx-"+x.id+"\\" placeholder=\\"اكتب ملاحظة أو رد…\\"></textarea>"'
    + '+"<div class=\\"acts\\"><button class=\\"btn ok\\" data-a=\\""+(x.done?"open":"done")+"\\" data-id=\\""+x.id+"\\">"+(x.done?"رجّعه مفتوح":"تم")+"</button>"'
    + '+"<button class=\\"btn gh\\" data-a=\\"note\\" data-id=\\""+x.id+"\\">احفظ الملاحظة</button></div></div></div>"}).join("")}'
    + 'function act(id,a){var body={id:id,action:a};if(a==="note"){var el=document.getElementById("tx-"+id);body.text=el?el.value:"";if(!body.text.trim()){alert("اكتب الملاحظة الأول");return}}'
    + 'fetch(location.pathname,{method:"POST",headers:{"Content-Type":"application/json","x-requested-with":"app"},body:JSON.stringify(body)}).then(function(r){return r.json()}).then(function(j){if(j&&j.items){ITEMS=j.items;render()}else{alert((j&&j.error)||"مش قادر أحفظ")}}).catch(function(){alert("مش قادر أوصل للسيرفر")})}'
    + 'L.addEventListener("click",function(e){var b=e.target.closest("[data-a]");if(b){e.stopPropagation();act(b.getAttribute("data-id"),b.getAttribute("data-a"));return}'
    + 'var c=e.target.closest(".card");if(c){c.classList.toggle("open")}});'
    + 'q.addEventListener("input",render);f.addEventListener("change",render);render();'
    + '</script></html>';
}

async function route(ctx) {
  const { req, res, method, u, send } = ctx;
  const j0 = load();
  const anyMine = j0.items.some((x) => canSee(u, x));
  if (!allowed(u) && !anyMine) { send(res, 403, { error: 'مفيش بنود مطلوبة منك. الشاشة الكاملة للمالك، وبنودك بتظهر في «مهامي».', you: { username: u && u.username, role: u && u.role } }); return true; }
  if (method === 'GET') {
    const j = load();
    const items = j.items.filter((x) => canSee(u, x)).map((x) => itemView(x, u));
    if (String(req.headers.accept || '').includes('application/json') || /[?&]format=json/.test(String(req.url || ''))) { send(res, 200, { updated: j.updated, count: items.length, wait: items.filter((x) => !x.done).length, items, you: { username: u && u.username, role: u && u.role, owner: isOwnerU(u) }, scope: isOwnerU(u) ? 'owner' : 'assignee' }); return true; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    const _L = require('./i18n/lang.js'); const _lg = _L.langOf(req || {});
    const _pg = page(j);
    if (_lg === 'en') { const _r = _L.translateMarkup(_pg, _lg); if (_r.untranslated.length) { try { console.log('[i18n] mytodo untranslated:', _r.untranslated.length, JSON.stringify(_r.untranslated.slice(0,5))); } catch (e) {} } res.end(_r.html.replace('lang="ar" dir="rtl"', 'lang="en" dir="ltr"')); return true; }
    res.end(_pg); return true;
  }
  if (method === 'POST') {
    const b = await readBody(req);
    const id = String(b.id || '').trim();
    const action = String(b.action || '').trim();
    const j = load();
    const it = j.items.find((x) => x.id === id);
    if (!it) { send(res, 404, { error: 'البند مش موجود' }); return true; }
    if (!canAct(u, it)) { const p = permsOf(u, it); send(res, 403, { error: 'البند ده مش مطلوب منك — المسموح ليك عليه: ' + p.allowed_ar, can: { done: p.done, note: p.note }, you: { username: u && u.username, role: u && u.role } }); return true; }
    const by = String(u.username || '');
    const before = { status: it.status, status_class: it.status_class, done: itemView(it).done };
    if (action === 'done' || action === 'open') {
      const done = action === 'done';
      it.status = done ? 'خلص' : 'واقف على محمد';
      it.status_class = done ? 'done' : 'wait';
      it.done = done;
      it.done_at = done ? cairo(Date.now()) : null;
      it.done_by = done ? by : null;
      save(j);
      logline({ by, action, id, title: it.title, before, after: { status: it.status, status_class: it.status_class, done } });
    } else if (action === 'note') {
      const text = String(b.text || '').trim().slice(0, 2000);
      if (!text) { send(res, 400, { error: 'الملاحظة فاضية' }); return true; }
      it.notes.push({ by, at: cairo(Date.now()), text });
      save(j);
      logline({ by, action, id, title: it.title, text });
    } else { send(res, 400, { error: 'إجراء غير معروف' }); return true; }
    try { D.bump(); } catch (e) {}
    const items = j.items.filter((x) => canSee(u, x)).map((x) => itemView(x, u));
    send(res, 200, { ok: true, updated: j.updated, count: items.length, wait: items.filter((x) => !x.done).length, items, you: { username: u && u.username, role: u && u.role, owner: isOwnerU(u) }, scope: isOwnerU(u) ? 'owner' : 'assignee' }); return true;
  }
  send(res, 405, { error: 'الطريقة مش مسموحة' }); return true;
}

// قراءة للتاب «مهامي» في تطبيق الموظفين: نفس البنود بشكل اللي الشاشة بترسمه.
function appRows(u) {
  const j = load();
  return j.items.filter((x) => canSee(u, x)).map((x) => itemView(x, u)).filter((x) => !x.done).map((x) => {
    const p = permsOf(u, x);
    return { id: x.id, title: x.title, type: 'المطلوب مني', due_at: x.since ? 'مستني من ' + x.since : '', ref: x.blocks ? 'بيوقف: ' + x.blocks : '', done: false, mytodo: true,
      assignee: x.assignee || null, can_done: p.done, can_note: p.note, actions: p.done ? ['done'] : [], allowed_ar: p.allowed_ar };
  });
}

module.exports = { route, appRows, load, allowed, canAct, canSee, permsOf };
