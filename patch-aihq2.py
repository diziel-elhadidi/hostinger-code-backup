import io, sys, shutil, time, hashlib, json, collections
TS=time.strftime('%Y%m%d-%H%M')
def sub(s, old, new, tag):
    if s.count(old)!=1: sys.exit('STOP %s: %d occurrences' % (tag, s.count(old)))
    return s.replace(old,new,1)

p='aihq.js'; s=io.open(p,encoding='utf-8').read()
s=sub(s,'''    const up = D.db.prepare("INSERT INTO agent_status(agent_key,name_ar,role,state,current_task,last_heartbeat,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(agent_key) DO UPDATE SET name_ar=excluded.name_ar, role=excluded.role, state=excluded.state, current_task=excluded.current_task, last_heartbeat=excluded.last_heartbeat, updated_by=excluded.updated_by, updated_at=excluded.updated_at");''',
'''    const up = D.db.prepare("INSERT INTO agent_status(agent_key,name_ar,role,state,current_task,last_heartbeat,updated_by,updated_at,state_label) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(agent_key) DO UPDATE SET name_ar=excluded.name_ar, role=excluded.role, state=excluded.state, current_task=excluded.current_task, last_heartbeat=excluded.last_heartbeat, updated_by=excluded.updated_by, updated_at=excluded.updated_at, state_label=excluded.state_label");''','up')
s=sub(s,'''    let n = 0;''','''    const topTodos = (b && b.todos && !Array.isArray(b.todos) && typeof b.todos === 'object') ? b.todos : null;
    let n = 0;''','n')
s=sub(s,'''        up.run(key, a.name || a.name_ar || key, a.role || '', st, String(a.current_task || '').slice(0, 300), now, String(a.updated_by || 'heartbeat'), now);
        delT.run(key);
        for (const t of (Array.isArray(a.todos) ? a.todos.slice(0, 200) : [])) {
          insT.run(key, String(t.id || t.todo_id || ''), String(t.title || '').slice(0, 300), String(t.status || ''), String(t.owner || ''), now);
        }''',
'''        up.run(key, a.name || a.name_ar || key, a.role || '', st, String(a.current_task || '').slice(0, 300), now, String(a.updated_by || 'heartbeat'), now, (String(a.state_label || '').trim().slice(0, 60) || null));
        const tl = Array.isArray(a.todos) ? a.todos : (topTodos && Array.isArray(topTodos[key]) ? topTodos[key] : null);
        if (tl) {
          delT.run(key);
          for (const t of tl.slice(0, 200)) {
            insT.run(key, String(t.id || t.todo_id || ''), String(t.title || '').slice(0, 300), String(t.status || ''), String(t.owner || ''), now);
          }
        }''','loop')
s=sub(s,"""  return { state: st, label: st === 'waiting' ? 'مستني' : 'شغال', stale: false };""","""  return { state: st, label: st === 'waiting' ? 'مستني' : 'عنده شغل مفتوح', stale: false };""",'label')
s=sub(s,"""      status_label: noPulse ? 'لا يوجد نبض' : d.label,""","""      status_label: noPulse ? 'لا يوجد نبض' : ((r && String(r.state_label || '').trim()) || d.label),""",'lbl-layout')
s=sub(s,"""      status: d.state, status_label: d.label, state_source: 'derived', role: r.role || '',""","""      status: d.state, status_label: (String(r.state_label || '').trim() || d.label), state_source: 'derived', role: r.role || '',""",'lbl-extra')
shutil.copy2(p,p+'.bak-state-'+TS); io.open(p,'w',encoding='utf-8').write(s)
print('aihq.js patched -> backup aihq.js.bak-state-'+TS)

q='public/aihq.js'; t=io.open(q,encoding='utf-8').read()
t=sub(t,"""    working: { label: 'شغال', cls: 'w', why: 'فيه شغل بيحصل منه دلوقتي — بيطلع من مكتبه ويساعد' },""","""    working: { label: 'عنده شغل مفتوح', cls: 'w', why: 'فيه شغل بيحصل منه دلوقتي — بيطلع من مكتبه ويساعد' },""",'st-working')
t=sub(t,"""  function stPill(k) {
    var s = stOf(k);
    return el('span', 'hq-st ' + s.cls, [el('i', 'hq-dot'), s.label]);""","""  function stPill(k, lbl) {
    var s = stOf(k);
    return el('span', 'hq-st ' + s.cls, [el('i', 'hq-dot'), (lbl && String(lbl).trim()) || s.label]);""",'stpill')
t=sub(t,"""      var st = stOf(a.status);
      var b = el('button', 'hq-desk st-' + (ST[a.status] ? a.status : 'idle'));
      b.type = 'button';
      b.style.animationDelay = (idx * 45) + 'ms';
      b.setAttribute('title', a.name + ' — ' + st.label);""","""      var st = stOf(a.status);
      var lbl = (a.status_label && String(a.status_label).trim()) || st.label;
      var b = el('button', 'hq-desk st-' + (ST[a.status] ? a.status : 'idle'));
      b.type = 'button';
      b.style.animationDelay = (idx * 45) + 'ms';
      b.setAttribute('title', a.name + ' — ' + lbl);""",'desk-title')
t=sub(t,"""        el('div', 'hq-desk-top', [a.code ? el('span', 'hq-code', a.code) : null, stPill(a.status)]),""","""        el('div', 'hq-desk-top', [a.code ? el('span', 'hq-code', a.code) : null, stPill(a.status, lbl)]),""",'desk-pill')
shutil.copy2(q,q+'.bak-state-'+TS); io.open(q,'w',encoding='utf-8').write(t)
print('public/aihq.js patched -> backup public/aihq.js.bak-state-'+TS)

mp='release-files.json'
m=json.load(open(mp), object_pairs_hook=collections.OrderedDict)
h=m['hashes']
for f in ['public/aihq.js','public/assistant-voice.js']:
    md5=hashlib.md5(open(f,'rb').read()).hexdigest()
    old=h.get(f)
    h[f]= md5 if (old is None or len(old)==32) else md5[:8]
    print('manifest', f, old, '->', h[f])
shutil.copy2(mp,mp+'.bak-state-'+TS)
json.dump(m, open(mp,'w'), ensure_ascii=False, separators=(',',':'))
print('tour.js entry kept:', h.get('public/tour.js'))
