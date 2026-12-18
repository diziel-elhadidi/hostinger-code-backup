# تعارضات الحزمة ب (i18n-deploy-900-b)

**القرار (main، ١٨ ديسمبر ٢٠٢٦):** إنجليزي دفعة أ يفضل زي ما هو في الـ١٧، ونضيف الـ٨٦٥ الجداد بس.

**الأسباب:** دفعة أ متكومّتة ومدفوعة فعلًا؛ و`ui.10087` في الجديد بيقول `plan` مع عدد، و`ui.10113` بحرف صغير `expert:` وسط سطر؛ ومصطلحين لحاجة واحدة (`prospects` ضد `leads`).

المجموع في الحزمة ب: **899** · جديد: **865** · مكرر بنفس الإنجليزي: **17** · متعارض: **17**

## الـ١٧ المتعارضة — المفتاح · العربي · دفعة أ (المعتمد) · دفعة ب (مرفوض)

| المفتاح | العربي | المعتمد (أ) | المرفوض (ب) |
|---|---|---|---|
| `ui.9876` | آخر نسخة منزّلة منذ ${al.backup_age_days} يوم. نزّل نسخة جديدة من #/backup (أسبوعياً). | Last downloaded copy was ${al.backup_age_days} days ago. Download a new one from #/backup (weekly). | Last backup downloaded ${al.backup_age_days} days ago. Download a new backup from #/backup (weekly). |
| `ui.9916` | ${gp.label} (${all.length} ملف • يُجهَّز ${all.filter(x => /بيتجهز/.test(x.status)).length}) | ${gp.label} (${all.length} files • ${all.filter(x => /بيتجهز/.test(x.status)).length} in progress) | ${gp.label} (${all.length} files • ${all.filter(x => /بيتجهز/.test(x.status)).length} prepared) |
| `ui.9934` | الإصدار المنشور: ${bd.released_patch \|\| bd.version} | Released build: ${bd.released_patch \|\| bd.version} | Deployed version: ${bd.released_patch \|\| bd.version} |
| `ui.9973` | في القديمة ${d.old_leads} عميل محتمل • سيُضاف ${d.will_add} • مكرر (موجود) ${d.duplicates} • فارغ ${d.empty} | In the old one: ${d.old_leads} leads • ${d.will_add} will be added • duplicate (existing) ${d.duplicates} • empty ${d.empty} | In the old one ${d.old_leads} prospects • to be added ${d.will_add} • duplicate (existing) ${d.duplicates} • empty ${d.empty} |
| `ui.9987` | رقم الرسالة | Message reference | Message number |
| `ui.10010` | نقل ${sel.size} سجل إلى مرحلة «${st}»؟ | Move ${sel.size} records to the stage "${st}"? | Move ${sel.size} records to the "${st}" stage? |
| `ui.10015` | + ${rest.length} بيانات — اضغط للتفاصيل | + ${rest.length} details — tap for the details | + ${rest.length} details — tap for more |
| `ui.10043` | سعر مقترح من السجل: متوسط ${money2(r.avg)} للشاحنة على ${r.n} سعر (من ${money2(r.min)} إلى ${money2(r.max)}). اقتراح فقط. | Suggested price from the log: average ${money2(r.avg)} per truck over ${r.n} prices (from ${money2(r.min)} to ${money2(r.max)}). A suggestion only. | Suggested price from the record: average ${money2(r.avg)} for the truck over ${r.n} prices (from ${money2(r.min)} to ${money2(r.max)}). A suggestion only. |
| `ui.10055` | تأكيد التسليم | Confirm delivery | Delivery confirmation |
| `ui.10062` | اعتماد صرف مستحق المورد عن الرحلة ${row.code}${row.sinv != null ? ' (' + moneyC(row.sinv, row.s_cur, 2) + ')' : ''}؟ بعد الاعتماد يُقفل حساب المورد على الرحلة. | Approve paying the supplier's due for trip ${row.code}${row.sinv != null ? ' (' + moneyC(row.sinv, row.s_cur, 2) + ')' : ''}? After approval the supplier's account on the trip is locked. | Approve paying the supplier dues for trip ${row.code}${row.sinv != null ? ' (' + moneyC(row.sinv, row.s_cur, 2) + ')' : ''}? After approval the supplier account on the trip is closed. |
| `ui.10076` | أرشفة ${row.code}؟ سيختفي من القائمة ويبقى في زر (الأرشيف). | Archive ${row.code}? It disappears from the list and stays under the (archive) button. | Archive ${row.code}? It disappears from the list and stays in the (Archive) tab. |
| `ui.10078` | نقل العميل المحتمل إلى مرحلة «${s}»؟ | Move the lead to the stage "${s}"? | Move the prospect to the "${s}" stage? |
| `ui.10080` | ⏳ عهدة سجّلها ${row.reported_by \|\| 'الأوبريشن'} وبانتظار اعتماد الحسابات. لن تدخل حساب الرحلة قبل الاعتماد. | ⏳ Custody recorded by ${row.reported_by \|\| 'الأوبريشن'} and awaiting accounts approval. It will not enter the trip account before approval. | ⏳ Custody recorded by ${row.reported_by \|\| 'الأوبريشن'} and awaiting accounts approval. It does not enter the trip account before approval. |
| `ui.10086` | ${p.name} (${p.n + (p.docs ? p.docs.n : 0)}) · ${p.n_due ? 'مخطط بتواريخ ' + p.pct + '%' : 'تقديري — مفيش تواريخ ' + p.pct + '%'} · منجز بإثبات ${p.n ? Math.round(100 * (p.proof_done \|\| 0) / p.n) : 0}% | ${p.name} (${p.n + (p.docs ? p.docs.n : 0)}) · ${p.n_due ? 'مخطط بتواريخ ' + p.pct + '%' : 'تقديري — مفيش تواريخ ' + p.pct + '%'} · done with proof ${p.n ? Math.round(100 * (p.proof_done \|\| 0) / p.n) : 0}% | ${p.name} (${p.n + (p.docs ? p.docs.n : 0)}) · ${p.n_due ? 'مخطط بتواريخ ' + p.pct + '%' : 'تقديري — مفيش تواريخ ' + p.pct + '%'} · done with evidence ${p.n ? Math.round(100 * (p.proof_done \|\| 0) / p.n) : 0}% |
| `ui.10087` | ${lbl} — ${ps.length} خطة | ${lbl} — ${ps.length} plans | ${lbl} — ${ps.length} plan |
| `ui.10092` | ❄ الخطة مجمّدة ${cur.frozen_ver} · ${String(cur.frozen_at \|\| '').slice(0, 10)} · ${cur.frozen_by \|\| ''} · ${cur.freeze_mode === 'full' ? 'تجميد كامل' : 'تجميد النطاق: العناوين والمراحل والاعتماديات والإضافة والحذف والنقل مقفولة، والحالة والنسبة والإثباتات متاحة'} | ❄ Plan frozen ${cur.frozen_ver} · ${String(cur.frozen_at \|\| '').slice(0, 10)} · ${cur.frozen_by \|\| ''} · ${cur.freeze_mode === 'full' ? 'تجميد كامل' : 'تجميد النطاق: العناوين والمراحل والاعتماديات والإضافة والحذف والنقل مقفولة، والحالة والنسبة والإثباتات متاحة'} | ❄ The plan is frozen ${cur.frozen_ver} · ${String(cur.frozen_at \|\| '').slice(0, 10)} · ${cur.frozen_by \|\| ''} · ${cur.freeze_mode === 'full' ? 'تجميد كامل' : 'تجميد النطاق: العناوين والمراحل والاعتماديات والإضافة والحذف والنقل مقفولة، والحالة والنسبة والإثباتات متاحة'} |
| `ui.10113` | · الخبير: ${r.doc_expert} | · Expert: ${r.doc_expert} | · expert: ${r.doc_expert} |

## المكرر بنفس الإنجليزي (اتساب برضه على دفعة أ)

| المفتاح | العربي |
|---|---|
| `ui.9672` | مثال: ميناء الإسكندرية |
| `ui.9834` | وصف الشاحنة |
| `ui.9874` | وآخرون (${al.no_email.length - 2}) |
| `ui.9937` | حجم القاعدة ${kb(d.db_bytes)} • نسخ محفوظة على السيرفر: ${d.files.length} (${kb(d.files_total_bytes)}) من ${d.keep} • آخر تنزيل: ${d.last_download ? tm(d.last_download) : 'لا يوجد'} |
| `ui.9979` | حجم القاعدة ${(d.size_bytes / 1048576).toFixed(1)}MB (+WAL ${(d.wal_bytes / 1048576).toFixed(1)}MB) • ${d.tables.length} جدول • ${d.total_rows} صف |
| `ui.10004` | ، ${bad.length} فشلت |
| `ui.10005` | ${sel.size} محدد |
| `ui.10006` | أرشفة ${sel.size} سجل؟ |
| `ui.10038` | فلتر متقدم |
| `ui.10067` | اعتماد القيد ${row.code} وترحيله للحسابات؟ |
| `ui.10079` | عهدة ملغاة${row.void_reason ? ': ' + row.void_reason : ''}. لا تدخل في حساب الرحلة. |
| `ui.10081` | الحسابات رفضت العهدة${row.review_note ? ': ' + row.review_note : ''}. لا تدخل في حساب الرحلة. |
| `ui.10083` | معتمد${row.decided_by ? ' من ' + row.decided_by : ''}. الخصم دخل حساب الرحلة. |
| `ui.10084` | ${row.status}${row.decision_note ? ': ' + row.decision_note : ''}. لا يوجد خصم على الرحلة. |
| `ui.10118` | م${k}${cur.phases.find(x => x.no === k) ? ': ' + phName(k) : ' (جديدة)'} |
| `ui.10121` | المرحلة: ${phName(r.phase)} |
| `ui.10122` | الخطة: ${planNameOf(r.plan_id) \|\| '—'} |
