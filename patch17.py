import io,os,shutil,datetime
root=os.path.expanduser('~/domains/test.diziel.app/nodejs')
stamp=datetime.datetime.now().strftime('%Y%m%d-%H%M')
bak=os.path.expanduser('~/backups/manual/%s-expenses-table-test'%stamp); os.makedirs(bak,exist_ok=True)
for f in ('public/app.js','portal.js'):
    shutil.copy(os.path.join(root,f),os.path.join(bak,os.path.basename(f)))
p=os.path.join(root,'public/app.js'); s=io.open(p,encoding='utf-8').read()
def rep(old,new,tag):
    global s
    assert s.count(old)==1, 'MISS '+tag
    s=s.replace(old,new)

# 1) حالة المصروفات قبل orderTotal (عشان paintPay يقدر يستخدمها)
rep("  const orderTotal = () => {",
"""  // 2026-12-07 (محمد — 74593402): مصروفات الطلب — أكتر من سطر (نوع + مبلغ) ومجموعهم على الإجمالي
  const expRows = [];
  const expSum = () => expRows.reduce((a, r) => a + (+r.amt.value || 0), 0);
  const orderTotal = () => {""", 'expstate')

# 2) الإجمالي يشمل المصروفات
rep("""    if (priceState === 'counter' && c && +c > 0) return +c;
    return priceHint != null ? +priceHint : null;""",
"""    if (priceState === 'counter' && c && +c > 0) return Math.round(+c + expSum());
    return priceHint != null ? Math.round(+priceHint + expSum()) : null;""", 'total')

# 3) سطر المصروفات جوه بلوك الدفع
rep("  const payRestEl = h('div', { style: 'font-weight:700;font-size:15px;padding:6px 0' }, '—');",
"""  const payRestEl = h('div', { style: 'font-weight:700;font-size:15px;padding:6px 0' }, '—');
  const payExpEl = h('div', { style: 'display:none;font-size:13px;margin:2px 0 8px;color:#0b2240' }, '');""", 'payexp')
rep("  const paintPay = () => {\n    const tot = orderTotal(), cust = payNum(custodyIn);",
"""  const paintPay = () => {
    const tot = orderTotal(), cust = payNum(custodyIn);
    { const ex = expSum(); payExpEl.style.display = ex > 0 ? '' : 'none'; if (ex > 0) payExpEl.textContent = 'المصروفات: ' + payMoney(ex) + ' (متضافة على إجمالي الطلب)'; }""", 'paintpay')
rep("""      h('div', { class: 'field' }, h('label', {}, 'إجمالي عند التحميل'), payLoadEl),
      h('div', { class: 'field' }, h('label', {}, 'الباقي عند التفريغ'), payRestEl)),""",
"""      h('div', { class: 'field' }, h('label', {}, 'إجمالي عند التحميل'), payLoadEl),
      h('div', { class: 'field' }, h('label', {}, 'الباقي عند التفريغ'), payRestEl)),
    payExpEl,""", 'payexpdom')

# 4) قسم ٥: المصروفات (سطور نوع + مبلغ) + التأمين
old = """  const expAmt2 = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'المبلغ (ج.م)' });
  const expNote2 = h('input', { placeholder: 'ملاحظة: رسوم طريق / كوبري / تعتيق …' });
  const secMoney = h('div', {}, expLine,
    h('div', { class: 'dz-sec-h' }, '٩. المصروف (مكان مؤقت — بانتظار تأكيد معناه)'),
    h('div', { class: 'grid' }, fld('expense_amount', 'مبلغ المصروف (ج.م)', expAmt2), fld('expense_note', 'ملاحظة المصروف', expNote2)),
    h('div', { class: 'dz-sec-h' }, '١٠. التأمين على البضاعة'), insWrap);"""
new = """  const EXP_KINDS = ['مصروف طريق', 'مصروف حمولة', 'مصروف تفريغ', 'تصاريح', 'غرامات أوزان'];
  const expList = h('div', {});
  const expSumEl = h('div', { style: 'display:none;font-size:13px;font-weight:700;margin:4px 0 8px;color:#0b2240' }, '');
  const paintExpSum = () => { const s2 = expSum(); expSumEl.style.display = s2 > 0 ? '' : 'none'; expSumEl.textContent = s2 > 0 ? 'إجمالي المصروفات: ' + fmtNum(Math.round(s2)) + ' ج.م' : ''; };
  const addExpRow = () => {
    const kind = sel(EXP_KINDS, '— النوع —');
    const amt = h('input', { type: 'number', min: 0, step: 'any', inputmode: 'decimal', placeholder: 'المبلغ (ج.م)' });
    kind.style.flex = '1 1 auto'; amt.style.flex = '0 0 104px';
    const row = h('div', { style: 'display:flex;gap:6px;align-items:center;margin:0 0 8px' }, kind, amt);
    const del = h('button', { type: 'button', class: 'btn ghost sm', style: 'flex:0 0 auto', 'aria-label': 'امسح السطر', onclick: () => { const i = expRows.findIndex((r) => r.node === row); if (i >= 0) expRows.splice(i, 1); row.remove(); paintExpSum(); } }, '×');
    row.append(del);
    expRows.push({ kind, amt, node: row });
    amt.addEventListener('input', paintExpSum); kind.addEventListener('change', paintExpSum);
    expList.append(row); paintExpSum();
  };
  addExpRow();
  const expAdd = h('button', { type: 'button', class: 'btn ghost sm', onclick: addExpRow }, '+ أضف مصروف');
  const secMoney = h('div', {},
    h('div', { class: 'dz-sec-h' }, '٩. المصروف (نوع + مبلغ)'), expList, expAdd, expSumEl,
    h('div', { class: 'dz-sec-h' }, '١٠. التأمين على البضاعة'), insWrap);"""
rep(old,new,'sec5')

# 5) الحفظ على السيرفر
rep("    b.custody_amount = payNum(custodyIn);",
"""    { const exs = expRows.map((r) => ({ kind: String(r.kind.value || ''), amount: Math.round((+r.amt.value || 0) * 100) / 100 })).filter((x) => x.amount > 0); if (exs.length) b.expenses = exs; }
    b.custody_amount = payNum(custodyIn);""", 'payload')
io.open(p,'w',encoding='utf-8').write(s)

# 6) السيرفر: جدول مصروفات الطلب
p2=os.path.join(root,'portal.js'); t=io.open(p2,encoding='utf-8').read()
old2 = "const NT = require('./notify');"
assert t.count(old2)==1
new2 = """const NT = require('./notify');
        {   // 2026-12-07 (محمد — 74593402): مصروفات الطلب في جدول مستقل (نوع + مبلغ لكل سطر)
          try {
            const exs = Array.isArray(b.expenses) ? b.expenses : [];
            D.db.prepare("CREATE TABLE IF NOT EXISTS request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, amount REAL, created_at TEXT)").run();
            if (exs.length) D.db.prepare("DELETE FROM request_expenses WHERE offer_code=?").run(code);
            const ins = D.db.prepare("INSERT INTO request_expenses(offer_code,kind,amount,created_at) VALUES(?,?,?,?)");
            exs.forEach((x) => { const k = String((x && x.kind) || '').slice(0, 60), a = Math.round((+((x && x.amount) || 0)) * 100) / 100; if (a > 0) ins.run(code, k, a, D.now()); });
          } catch (e) {}
        }"""
t=t.replace(old2,new2)
io.open(p2,'w',encoding='utf-8').write(t)
print('ok',bak)
