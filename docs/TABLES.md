# الجداول — نظام ديزل

> الملف ده **آلي**: بيتولّد من قاعدة البيانات الحية (`~/domains/dashboard.diziel.app/ops-data/app.db`) بـ`node docs/build.js`.

> ملاحظة: العلاقات في النظام **منطقية** (في الكود و`meta.js`) مش مفاتيح خارجية معلنة في SQLite، عشان كده عمود المفاتيح فاضي في أغلب الجداول. خريطة العلاقات الأساسية في [المعمارية](ARCHITECTURE.md).

| # | الجدول | الصفوف | الأعمدة | مفاتيح خارجية معلنة |
|---|---|---|---|---|
| 1 | `activities` | 0 | 14: id, ref_e, ref_code, kind, note, remind_at, remind_to, done … | — |
| 2 | `admin_grants` | 0 | 8: id, username, section, granted_by, granted_at, expires_at, revoked_at, revoked_by | — |
| 3 | `advisor_warnings` | 0 | 9: id, advisor_code, kind, text, where_at, action, status, decision_id … | — |
| 4 | `agent_alias` | 24 | 5: agent_key, layout_id, note, created_at, created_by | — |
| 5 | `agent_notifications` | 182 | 7: id, agent_code, task_id, type, text, read_at, created_at | — |
| 6 | `agent_payouts` | 0 | 8: id, agent, amount, date, note, by, by_name, at | — |
| 7 | `agent_status` | 0 | 9: agent_key, name_ar, role, state, current_task, last_heartbeat, updated_by, updated_at … | — |
| 8 | `agent_todos` | 0 | 6: agent_key, todo_id, title, status, owner, updated_at | — |
| 9 | `agents` | 2 | 17: id, code, user_id, name, phone, area, track, status … | — |
| 10 | `alert_seen` | 0 | 3: user_id, key, seen_at | — |
| 11 | `api_audit` | 10 | 11: id, at, key_id, key_name, endpoint, method, status, latency_ms … | — |
| 12 | `api_hook_log` | 1 | 8: id, hook, event, at, status, attempts, error, duration_ms | — |
| 13 | `api_hooks` | 0 | 12: id, key_id, url, secret, events, active, created_at, created_by … | — |
| 14 | `api_idem` | 1 | 5: key_id, idem_key, endpoint, response, at | — |
| 15 | `api_keys` | 1 | 19: id, name, prefix, hash, side, party, scopes, rate_limit … | — |
| 16 | `app_items` | 26 | 7: id, app_key, src, ref, note, added_by, added_at | — |
| 17 | `app_stages` | 30 | 7: id, app, stage_no, stage_name, status, note, updated_at | — |
| 18 | `apps` | 5 | 8: key, name, owner_agent, owner_human, project_code, status, created_at, updated_at | — |
| 19 | `archived` | 0 | 4: ref_e, ref_code, at, by | — |
| 20 | `attachments` | 10 | 16: id, entity, ref_code, kind, name, mime, size, stored … | — |
| 21 | `audit` | 3947 | 8: id, at, user, action, entity, code, detail, ip | — |
| 22 | `auto_log` | 25 | 7: id, at, rule, ok, sent, detail, test | — |
| 23 | `auto_rules` | 8 | 6: key, cfg, last_slot, last_run, last_ok, last_msg | — |
| 24 | `auto_sent` | 10 | 3: rule, ref, at | — |
| 25 | `backup_auto` | 1 | 15: id, enabled, pw_enc, set_by, set_at, last_day, last_at, last_ok … | — |
| 26 | `backup_last_saved` | 1 | 8: id, name, folder, bytes, sha, verified, at, by | — |
| 27 | `backup_log` | 14 | 12: id, ts, user, dest, bytes, sha, ok, note … | — |
| 28 | `blocked_devices` | 0 | 5: user_id, did, label, blocked_at, blocked_by | — |
| 29 | `bol_counters` | 2 | 2: key, val | — |
| 30 | `bol_decisions` | 0 | 9: id, bol_no, version, decision, reason, user_id, username, party … | — |
| 31 | `bol_pay_links` | 0 | 15: id, bol_id, bol_no, milestone, amount, cur, product_code, redirect_url … | — |
| 32 | `bol_payments` | 0 | 14: id, bol_id, operation, amount, cur, paid_at, ref, status … | out_channel_id→pay_channels.id · in_channel_id→pay_channels.id |
| 33 | `bol_signatures` | 0 | 7: id, bol_id, version, role, signer_name, method, signed_at | bol_id→bols.id |
| 34 | `bol_versions` | 0 | 6: id, bol_id, version, change_note, changed_by, changed_at | bol_id→bols.id |
| 35 | `bols` | 0 | 13: id, bol_no, seal_no, verify_code, op_code, wo_code, version, status … | — |
| 36 | `car_entries` | 0 | 14: id, truck, kind, category, amount, date, note, by_kind … | — |
| 37 | `cargo_safety` | 11 | 5: id, code, name_ar, active, sort | — |
| 38 | `cargo_trailers` | 37 | 2: cargo, trailer | — |
| 39 | `cargo_types` | 22 | 9: id, code, name_ar, name_en, descr, active, sort, created_at … | — |
| 40 | `chain_log` | 0 | 14: id, at, kind, truck, trailer, driver, agent, from_value … | — |
| 41 | `chg_tmp` | 50 | 4: id, username, old_role, new_role | — |
| 42 | `client_contracts` | 0 | 33: id, party_code, kind, trucks_count, truck_type, duration, from_place, to_place … | — |
| 43 | `comments` | 0 | 7: id, ref_e, ref_code, body, created_at, created_by_id, created_by | — |
| 44 | `custody` | 0 | 24: id, code, date, operation, side, amount, method, received_by … | — |
| 45 | `decision_opinions` | 0 | 7: id, decision_id, advisor_code, opinion, warning, created_at, recommendation | — |
| 46 | `decision_path` | 0 | 6: id, decision_id, from_ref, to_ref, note, created_at | — |
| 47 | `decisions` | 83 | 19: id, text, decided_by, decided_at, source, dept, task_id, artifact_url … | — |
| 48 | `demo_pref` | 2 | 3: username, on_, at | — |
| 49 | `dept_decisions` | 0 | 13: id, dept, subject, kind, title, details, status, decided_on … | — |
| 50 | `dept_owners` | 11 | 6: id, dept, owner_code, status, note, updated_at | — |
| 51 | `dept_staff` | 3 | 9: dept, username, level, p_add, p_edit, p_del, p_dec, set_by … | — |
| 52 | `dev_defects` | 31 | 15: id, title, details, severity, status, screen, plan_id, resolution … | — |
| 53 | `dev_doc_files` | 0 | 8: id, doc_id, name, mime, size, stored, by, at | — |
| 54 | `dev_docs` | 5 | 12: id, title, kind, status, link, note, role, updated_by … | — |
| 55 | `dev_plan` | 168 | 24: id, title, status, pct, pct_set, owner, owner_kind, note … | — |
| 56 | `dev_plan_hist` | 23 | 10: id, item_id, at, by, action, field, before, after … | — |
| 57 | `dev_plan_log` | 0 | 11: id, plan_id, at, by, action, ver, detail, reason … | — |
| 58 | `dev_plan_phases` | 26 | 3: plan_id, no, name | — |
| 59 | `dev_plan_proof` | 3 | 16: id, plan_id, kind, title, url, name, mime, size … | — |
| 60 | `dev_plans` | 9 | 13: id, name, kind, dept, note, created_by, created_at, frozen … | — |
| 61 | `device_locs` | 0 | 8: id, user_id, did, lat, lng, acc, ts, ip | — |
| 62 | `device_platforms` | 55 | 7: user_id, platform, did, ua, first_seen, last_seen, n | — |
| 63 | `docstore_tokens` | 0 | 11: id, name, prefix, hash, sections, created_by, created_at, last_used_at … | — |
| 64 | `document_access` | 8 | 9: id, doc_id, action, actor, actor_name, actor_kind, ip, detail … | — |
| 65 | `document_access_log` | 0 | 10: id, request_id, user_id, role, attachment_id, owner_ref, action, platform … | — |
| 66 | `document_access_requests` | 0 | 15: id, operation_id, attachment_id, doc_kind, requester_id, requester_role, reason, status … | attachment_id→attachments.id |
| 67 | `document_sections` | 9 | 5: key, title, roles, upload_roles, sort | — |
| 68 | `documents` | 0 | 21: id, code, name, mime, ext, kind, size, stored … | — |
| 69 | `driver_invites` | 0 | 9: id, party, agent, driver, status, note, created_at, created_by … | — |
| 70 | `driver_links` | 7 | 13: id, driver, truck, party, status, note, requested_by, requested_at … | — |
| 71 | `driver_moves` | 0 | 11: id, code, date, driver, from_supplier, to_supplier, by, created_at … | — |
| 72 | `driver_unlinks` | 5 | 11: id, link, by_side, by_user, reason, status, admin_needed, decided_by … | — |
| 73 | `drivers` | 2 | 28: id, code, name, national_id, phone, phone2, license_no, license_class … | — |
| 74 | `dz_request_events` | 88 | 8: id, request_id, at, actor, kind, from_status, to_status, note | request_id→dz_requests.id |
| 75 | `dz_requests` | 88 | 12: id, ref, title, details, source, source_ref, status, owner_label … | — |
| 76 | `employees` | 57 | 13: id, code, name, role, phone, status, notes, created_at … | — |
| 77 | `expenses` | 0 | 23: id, code, date, category, amount, method, payee, truck … | — |
| 78 | `file_entries` | 12 | 9: id, group_id, name, kind, status, version, note, created_by … | — |
| 79 | `file_groups` | 3 | 8: id, key, label, descr, sort, auto, created_by, updated_at | — |
| 80 | `fin_permits` | 7 | 10: id, username, capability, granted_by, granted_at, reason, revoked_by, revoked_at … | — |
| 81 | `guide_events` | 613 | 6: id, user_id, event, step_id, role, ts | — |
| 82 | `guide_steps` | 50 | 9: id, role, stage, ord, title, body, media_id, action_url … | — |
| 83 | `hq_grants` | 2 | 8: id, username, granted_by, granted_at, expires_at, revoked_at, revoked_by, note | — |
| 84 | `hr_adjust` | 0 | 10: id, emp, month, date, kind, amount, note, payroll … | — |
| 85 | `hr_assign` | 0 | 3: emp, shift_id, site_ids | — |
| 86 | `hr_attendance` | 0 | 20: id, emp, username, day, in_at, in_lat, in_lng, in_acc … | — |
| 87 | `hr_leaves` | 0 | 13: id, emp, kind, from_date, to_date, days, reason, status … | — |
| 88 | `hr_pay` | 0 | 9: emp, salary, comm_basis, comm_pct, comm_fixed, leave_days, hire_date, updated_at … | — |
| 89 | `hr_payroll` | 0 | 19: id, emp, month, salary, commission, bonus, deductions, advances … | — |
| 90 | `hr_shifts` | 0 | 6: id, name, start_t, end_t, grace, active | — |
| 91 | `hr_sites` | 0 | 6: id, name, lat, lng, radius, active | — |
| 92 | `incidents` | 0 | 20: id, code, date, type, severity, status, title, operation … | — |
| 93 | `interactions` | 0 | 17: id, code, date, party, lead, type, topic, outcome … | — |
| 94 | `landing_files` | 86 | 5: snap_id, name, size, sha, mtime | — |
| 95 | `landing_snaps` | 3 | 10: id, at, by, kind, files, bytes, sha, name … | — |
| 96 | `leads` | 1099 | 20: id, code, name, contact, phone, email, stage, source … | — |
| 97 | `ledger` | 0 | 33: id, code, date, type, party, operation, offer, doc_no … | — |
| 98 | `legal_docs` | 1 | 13: id, kind, audience, version, title, body, status, required … | — |
| 99 | `login_otp` | 1 | 5: user_id, hash, expires, attempts, sent_at | — |
| 100 | `notifications` | 127 | 11: id, user_id, title, body, url, tag, at, read_at … | — |
| 101 | `offer_prices` | 1 | 10: id, offer, price, side, channel, reason, final, by … | — |
| 102 | `offers` | 1 | 73: id, code, date, client, lead, from_place, to_place, cargo … | — |
| 103 | `operations` | 1 | 116: id, code, offer, start_date, driver, truck, broker, calc … | — |
| 104 | `owner_accounts` | 1 | 4: username, decision_txt, set_by, at | — |
| 105 | `parties` | 8 | 34: id, code, name, type, phone, phone2, address, national_id … | — |
| 106 | `partner_grants` | 0 | 8: user_id, sections, sensitive, fin_manage, expires_at, suspended, granted_by, updated_at | — |
| 107 | `pay_channels` | 0 | 11: id, owner_user_id, kind, label, number, holder, active, created_by … | — |
| 108 | `phone_verify` | 0 | 14: user_id, phone, hash, expires, attempts, status, req_count, req_window … | — |
| 109 | `place_docs` | 0 | 14: id, place, kind, number, issuer, issued_at, expires_at, name … | — |
| 110 | `places` | 1 | 19: id, code, name, kind, lat, lng, addr_desc, contact_name … | — |
| 111 | `price_log` | 126 | 22: id, at, side, kind, party, party_name, offer, ref … | — |
| 112 | `proj_tasks` | 70 | 8: id, title, area, status, owner, note, created_at, updated_at | — |
| 113 | `projects` | 10 | 13: id, code, name, manager, status, due, details, created_by_name … | — |
| 114 | `push_keys` | 1 | 4: id, public, private, created_at | — |
| 115 | `push_subs` | 0 | 10: id, user_id, endpoint, p256dh, auth, ua, created_at, last_ok … | — |
| 116 | `push_tokens` | 0 | 9: id, user_id, token, platform, ua, created_at, last_ok, last_err … | — |
| 117 | `pw_reset` | 0 | 9: user_id, hash, expires, attempts, sent_at, req_count, req_window, verified … | — |
| 118 | `rate_hits` | 144 | 3: bucket, n, reset_at | — |
| 119 | `rec_requests` | 0 | 14: id, at, asked_by, client, cargo, tons, from_place, to_place … | — |
| 120 | `registered_devices` | 15 | 13: user_id, did, label, ua, ip, first_seen, last_seen, status … | — |
| 121 | `rent_bills` | 0 | 28: id, code, date, operation, from_date, to_date, qty, c_rate … | — |
| 122 | `repair_payments` | 0 | 11: id, user_id, driver_code, truck_code, date, workshop, description, amount … | — |
| 123 | `sales_places` | 0 | 5: id, kind, name, created_at, created_by | — |
| 124 | `sales_quotes` | 3 | 35: id, code, no, brand, status, client, client_name, client_en … | — |
| 125 | `saved_filters` | 0 | 6: id, user_id, entity, name, query, created_at | — |
| 126 | `sec_confirm` | 1 | 4: k, by, at, note | — |
| 127 | `sec_platforms` | 4 | 5: id, label, required, sort, hint | — |
| 128 | `sessions` | 61 | 8: token, user_id, expires, did, ua, ip, created, last_seen | — |
| 129 | `settings` | 44 | 2: k, v | — |
| 130 | `shortages` | 0 | 18: id, code, date, status, operation, qty, details, claim … | — |
| 131 | `signup_docs` | 14 | 15: id, signup_id, title, status, note, stored, name, mime … | — |
| 132 | `signup_requests` | 0 | 10: id, signup_id, from_place, to_place, cargo, tons, trucks_needed, notes … | — |
| 133 | `signups` | 5 | 21: id, user_id, kind, name, phone, contact, address, note … | — |
| 134 | `site_events` | 23 | 3: day, ev, n | — |
| 135 | `supplier_change_requests` | 0 | 14: id, code, truck, new_supplier, reason, old_supplier, status, decided_by … | — |
| 136 | `supplier_quotes` | 0 | 47: id, code, offer, supplier, status, note_out, deadline, requested_by … | — |
| 137 | `sys_decisions` | 144 | 12: id, decided_on, msg_no, source, title, details, area, patch … | — |
| 138 | `sys_flags` | 0 | 5: k, v, by_user, at, note | — |
| 139 | `task_handoffs` | 0 | 10: id, task_id, from_dept, to_dept, from_party, to_party, state, reason … | — |
| 140 | `tasks` | 86 | 37: id, code, title, project, assignee, due, priority, status … | — |
| 141 | `tax_payments` | 0 | 22: id, code, date, kind, period, amount, currency, method … | — |
| 142 | `track_links` | 3 | 9: id, token, operation, created_at, created_by, revoked, first_at, last_at … | — |
| 143 | `track_points` | 0 | 8: id, operation, lat, lng, acc, speed, ts, unverified | — |
| 144 | `trailer_types` | 9 | 9: id, code, name_ar, name_en, active, sort, created_at, updated_at … | — |
| 145 | `trailers` | 3 | 26: id, code, plate, type, status, supplier, owner, tons … | — |
| 146 | `trucks` | 5 | 44: id, code, head_plate, trailer, type, status, brand, model … | — |
| 147 | `trusted_devices` | 6 | 4: hash, user_id, fp, expires | — |
| 148 | `user_guide_state` | 100 | 5: user_id, role, step_id, status, updated_at | — |
| 149 | `users` | 39 | 29: id, username, name, role, salt, hash, active, employee … | — |

**149 جدول.** الجداول المشتقة (دفتر اليومية، ميزان المراجعة، المركز المالي) مش مخزّنة — بتتحسب من الحركة نفسها.