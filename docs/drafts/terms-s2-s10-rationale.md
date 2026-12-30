# §2 and §10 — proposed change, ready but NOT applied

**Status: proposal for the lawyer and Mohamed. Nothing applied, nothing published.**
`terms-s2-s10-proposed.diff` in this folder is a unified diff against `templates/legal/terms.html`. It applies cleanly (`git apply --check` passes).

## Why this exists

The footer disclaimer now says, by Mohamed's order:

> «ديزل، شركة الشبكة العنكبوتية للنقل البري، وسيط نقل، وتتعاقد باسمها لحساب العميل. ديزل ليست ناقلًا ولا تملك الوحدة الناقلة…»

while §2 of the same page still says:

> «ديزل وكيل بالعمولة للنقل، طبقًا للمادة ٢٧٣ من قانون التجارة ١٧ لسنة ١٩٩٩، وتُطبَّق عليها أحكام الوكالة بالعمولة وفقًا للمادة ٢٧٤…»

Two descriptions of the same company on one page. Mohamed's own reason for dropping "commission agent" was that a commission agent for carriage may be treated as a carrier — which is exactly the exposure §2 creates. And §10's liability shield is built on the §2 characterisation, so the two have to move together or the shield loses its base.

## What the diff changes

**§2 — the characterisation.** Removes the Article 273/274 anchor and the words «وكيل بالعمولة», and keeps every protective statement (contracts in its own name, for the customer's account, brokerage commission, no carriage with its own means, not a carrier, operator named on the waybill is responsible).

Proposed text (option A, in the diff):

> ديزل وسيط نقل، تتعاقد باسمها مع الجهة المشغّلة لحساب العميل، وتتقاول عمولة وساطة عن الوساطة في النقل. ديزل لا تتولى النقل بوسائلها، ولا تملك الوحدة الناقلة، ولا تُعد ناقلًا. النقل بتنفّذه الجهة المشغّلة المذكورة في البوليصة، وهي المسؤولة عن البضاعة من الاستلام حتى التسليم. استخدام المنصة معناه قبول الشروط دي.

**§10 paragraph 2 — the shield, restated on the new basis.** Instead of "Diziel's liability is limited to choosing a licensed carrier and contracting with it", it lists the broker's actual duties and limits compensation for breaching them to the commission, keeping the gross-error/fraud carve-out.

Proposed text (in the diff):

> مسؤولية ديزل مقصورة على أداء واجباتها كوسيط: التحقق من رخصة الجهة المشغّلة وسريانها، والتعاقد معها لحساب العميل، وتوثيق النقلة وإصدار البوليصة، ومتابعة الشكوى حتى إغلاقها. وتعويض ديزل عند الإخلال بهذه الواجبات في حدود عمولة الوساطة عن النقلة. ولا تتحمل ديزل تعويضًا عن تلف أو نقص أو ضياع أو تأخير في البضاعة نفسها إلا إذا ثبت خطؤها الجسيم أو غشها.

**§10 paragraph 3 — one added clause.** The 7-day notification bar stays, but is now expressly without prejudice to the customer's right to go against the carrier directly:

> … ولا يُعتد بأي مطالبة لم تُثبت وقت الاستلام أو لم تُخطر في الميعاد، وذلك دون إخلال بحق العميل في الرجوع على الناقل مباشرة.

## Option B — if the lawyer prefers to keep a statutory reference

Some reviewers prefer not to leave the agency basis completely silent. Then §2 becomes:

> ديزل وسيط في النقل، تتعاقد باسمها لحساب العميل مقابل عمولة وساطة، ولا تنطبق عليها أحكام الناقل. النقل بتنفّذه الجهة المشغّلة المذكورة في البوليصة…

No article number, but the negative is stated explicitly. Pick one; do not merge the two.

## What the lawyer has to decide

1. **§2 basis:** option A, option B, or keep Article 273/274 with a different construction. This is a characterisation question, not a wording question.
2. **Does dropping the anchor weaken the shield?** A court can characterise by substance regardless of the label. The proposal keeps every factual element that supports "broker, not carrier", but only a lawyer can say whether that is enough.
3. **§10 cap:** compensation limited to the commission on the trip, with gross error and fraud carved out. Confirm this survives scrutiny.
4. **§10 notification bar:** 7 days from delivery, claim recorded on the waybill at receipt. Confirm the bar is enforceable and that the added "without prejudice" sentence does not undermine it.
5. **Knock-on clauses to re-read after the change:** §11 (insurance, Diziel not a party), §12 (financial claims routed to the carrier), §17 (referral line), and the footer disclaimer.

## If approved, the work is

1. `git apply docs/drafts/terms-s2-s10-proposed.diff`
2. Update the English draft `docs/drafts/en-terms.md` §2 and §10 to match the approved option (it currently mirrors the Article 273/274 text).
3. Run: `test/legal-pages.test.js` · `test/legal-addr.test.js` · `test/prod-address-phone-data.test.js` · `test/567-disclaimer.test.js`.
4. Nothing to regenerate (the page is a static template served through `legaladdr.fill`).

## Not in this proposal

- The 30-day complaint reply (§12), the 0.5%/day delay penalty (§8) and the three-instalment payment (§6) are separate review items in `en-terms.md`.
- The three contract files in `docs/contracts/` (`AGR-C-v4`, `AGR-P-v1`, `AGR-S-v3`) still describe the company as a commission agent. They are legal records, not pages; they move only with the same decision.
