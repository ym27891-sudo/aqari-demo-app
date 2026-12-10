// finance_books.js : الدفاتر والقوائم المالية (اليومية العامة، دفتر الأستاذ، ميزان المراجعة، قائمة الدخل، الميزانية، التدفقات النقدية)
// كل البيانات الجديدة في مجموعات جديدة (fin_journal, fin_audit, fin_flags). القيود والسجلات إنشاء فقط (لا تعديل ولا حذف).
// القراءات: fin_journal + finance_transactions مرة واحدة عند فتح التبويب (والتحديث بزر)، و fin_audit/fin_flags عند الحاجة.

const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
const P = (x) => Math.round((Number(x) || 0) * 100);
const f = (v) => { const s = (Math.abs(v) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return (v < 0 ? '-' : '') + s; };
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const parseAmt = (s) => { const t = String(s == null ? '' : s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, '').trim(); if (t === '' || !/^-?\d+(\.\d{1,2})?$/.test(t)) return NaN; return Math.round(parseFloat(t) * 100); };

const FIXED = {
    1010: ['الخزينة', 'أصل'], 1020: ['البنوك', 'أصل'], 1100: ['العملاء', 'أصل'], 1300: ['مخزون وحدات (تحت البيع)', 'أصل'],
    2010: ['جدية حجوزات (عربون)', 'التزام'], 2020: ['عمولات مستحقة الدفع', 'التزام'], 3010: ['رأس المال', 'حقوق ملكية'],
    4010: ['إيراد مبيعات وحدات', 'إيراد'], 4020: ['إيراد إلغاء حجوزات (الجزء المحتجز)', 'إيراد'], 4030: ['خصم تعجيل (يخصم من المبيعات)', 'إيراد'],
    4040: ['إيراد جراجات', 'إيراد'], 4050: ['إيراد رسوم صيانة', 'إيراد'],
    5000: ['تكلفة الوحدات المباعة', 'مصروف'], 5010: ['مصروف عمولات', 'مصروف'], 5020: ['المرتبات والأجور', 'مصروف'], 5030: ['مصروفات عامة وإيجار', 'مصروف']
};
const METH = { cash: ['كاش', 1010], bank: ['تحويل بنكي', 1020] };
const CF_LABEL = { cust: 'تحصيلات من العملاء والحجوزات', oth: 'إيرادات أخرى', exp: 'مصروفات تشغيل', sal: 'مرتبات وأجور', comm: 'صرف عمولات', refund: 'مرتجع حجوزات', open: 'رصيد افتتاحي' };

// ---------------- permissions ----------------
const SCREENS = [
    ['journal', 'اليومية العامة', 'كل القيود، القيود المعلقة، القيد اليدوي', 'canAccJournal'],
    ['ledger', 'دفتر الأستاذ', 'حساب حساب + كشف العميل', 'canAccLedger'],
    ['stmt', 'كشف حساب العميل', 'بحث بالاسم: المدفوع والمتبقي والأقساط', 'canAccLedger'],
    ['tb', 'ميزان المراجعة', 'أرصدة كل الحسابات', 'canAccTB'],
    ['inc', 'قائمة الدخل', 'الإيرادات والمصروفات والربح', 'canAccIS'],
    ['bs', 'الميزانية', 'الأصول والالتزامات وحقوق الملكية', 'canAccBS'],
    ['cf', 'التدفقات النقدية', 'الداخل والخارج من الخزينة والبنك', 'canAccCF']
];
export const BOOKS_PERM_KEYS = SCREENS.map((s) => s[3]).concat(['canAccPending', 'canAccManual', 'canAccAudit', 'canAccCorrect', 'canAccSettings', 'canAccSalesConfirm']);

// ---------------- stores ----------------
async function realStore(ctx) {
    const { db, auth } = await import('./firebase-config.js');
    const fs = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    const { collection, getDocs, addDoc, updateDoc, doc: fsDoc, serverTimestamp } = fs;
    const ms = (t) => (t && typeof t.toMillis === 'function') ? t.toMillis() : (t ? new Date(t).getTime() : 0);
    const who = () => ({ by: auth.currentUser ? auth.currentUser.uid : '', byName: ctx.userName() || (auth.currentUser && auth.currentUser.email) || '' });
    return {
        async loadJournal() { const s = await getDocs(collection(db, 'fin_journal')); return s.docs.map((d) => ({ id: d.id, ...d.data(), atMs: ms(d.data().at) })); },
        async addJournal(e) { const r = await addDoc(collection(db, 'fin_journal'), { ...e, ...who(), at: serverTimestamp() }); return r.id; },
        async loadAudit() { const s = await getDocs(collection(db, 'fin_audit')); return s.docs.map((d) => ({ id: d.id, ...d.data(), atMs: ms(d.data().at) })); },
        async addAudit(a) { await addDoc(collection(db, 'fin_audit'), { ...a, ...who(), at: serverTimestamp() }); },
        async loadFlags() { const s = await getDocs(collection(db, 'fin_flags')); return s.docs.map((d) => ({ id: d.id, ...d.data(), atMs: ms(d.data().at) })); },
        async addFlag(x) { await addDoc(collection(db, 'fin_flags'), { ...x, ...who(), at: serverTimestamp() }); },
        async loadLegacy() { const s = await getDocs(collection(db, 'finance_transactions')); return s.docs.map((d) => ({ id: d.id, ...d.data() })); },
        async loadProps(list) { const r = await ctx.readProps(list); return r.docs.map((d) => ({ id: d.id, ...d.data() })); },
        async addLegacy(x) { const r = await addDoc(collection(db, 'finance_transactions'), { ...x, time: serverTimestamp(), addedBy: who().byName }); return r.id; },
        async updateLegacy(id, patch) { await updateDoc(fsDoc(db, 'finance_transactions', id), patch); },
        async getPropFresh(id) { const sn = await fs.getDocFromServer(fsDoc(db, 'properties', id)); return sn.exists() ? { id: sn.id, ...sn.data() } : null; },
        async updateProp(id, patch) { await updateDoc(fsDoc(db, 'properties', id), patch); },
        async saveSchedule(propId, uCode, bName, rows, oldCount) {
            await updateDoc(fsDoc(db, 'properties', propId), { installmentsSchedule: rows });
            const batch = fs.writeBatch(db);
            rows.forEach((inst) => { batch.set(fsDoc(db, 'installments', propId + '_inst_' + inst.num), { propId, unitCode: uCode, buyerName: bName, buyerPhone: '', installmentNum: inst.num, date: inst.date, amount: inst.amount, paid: false, paidDate: '' }); });
            for (let n = rows.length + 1; n <= (oldCount || 0); n++) batch.delete(fsDoc(db, 'installments', propId + '_inst_' + n));
            await batch.commit();
        }
    };
}

// ---------------- core ----------------
let ctx = null, store = null, root = null;
let S = null;

function accName(code, dyn) { return FIXED[code] ? FIXED[code][0] : (dyn[code] ? dyn[code].name : String(code)); }
function accType(code, dyn) { return FIXED[code] ? FIXED[code][1] : (dyn[code] ? dyn[code].type : 'أصل'); }

function legacyToEntry(t, dyn) {
    const amt = P(t.amount);
    if (!(amt > 0)) return null;
    const side = (main, sub, isDebit) => {
        const m = String(main || '').trim(), s = String(sub || '').trim();
        if (m === 'الخزينة') return [1010, ''];
        if (m === 'العملاء') return [1100, s];
        if (m === 'العمولات') return [2020, s];
        if (m === 'المرتبات والأجور') return [5020, s];
        const code = 'L:' + (m || 'غير محدد');
        const type = (isDebit && t.type === 'expense') ? 'مصروف' : ((!isDebit && t.type === 'income') ? 'إيراد' : 'أصل');
        if (!dyn[code]) dyn[code] = { name: m || 'غير محدد', type };
        return [code, s];
    };
    const d = side(t.debitMain, t.debitSub, true), c = side(t.creditMain, t.creditSub, false);
    let cf = 'exp';
    if (String(t.creditMain || '').trim() === 'العملاء') cf = 'cust';
    else if (t.type === 'income') cf = 'oth';
    else if (d[0] === 5020) cf = 'sal';
    else if (d[0] === 2020) cf = 'comm';
    const tm = t.time ? (typeof t.time.toMillis === 'function' ? t.time.toMillis() : new Date(t.time).getTime()) : 0;
    return { id: 'lg_' + t.id, legacy: true, legacyId: t.id, rawDesc: String(t.desc || ''), rawNote: String(t.note || ''), method: String(t.paymentMethod || ''), bankName: String(t.bankName || ''), canceled: !!t.isCanceled, editedAt: t.editedAt || '', timeMs: Number.isFinite(tm) ? tm : 0, date: String(t.date || '').slice(0, 10), desc: (t.desc || '') + (t.note ? ' | ' + t.note : ''), ref: 'الخزينة اليومية (قديم)', lines: [[d[0], amt, 0, d[1]], [c[0], 0, amt, c[1]]], cf, atMs: 0 };
}

function buildAll() {
    const dyn = {};
    const ents = [];
    S.journal.forEach((e) => ents.push({ ...e, lines: (e.lines || []).map((l) => [l.a, l.d || 0, l.c || 0, l.n || '']) }));
    S.legacy.forEach((t) => { const e = legacyToEntry(t, dyn); if (e) ents.push(e); });
    ents.sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.atMs - b.atMs) || String(a.id).localeCompare(String(b.id)));
    ents.forEach((e, i) => { e.no = i + 1; });
    const revBy = {}; ents.forEach((e) => { if (e.revOf) revBy[e.revOf] = e; });
    ents.forEach((e) => { e.revEntry = revBy[e.id] || null; });
    S.ents = ents; S.dyn = dyn; S.cashAll = null;
}

function inRange(e, from, to) { return (!from || e.date >= from) && (!to || e.date <= to); }
function balances(from, to, before) {
    const b = {};
    S.ents.forEach((e) => {
        const ok = before ? (from && e.date < from) : inRange(e, from, to);
        if (!ok) return;
        e.lines.forEach((l) => { b[l[0]] = (b[l[0]] || 0) + (l[1] || 0) - (l[2] || 0); });
    });
    return b;
}
const A = (b, c) => b[c] || 0;

function reportNums(from, to) {
    const b = balances(from, to, false);
    const codes = Object.keys(b);
    const typeOf = (c) => accType(isNaN(c) ? c : Number(c), S.dyn);
    const sales = -A(b, 4010), extra = -A(b, 4040) - A(b, 4050), disc = A(b, 4030);
    const cogs = A(b, 5000);
    let other = 0, opx = 0;
    const otherRows = [], opxRows = [];
    codes.forEach((c) => {
        const k = isNaN(c) ? c : Number(c);
        if ([4010, 4040, 4050, 4030, 5000].includes(k)) return;
        const t = typeOf(c);
        if (t === 'إيراد') { other += -b[c]; otherRows.push([accName(k, S.dyn), -b[c]]); }
        if (t === 'مصروف') { opx += b[c]; opxRows.push([accName(k, S.dyn), b[c]]); }
    });
    const net = sales + extra - disc;
    const gp = net - cogs;
    const ni = gp + other - opx;
    return { b, sales, extra, disc, net, cogs, gp, other, opx, ni, otherRows, opxRows };
}

// ---------------- audit / posting ----------------
async function audit(what, from, to) {
    const rec = { what, from: from || '-', to: to || '-' };
    await store.addAudit(rec);
    S.audit = null;
}
async function postEntries(groups, meta) {
    for (const g of groups) {
        const d = g.lines.reduce((a, l) => a + (l[1] || 0), 0), c = g.lines.reduce((a, l) => a + (l[2] || 0), 0);
        if (d !== c || d <= 0) throw new Error('القيد غير متزن، مش هيتحفظ');
    }
    for (const g of groups) {
        const doc = { date: g.date, desc: g.desc, ref: g.ref || '', cf: g.cf || 'exp', kind: g.kind || meta.kind || 'manual', lines: g.lines.map((l) => ({ a: l[0], d: l[1] || 0, c: l[2] || 0, n: l[3] || '' })) };
        if (meta.propId) doc.propId = meta.propId;
        if (g.revOf) doc.revOf = g.revOf;
        const id = await store.addJournal(doc);
        const d = g.lines.reduce((a, l) => a + (l[1] || 0), 0);
        await audit('إنشاء قيد: ' + g.desc, '-', 'مدين = دائن = ' + f(d) + ' | ' + g.date + (g.revOf ? ' | عكس قيد' : '') + ' | معرف ' + id);
    }
    await reloadJournal();
}
async function reloadJournal() {
    S.journal = await store.loadJournal();
    buildAll();
}

// ---------------- UI helpers ----------------
const CSS = `
.bk{--cr:#e8e5df;--cr2:#f1efe9;--ac:#4f6f8f;--ink:#25303b;--ok:#2f6f4f;--bad:#a33b3b;font-family:'Cairo','Segoe UI',Tahoma,sans-serif;color:var(--ink);background:var(--cr);display:flex;flex:1;min-height:0;overflow:hidden}
.bk *{box-sizing:border-box}
.bk .bk-side{width:250px;background:var(--cr2);border-left:1px solid #d3cfc6;padding:10px;overflow:auto;flex:none}
.bk .bk-main{flex:1;overflow:auto;padding:12px;min-width:0}
.bk .bk-row{padding:10px 12px;border-radius:10px;cursor:pointer;margin-bottom:4px;border:1px solid transparent}
.bk .bk-row b{display:block;font-size:14px}.bk .bk-row small{color:#5b6670;font-size:11px}
.bk .bk-row.on{background:#fff;border-color:var(--ac)}
.bk .excel-table{width:100%;border-collapse:separate;border-spacing:0;white-space:nowrap;text-align:center;background:#fff;font-size:12px}
.bk .excel-table thead{position:sticky;top:0;z-index:20}
.bk .excel-main-title{background-color:#ffff00;color:#000;font-size:24px;font-weight:900;padding:12px;border:1px solid #cbd5e1}
.bk .excel-table th{border:0;border-bottom:1px solid #cbd5e1;border-left:1px solid #cbd5e1;padding:8px;font-size:12px;font-weight:900;background-color:#ffff00;color:#000;position:static}
.bk .excel-table th.header-group{background-color:#fde047}
.bk .excel-table td{border:0;border-bottom:1px solid #e2e8f0;border-left:1px solid #e2e8f0;padding:8px 10px;font-size:12px;font-weight:bold;color:#334155;text-align:center}
.bk .excel-table tfoot td{background-color:#fef08a;font-weight:900;color:#0f172a;border-top:2px solid #ca8a04}
.bk .excel-table .eng-num{direction:ltr!important;unicode-bidi:isolate}
.bk .bkx-bar{background:#fff;padding:12px 20px;display:flex;justify-content:space-between;align-items:center;border:1px solid #e2e8f0;gap:10px;flex-wrap:wrap}
.bk .bkx-bar .filter-group{display:flex;align-items:center;gap:10px;background:#f8fafc;padding:6px 12px;border-radius:8px;border:1px solid #e2e8f0}
.bk .bkx-bar input{border:1px solid #cbd5e1;border-radius:6px;padding:4px 8px;font-size:12px;background:#fff;font-weight:bold}
.bk .bkx-wrap{overflow:auto;background:#fff;max-height:calc(100vh - 220px)}
.bk table{width:100%;border-collapse:collapse;background:#faf9f6;font-size:12.5px}
.bk th{background:#dedbd3;padding:7px;border:1px solid #cfcbc2;position:sticky;top:0}
.bk td{padding:6px 8px;border:1px solid #d9d6ce;text-align:center}
.bk td.n,.bk th.n{direction:ltr;font-variant-numeric:tabular-nums}
.bk tfoot td{font-weight:900;background:#ece9e1}
.bk .card{background:#faf9f6;border:1px solid #d3cfc6;border-radius:12px;padding:10px;margin-bottom:10px}
.bk .hint{background:#f3ecd2;border:1px solid #e0d39a;border-radius:10px;padding:8px;font-size:12px;margin:8px 0}
.bk .btn{background:var(--ac);color:#fff;border:0;border-radius:9px;padding:7px 13px;font-weight:800;cursor:pointer;font-family:inherit}
.bk .btn.g{background:var(--ok)}.bk .btn.r{background:var(--bad)}.bk .btn.l{background:#d6d2c8;color:var(--ink)}.bk .btn.s{padding:4px 9px;font-size:12px}
.bk .btn[disabled]{opacity:.5;cursor:not-allowed}
.bk input,.bk select{font-family:inherit;border:1px solid #a9a79f;border-radius:8px;padding:5px 8px;background:#fff;font-size:13px}
.bk .tabs{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px}.bk .tab{padding:6px 12px;border-radius:9px;background:#dedbd3;cursor:pointer;font-weight:800;font-size:13px}.bk .tab.on{background:var(--ac);color:#fff}
.bk .pill{display:inline-block;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:800;background:#e6e0c8}
.bk .p-ok{background:#cfe5d6}.bk .p-wait{background:#f1d9a8}.bk .p-left{background:#d9d6ce}
.bk .fr{display:flex;gap:8px;align-items:center;margin:6px 0}.bk .fr>span{min-width:170px;font-weight:700;font-size:13px}
.bk-modal{position:fixed;inset:0;background:#0006;z-index:9000;display:flex;align-items:center;justify-content:center;padding:10px}
.bk-modal .box{background:#f7f5f0;border-radius:14px;padding:16px;max-width:760px;width:100%;max-height:90vh;overflow:auto;font-family:'Cairo','Segoe UI',Tahoma,sans-serif;direction:rtl}
.bk-modal table{width:100%;border-collapse:collapse;font-size:13px}.bk-modal td,.bk-modal th{border:1px solid #d9d6ce;padding:6px;text-align:center}.bk-modal td.n{direction:ltr}
.bk-toast{position:fixed;top:70px;left:50%;transform:translateX(-50%);background:#25303b;color:#fff;padding:9px 16px;border-radius:10px;z-index:9500;font-size:13px;font-family:inherit}
@media(min-width:801px){.bk{flex-direction:row!important}}
@media(max-width:800px){.bk{flex-direction:column}.bk .bk-side{width:100%;display:flex;overflow-x:auto;border-left:0;border-bottom:1px solid #d3cfc6;gap:4px}.bk .bk-row{flex:none;margin:0}.bk .bk-row small{display:none}.bk .fr{flex-wrap:wrap}.bk .fr>span{min-width:100%}}
`;

function toast(t) { const d = document.createElement('div'); d.className = 'bk-toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4000); }
function modal(html) {
    document.querySelectorAll('.bk-modal').forEach((m) => m.remove());
    if (!html) return;
    const m = document.createElement('div'); m.className = 'bk-modal bk';
    m.innerHTML = '<div class="box">' + html + '</div>';
    m.addEventListener('click', (e) => { if (e.target === m) m.remove(); });
    document.body.appendChild(m);
    return m;
}
const $ = (id) => document.getElementById(id);
const val = (id) => { const e = $(id); return e ? e.value : ''; };
const has = (k) => ctx.has(k) || (k === 'canAccJournal' && (ctx.has('canManageExpenses') || ctx.has('canManageFinanceSettings')));
const allowedScreens = () => SCREENS.filter((s) => has(s[3]));

function lineRows(ls) { return ls.map((l) => '<tr><td style="text-align:right">' + esc(accName(l[0], S.dyn)) + (l[3] ? ' - ' + esc(l[3]) : '') + '</td><td class="n">' + (l[1] ? f(l[1]) : '') + '</td><td class="n">' + (l[2] ? f(l[2]) : '') + '</td></tr>').join(''); }
function sumRow(ls) { const d = ls.reduce((a, l) => a + (l[1] || 0), 0), c = ls.reduce((a, l) => a + (l[2] || 0), 0); return '<tfoot><tr><td>الإجمالي</td><td class="n">' + f(d) + '</td><td class="n">' + f(c) + '</td></tr></tfoot>'; }
function rangeBar() {
    return '<div class="card" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><b>الفترة:</b> من <input type="date" id="bk_from" value="' + esc(S.from) + '"> إلى <input type="date" id="bk_to" value="' + esc(S.to) + '"> <button class="btn s" data-act="range">تطبيق</button> <button class="btn l s" data-act="rangeall">كل الفترة</button></div>';
}

// ---------------- screens ----------------
function shell() {
    const screens = allowedScreens();
    if (!screens.length) { root.innerHTML = '<div class="bk-main"><div class="card">مفيش شاشة متاحة لصلاحياتك.</div></div>'; return; }
    if (!screens.some((s) => s[0] === S.screen)) S.screen = screens[0][0];
    const side = screens.map((s) => (s[0] === 'journal' && has('canAccPending') ? '' : '') + '<div class="bk-row ' + (s[0] === S.screen && !(s[0] === 'journal' && S.tab === 'pend') ? 'on' : '') + '" data-act="go" data-v="' + s[0] + '"><b>' + s[1] + '</b><small>' + s[2] + '</small>' + '</div>' + (s[0] === 'journal' && has('canAccPending') ? '<div class="bk-row ' + (S.screen === 'journal' && S.tab === 'pend' ? 'on' : '') + '" data-act="pendgo"><b>المبيعات والحجوزات المعلقة</b><small>ترحيل المقدم وتأكيد الحجوزات</small>' + (S.pendCount ? ' <span class="pill p-wait">' + S.pendCount + '</span>' : '') + '</div>' : '')).join('');
    const nav = document.getElementById('finBooksNav');
    if (nav) { nav.innerHTML = side; root.innerHTML = '<div class="bk-main" id="bk_main"></div>'; }
    else root.innerHTML = '<div class="bk-side">' + side + '</div><div class="bk-main" id="bk_main"></div>';
    renderScreen();
}
function renderScreen() {
    const m = $('bk_main'); if (!m) return;
    const fn = { journal: journalScreen, ledger: ledgerScreen, stmt: stmtScreen, tb: tbScreen, inc: incScreen, bs: bsScreen, cf: cfScreen }[S.screen];
    m.innerHTML = '<div class="hint">اللي ظاهر هنا بيتحسب من القيود. مفيش رقم بيتكتب في أي قائمة بإيد حد. والتصحيح بيتم بقيد عكسي على القيد الأصلي.</div>' + fn();
    if (S.screen === 'journal') afterJournal();
    if (S.screen === 'ledger') afterLedger();
    if (S.screen === 'stmt') afterStmt();
}
async function go(s) { S.screen = s; if (s === 'journal') { S.tab = (!S.tab || S.tab === 'pend') ? 'cash' : S.tab; } shell(); }

function journalTabs() {
    const tabs = [['cash', 'الخزينة والبنوك (تقرير الخزينة اليومي)'], ['all', 'كل القيود (مدين ودائن)']];
    if (has('canAccPending')) tabs.push(['pend', 'قيود معلقة' + (S.pendCount ? ' (' + S.pendCount + ')' : '')]);
    if (has('canAccManual')) tabs.push(['man', 'قيد يدوي']);
    if (has('canAccAudit')) tabs.push(['log', 'سجل التدقيق']);
    if (!tabs.some((t) => t[0] === S.tab)) S.tab = 'cash';
    return '<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div class="tabs">' + tabs.map((t) => '<div class="tab ' + (S.tab === t[0] ? 'on' : '') + '" data-act="tab" data-v="' + t[0] + '">' + t[1] + '</div>').join('') + '</div><div><button class="btn l s" data-act="refresh">تحديث من الداتا</button> ' + (has('canAccSettings') ? '<button class="btn l s" data-act="settings">إعدادات المحاسبة</button>' : '') + '</div></div>';
}
function journalScreen() {
    return '<h2 style="margin:0 0 8px;font-weight:900">اليومية العامة</h2>' + journalTabs() + '<div id="bk_jbody">' + (S.tab === 'all' ? jTable(false) : S.tab === 'cash' ? (S.props ? cashBody() : '<div class="card">جاري تحميل الخزينة...</div>') : '<div class="card">جاري التحميل...</div>') + '</div>';
}
function jTable(cashOnly) {
    const rows = [];
    const list = S.ents.filter((e) => inRange(e, S.from, S.to));
    list.forEach((e) => {
        let ls = e.lines;
        if (cashOnly) ls = ls.filter((l) => l[0] === 1010 || l[0] === 1020);
        if (!ls.length) return;
        const tag = e.revEntry ? ' <span class="pill p-left">اتصحح بقيد ' + e.revEntry.no + '</span>' : (e.revOf ? ' <span class="pill p-left">قيد عكسي</span>' : '');
        ls.forEach((l, i) => rows.push('<tr data-act="entry" data-v="' + esc(e.id) + '" style="cursor:pointer"><td>' + (i === 0 ? e.no : '') + '</td><td>' + (i === 0 ? esc(e.date) : '') + '</td><td style="text-align:right">' + esc(accName(l[0], S.dyn)) + (l[3] ? ' - ' + esc(l[3]) : '') + '</td><td class="n">' + (l[1] ? f(l[1]) : '') + '</td><td class="n">' + (l[2] ? f(l[2]) : '') + '</td><td style="text-align:right;font-size:12px">' + (i === 0 ? esc(e.desc) + tag + '<br><small>' + esc(e.ref) + '</small>' : '') + '</td></tr>'));
    });
    return rangeBar() + '<table><thead><tr><th>رقم</th><th>التاريخ</th><th>الحساب</th><th>مدين</th><th>دائن</th><th>البيان / المرجع</th></tr></thead><tbody>' + (rows.join('') || '<tr><td colspan="6">مفيش قيود في الفترة دي.</td></tr>') + '</tbody></table><div class="hint">اضغط على أي قيد يفتح تفاصيله. ' + (cashOnly ? 'ده عرض الخزينة والبنوك بس (زي الخزينة اليومية القديمة).' : 'القيود مبتتعدلش ولا بتتمسح، التصحيح بقيد عكسي.') + '</div>';
}
async function afterJournal() {
    const body = $('bk_jbody'); if (!body) return;
    if (S.tab === 'cash') {
        if (!S.props) { body.innerHTML = '<div class="card">جاري تحميل الخزينة...</div>'; try { S.props = await store.loadProps(['تم البيع', 'تم الحجز']); } catch (e) { body.innerHTML = '<div class="card">تعذر تحميل الوحدات: ' + esc(e.message) + '</div>'; return; } }
        body.innerHTML = cashBody(); return;
    }
    if (S.tab === 'pend') { body.innerHTML = '<div class="card">جاري تحميل المبيعات...</div>'; try { await loadPend(); body.innerHTML = pendHTML(); } catch (e) { body.innerHTML = '<div class="card">تعذر التحميل: ' + esc(e.message) + '</div>'; } }
    else if (S.tab === 'man') body.innerHTML = manualHTML();
    else if (S.tab === 'log') { body.innerHTML = '<div class="card">جاري تحميل السجل...</div>'; try { if (!S.audit) S.audit = await store.loadAudit(); body.innerHTML = logHTML(); } catch (e) { body.innerHTML = '<div class="card">تعذر تحميل سجل التدقيق: ' + esc(e.message) + '</div>'; } }
    if (S.tab === 'man') manualAccounts();
}

// --- تبويب الخزينة والبنوك (تقرير الخزينة اليومي مدمج هنا) ---
const isCashLine = (l) => l[0] === 1010 || l[0] === 1020;
function methodOf(e) {
    if (e.method) return e.method;
    const r = String(e.ref || '');
    if (r.indexOf('كاش') === 0) return 'كاش';
    if (r.indexOf('تحويل') === 0) return 'تحويل بنكي';
    return '';
}
// السطور اللي جاية من شاشة تانية (عمولة/مرتب/قسط/سلفة): تتصلح بقيد عكسي + قيد جديد، مش بتتعدل من هنا
function derivedFrom(e) {
    const d = String(e.rawDesc !== undefined ? e.rawDesc : (e.desc || ''));
    if (/^(صرف عمولة|سلفة \/ دفعة عمولة|آخر دفعة عمولة)/.test(d)) return 'عمولة';
    if (/^صرف راتب الموظف/.test(d)) return 'مرتب';
    if (/^(سلفة نقدية للموظف|استرداد سلفة من الموظف)/.test(d)) return 'سلف/مرتبات';
    if (/^تحصيل أقساط?/.test(d)) return 'قسط';
    if (/^(إلغاء قيد|قيد عكسي)/.test(d)) return 'تسوية/عكس';
    return '';
}
function cashMovements() {
    const list = [];
    S.ents.forEach((e) => {
        const cash = e.lines.filter(isCashLine);
        let d = cash.reduce((a, l) => a + (l[1] || 0), 0), c = cash.reduce((a, l) => a + (l[2] || 0), 0);
        let noCash = false;
        if (!cash.length) {
            if (!e.legacy) return;                       // قيود اليومية اللي مالهاش طرف خزينة مش بتظهر هنا
            d = e.lines.reduce((a, l) => a + (l[1] || 0), 0); c = e.lines.reduce((a, l) => a + (l[2] || 0), 0);
            noCash = true;
        }
        if (!d && !c) return;
        const other = e.lines.filter((l) => !isCashLine(l)).map((l) => accName(l[0], S.dyn) + (l[3] ? ' - ' + l[3] : ''));
        const ms = e.timeMs || e.atMs || 0;
        list.push({ id: e.id, entry: e, noCash, cm: cash.length ? accName(cash[0][0], S.dyn) : 'الخزينة', date: String(e.date || '').slice(0, 10), debit: d, credit: c,
            other: other.join(' / '), desc: e.desc, ref: e.ref, method: methodOf(e), note: e.note || e.rawNote || '', ms });
    });
    // سطور قديمة مالهاش مبلغ مسجل: بتفضل ظاهرة هنا (بصفر) عشان ماتختفيش من الدفتر
    (S.legacy || []).forEach((t) => {
        if (S.ents.some((e) => e.legacyId === t.id)) return;
        if (P(t.amount) > 0) return;
        list.push({ id: 'lg_' + t.id, noAmt: true, date: String(t.date || '').slice(0, 10), debit: 0, credit: 0,
            other: String(t.type === 'expense' ? (t.debitMain || '') : (t.creditMain || '')), desc: String(t.desc || '') + ' (مفيش مبلغ مسجل)',
            ref: 'الخزينة اليومية (قديم)', method: String(t.paymentMethod || ''), note: String(t.note || ''), ms: 0 });
    });
    const dayMs = (x) => { const v = new Date(x.date || 0).getTime(); return Number.isFinite(v) ? v : 0; };
    list.forEach((m) => { m.d = dayMs(m); m.cls = m.ms > 0 ? 0 : 2; });
    list.sort((a, b) => (a.d - b.d) || (a.cls - b.cls) || (a.ms - b.ms) || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
    let run = 0;
    list.forEach((m) => { run += (m.debit || 0) - (m.credit || 0); m.bal = run; });
    S.cashAll = list;
    return list;
}
function cashPeriodOK(d) {
    d = String(d || '');
    if (S.cmonth) return d.indexOf(S.cmonth) === 0;
    if (S.from || S.to) { if (!d) return false; if (S.from && d < S.from) return false; if (S.to && d > S.to) return false; return true; }
    return true;
}
function cashBody() {
    const canAdd = has('canManageExpenses');
    const canEdit = has('canEditCashRows');
    const all = S.cashAll || cashMovements();
    const list = all.filter((m) => cashPeriodOK(m.date));
    const td = list.reduce((a, m) => a + (m.debit || 0), 0), tc = list.reduce((a, m) => a + (m.credit || 0), 0);
    const th = (label, idx) => '<th rowspan="2"><div class="th-content" onclick="openFilterMenu(event, \'cashTable\', ' + idx + ')">' + label + ' <span class="filter-icon">▼</span></div></th>';
    const th2 = (label, idx) => '<th><div class="th-content" onclick="openFilterMenu(event, \'cashTable\', ' + idx + ')">' + label + ' <span class="filter-icon">▼</span></div></th>';
    const rows = list.map((m) => {
        const e = m.entry || null;
        let acts = '';
        if (m.auto && canEdit) acts = '<button class="btn l s" data-act="cashdp" data-v="' + esc(m.propId) + '">تعديل المقدم</button>';
        else if (e && e.legacy && canEdit && !e.canceled) acts = derivedFrom(e) ? '<button class="btn l s" data-act="cashrev" data-v="' + esc(e.id) + '">تصحيح بقيد</button>' : '<button class="btn l s" data-act="cashedit" data-v="' + esc(e.id) + '">تعديل</button>';
        else if (e && !e.legacy) acts = '<button class="btn l s" data-act="entry" data-v="' + esc(e.id) + '">تفاصيل</button>';
        else if (m.auto) acts = '<span style="color:#64748b">مربوط</span>';
        let tags = '';
        if (m.auto) tags = ' <span class="pill p-wait">مقدم آلي</span>';
        if (e && e.canceled) tags += ' <span class="pill p-left">ملغي</span>';
        if (e && e.editedAt) tags += ' <span class="pill p-wait">معدّل</span>';
        if (m.noCash) tags += ' <span class="pill p-left">بدون خزينة</span>';
        if (m.noAmt) tags += ' <span class="pill p-left">بدون مبلغ</span>';
        const parts = String(m.other || '').split(' - ');
        const oMain = parts[0] || '', oSub = parts.slice(1).join(' - ');
        const cMain = m.cm || 'الخزينة', cSub = cMain === 'الخزينة' ? 'خزينة الرئيسية' : '';
        const isIn = !!m.debit && !m.credit;
        const dM = isIn ? cMain : oMain, dS = isIn ? cSub : oSub, crM = isIn ? oMain : cMain, crS = isIn ? oSub : cSub;
        return '<tr' + (m.auto ? ' class="bg-slate-50/50"' : '') + '><td class="eng-num text-center" style="color:#15803d;font-weight:900">' + (m.debit ? f(m.debit) : '') + '</td><td class="eng-num text-center" style="color:#b91c1c;font-weight:900">' + (m.credit ? f(m.credit) : '') + '</td><td class="eng-num text-center" style="color:#1d4ed8;font-weight:900">' + f(m.bal) + '</td><td>' + esc(dM) + '</td><td>' + esc(dS) + '</td><td>' + esc(crM) + '</td><td>' + esc(crS) + '</td><td style="color:#1e3a5f;font-weight:900">' + esc(m.desc) + tags + '</td><td>' + esc(m.method || '') + (m.bankName ? ' (' + esc(m.bankName) + ')' : '') + '</td><td>' + esc(m.note || '') + '</td><td class="eng-num">' + esc(m.date) + '</td><td class="no-print">' + acts + '</td></tr>';
    }).join('');
    const bar = '<div class="bkx-bar"><button class="btn g s" onclick="window.exportExcel && window.exportExcel(\'cashTable\', \'اليومية_العامة_الخزينة\')">Excel</button>' +
        (canAdd ? '<button class="btn g s" data-act="cashadd">إضافة سطر</button>' : '') +
        '<div class="filter-group"><span style="font-size:11px;font-weight:900">الشهر:</span><input type="month" id="bk_cm" value="' + esc(S.cmonth || '') + '"><span style="color:#cbd5e1">|</span><span style="font-size:11px;font-weight:900">من:</span><input type="date" id="bk_from" value="' + esc(S.from || '') + '"><span style="font-size:11px;font-weight:900">إلى:</span><input type="date" id="bk_to" value="' + esc(S.to || '') + '"><button class="btn s" data-act="crange">تطبيق</button><button class="btn l s" data-act="crangeall">كل الفترة</button></div></div>';
    return bar + '<div class="bkx-wrap"><table id="cashTable" class="excel-table"><thead><tr><th colspan="12" class="excel-main-title">دفتر الخزينة اليومي</th></tr><tr>' +
        th('مدين', 0) + th('دائن', 1) + th('رصيد', 2) + '<th colspan="2" class="header-group">الحساب المدين</th><th colspan="2" class="header-group">الحساب الدائن</th>' + th('البيان', 7) + th('طريقة السداد', 8) + th('ملاحظات', 9) + th('التاريخ', 10) + '<th rowspan="2" class="no-print">إجراء</th></tr><tr>' +
        th2('حساب عام', 3) + th2('حساب فرعى', 4) + th2('حساب عام', 5) + th2('حساب فرعى', 6) + '</tr></thead><tbody>' +
        (rows || ('<tr><td colspan="12" style="padding:30px;color:#64748b">لا توجد حركات مالية مسجلة في هذه الفترة.</td></tr>' +
            ((S.cmonth || S.from || S.to) && all.filter((m) => !cashPeriodOK(m.date)).length
                ? '<tr class="no-print"><td colspan="12" style="padding:0 30px 24px;text-align:center"><div style="font-size:12px;font-weight:900;color:#b7791f;margin-bottom:8px">فيه ' + all.filter((m) => !cashPeriodOK(m.date)).length + ' حركة مالية مسجلة في شهور تانية، مش ظاهرة في الفترة المختارة.</div><button class="btn s" data-act="crangeall" title="يعرض كل حركات الخزينة بدون فلتر الشهر">عرض كل الفترة</button></td></tr>'
                : ''))) +
        '</tbody><tfoot><tr><td class="eng-num" style="color:#166534;font-size:14px">' + f(td) + '</td><td class="eng-num" style="color:#991b1b;font-size:14px">' + f(tc) + '</td><td class="eng-num" style="color:#1e40af;font-size:14px">' + f(td - tc) + '</td><td colspan="9" style="text-align:right;font-size:14px;padding-right:15px">الإجمالي للفترة المحددة</td></tr></tfoot></table></div>' +
        '<div class="hint">الرصيد بيتحسب من أول حركة اتسجلت، مش من أول الفترة. سطور "مقدم آلي" بتتحسب من الوحدة نفسها. التعديل والتصحيح لصاحب صلاحية "تعديل سطور اليومية" بس، وكل تعديل بيتسجل في سجل التدقيق (مين وإمتى وقبل وبعد).</div>';
}

// --- إضافة سطر / تعديل سطر / تصحيح بقيد / تعديل مقدم ---
function cashAddForm() {
    modal('<h2>إضافة سطر في الخزينة</h2>' +
        '<div class="fr"><span>النوع</span><select id="bk_ca_t"><option value="income">داخل للخزينة (مدين)</option><option value="expense">خارج من الخزينة (دائن)</option></select></div>' +
        '<div class="fr"><span>المبلغ</span><input id="bk_ca_v" placeholder="0.00"></div>' +
        '<div class="fr"><span>الحساب المقابل</span><input id="bk_ca_a" list="bk_ca_list" placeholder="العملاء / العمولات / المرتبات والأجور"><datalist id="bk_ca_list"><option value="العملاء"></option><option value="العمولات"></option><option value="المرتبات والأجور"></option><option value="سلف عاملين"></option></datalist></div>' +
        '<div class="fr"><span>الحساب الفرعي (اسم)</span><input id="bk_ca_s"></div>' +
        '<div class="fr"><span>البيان</span><input id="bk_ca_d" style="flex:1"></div>' +
        '<div class="fr"><span>طريقة السداد</span><select id="bk_ca_m"><option value="كاش">كاش</option><option value="شيك مصرفي">شيك مصرفي</option><option value="تحويل بنكي">تحويل بنكي</option></select></div>' +
        '<div class="fr"><span>ملاحظات</span><input id="bk_ca_n" style="flex:1"></div>' +
        '<div class="fr"><span>التاريخ</span><input id="bk_ca_dt" type="date" value="' + todayStr() + '"></div>' +
        '<div class="hint">السطر بيتسجل في حركات الخزينة زي الأول بالظبط، وبيظهر في اليومية وفي التدفقات النقدية.</div>' +
        '<button class="btn g" data-act="cashsave">حفظ السطر</button> <button class="btn l" data-act="close">إلغاء</button>');
}
async function cashAddSave() {
    const t = val('bk_ca_t'), v = parseAmt(val('bk_ca_v')), acc = val('bk_ca_a').trim(), sub = val('bk_ca_s').trim(), desc = val('bk_ca_d').trim(), m = val('bk_ca_m'), mBank = val('bk_ca_m_bank').trim(), note = val('bk_ca_n').trim(), d = val('bk_ca_dt');
    if (!(v > 0)) { toast('اكتب مبلغ صحيح'); return; }
    if (!acc) { toast('اكتب الحساب المقابل'); return; }
    if (!desc) { toast('اكتب البيان'); return; }
    if (!d) { toast('اكتب التاريخ'); return; }
    if (!confirm('تأكيد تسجيل سطر ' + (t === 'income' ? 'داخل' : 'خارج') + ' بمبلغ ' + f(v) + '؟')) return;
    const doc = t === 'income'
        ? { type: 'income', amount: v / 100, debitMain: 'الخزينة', debitSub: 'خزينة الرئيسية', creditMain: acc, creditSub: sub, desc, paymentMethod: m, bankName: mBank, note, date: d }
        : { type: 'expense', amount: v / 100, debitMain: acc, debitSub: sub, creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية', desc, paymentMethod: m, bankName: mBank, note, date: d };
    try {
        await store.addLegacy(doc);
        await audit('إضافة سطر خزينة', '-', (t === 'income' ? 'داخل' : 'خارج') + ' ' + f(v) + ' | ' + desc + ' | ' + d);
        modal(''); await loadAll(); shell(); toast('اتسجل السطر.');
    } catch (e) { toast('تعذر الحفظ: ' + e.message); }
}
function cashEditForm(id) {
    const e = S.ents.find((x) => x.id === id); if (!e || !e.legacy) return;
    const t = S.legacy.find((x) => x.id === e.legacyId) || {};
    const inc = t.type !== 'expense';
    modal('<h2>تعديل سطر خزينة (رقم ' + e.no + ')</h2><div class="hint">التعديل بيتكتب على السطر نفسه، والقيم القديمة بتتحفظ في سجل التدقيق (مين، إمتى، قبل وبعد).</div>' +
        '<div class="fr"><span>النوع</span><select id="bk_ce_t"><option value="income"' + (inc ? ' selected' : '') + '>داخل للخزينة (مدين)</option><option value="expense"' + (inc ? '' : ' selected') + '>خارج من الخزينة (دائن)</option></select></div>' +
        '<div class="fr"><span>المبلغ</span><input id="bk_ce_v" value="' + esc((P(t.amount) / 100).toFixed(2)) + '"></div>' +
        '<div class="fr"><span>الحساب المقابل</span><input id="bk_ce_a" value="' + esc(inc ? (t.creditMain || '') : (t.debitMain || '')) + '"></div>' +
        '<div class="fr"><span>الحساب الفرعي (اسم)</span><input id="bk_ce_s" value="' + esc(inc ? (t.creditSub || '') : (t.debitSub || '')) + '"></div>' +
        '<div class="fr"><span>البيان</span><input id="bk_ce_d" style="flex:1" value="' + esc(t.desc || '') + '"></div>' +
        '<div class="fr"><span>طريقة السداد</span><input id="bk_ce_m" value="' + esc(t.paymentMethod || '') + '" data-bank="' + esc(t.bankName || '') + '"></div>' +
        '<div class="fr"><span>ملاحظات</span><input id="bk_ce_n" style="flex:1" value="' + esc(t.note || '') + '"></div>' +
        '<div class="fr"><span>التاريخ</span><input id="bk_ce_dt" type="date" value="' + esc(String(t.date || '').slice(0, 10)) + '"></div>' +
        '<div class="fr"><span>سبب التعديل</span><input id="bk_ce_why" style="flex:1" placeholder="مطلوب للسجل"></div>' +
        '<button class="btn g" data-act="cashsaveedit" data-v="' + esc(e.id) + '">حفظ التعديل</button> <button class="btn l" data-act="close">إلغاء</button>');
}
async function cashEditSave(id) {
    const e = S.ents.find((x) => x.id === id); if (!e || !e.legacy) return;
    const t = S.legacy.find((x) => x.id === e.legacyId) || {};
    const ty = val('bk_ce_t'), v = parseAmt(val('bk_ce_v')), acc = val('bk_ce_a').trim(), sub = val('bk_ce_s').trim(), desc = val('bk_ce_d').trim(), m = val('bk_ce_m').trim(), mBank = (val('bk_ce_m_bank').trim() || String(t.bankName || '').trim()), note = val('bk_ce_n').trim(), d = val('bk_ce_dt'), why = val('bk_ce_why').trim();
    if (!(v > 0) || !acc || !desc || !d) { toast('راجع المبلغ والحساب والبيان والتاريخ'); return; }
    if (!why) { toast('اكتب سبب التعديل (بيتحفظ في السجل)'); return; }
    const before = 'نوع: ' + (t.type || '') + ' | مبلغ: ' + (t.amount || 0) + ' | مدين: ' + (t.debitMain || '') + '/' + (t.debitSub || '') + ' | دائن: ' + (t.creditMain || '') + '/' + (t.creditSub || '') + ' | بيان: ' + (t.desc || '') + ' | تاريخ: ' + (t.date || '');
    const patch = ty === 'income'
        ? { type: 'income', amount: v / 100, debitMain: 'الخزينة', debitSub: 'خزينة الرئيسية', creditMain: acc, creditSub: sub, desc, paymentMethod: m, bankName: mBank, note, date: d }
        : { type: 'expense', amount: v / 100, debitMain: acc, debitSub: sub, creditMain: 'الخزينة', creditSub: 'خزينة الرئيسية', desc, paymentMethod: m, bankName: mBank, note, date: d };
    patch.editedAt = new Date().toISOString();
    patch.editedBy = (ctx.userName && ctx.userName()) || '';
    patch.editedFrom = before;
    patch.editReason = why;
    if (!confirm('تأكيد تعديل السطر؟\nقبل: ' + before + '\nبعد: ' + desc + ' | ' + f(v) + ' | ' + d)) return;
    try {
        await store.updateLegacy(e.legacyId, patch);
        await audit('تعديل سطر خزينة رقم ' + e.no, before, 'بيان: ' + desc + ' | مبلغ: ' + f(v) + ' | تاريخ: ' + d + ' | السبب: ' + why);
        modal(''); await loadAll(); shell(); toast('اتعدل السطر.');
    } catch (err) { toast('تعذر الحفظ: ' + err.message); }
}
function cashRevForm(id) {
    const e = S.ents.find((x) => x.id === id); if (!e || !e.legacy) return;
    const t = S.legacy.find((x) => x.id === e.legacyId) || {};
    const amt = P(t.amount);
    modal('<h2>تصحيح سطر جاي من شاشة تانية</h2><div class="hint">السطر ده اتسجل من ' + esc(derivedFrom(e)) + '، فمينفعش يتعدل من هنا عشان الشاشة الأصلية تفضل مظبوطة. التصحيح بيتعمل بقيدين في اليومية: قيد عكسي للسطر القديم + قيد جديد بالمبلغ الصح. الأصل بيفضل ظاهر زي ما هو.</div>' +
        '<div class="fr"><span>المبلغ المسجل</span><b class="n">' + f(amt) + '</b></div>' +
        '<div class="fr"><span>المبلغ الصح</span><input id="bk_cr_v" value="' + esc((amt / 100).toFixed(2)) + '"></div>' +
        '<div class="fr"><span>سبب التصحيح</span><input id="bk_cr_w" style="flex:1"></div>' +
        '<div class="fr"><span>التاريخ</span><input id="bk_cr_d" type="date" value="' + todayStr() + '"></div>' +
        '<button class="btn r" data-act="cashrevgo" data-v="' + esc(e.id) + '">سجل التصحيح</button> <button class="btn l" data-act="close">إلغاء</button>');
}
async function cashRevGo(id) {
    const e = S.ents.find((x) => x.id === id); if (!e || !e.legacy) return;
    const t = S.legacy.find((x) => x.id === e.legacyId) || {};
    const v = parseAmt(val('bk_cr_v')), why = val('bk_cr_w').trim(), d = val('bk_cr_d');
    if (!(v > 0)) { toast('اكتب المبلغ الصح'); return; }
    if (!why) { toast('اكتب سبب التصحيح'); return; }
    if (!d) { toast('اكتب التاريخ'); return; }
    const cashLine = e.lines.find(isCashLine), other = e.lines.find((l) => !isCashLine(l));
    if (!cashLine || !other) { toast('السطر ده مالهاش طرف خزينة واضح، بيتصلح من مكانه الأصلي'); return; }
    const isIn = (cashLine[1] || 0) > 0;
    const rev = { date: d, desc: 'عكس سطر خزينة رقم ' + e.no + ' (تصحيح): ' + why, ref: 'قيد عكسي', cf: e.cf, kind: 'reversal', lines: e.lines.map((l) => [l[0], l[2] || 0, l[1] || 0, l[3]]) };
    const neu = { date: d, desc: 'التصحيح الصحيح لسطر رقم ' + e.no + ': ' + why, ref: 'تصحيح', cf: e.cf, kind: 'manual',
        lines: isIn ? [[cashLine[0], v, 0, ''], [other[0], 0, v, other[3] || '']] : [[other[0], v, 0, other[3] || ''], [cashLine[0], 0, v, '']] };
    if (!confirm('تأكيد تسجيل قيد عكسي + قيد جديد بمبلغ ' + f(v) + '؟')) return;
    try {
        await postEntries([rev, neu], {});
        await audit('تصحيح سطر خزينة رقم ' + e.no + ' (' + derivedFrom(e) + ')', 'المبلغ ' + f(P(t.amount)) + ' | ' + (t.desc || ''), 'اتعمل قيد عكسي + قيد جديد بمبلغ ' + f(v) + ' | السبب: ' + why);
        modal(''); shell(); toast('اتسجل التصحيح بقيدين في اليومية.');
    } catch (err) { toast('تعذر الحفظ: ' + err.message); }
}
function cashDpForm(propId) {
    const p = (S.props || []).find((x) => x.id === propId); if (!p) return;
    const dm = String(p.downPaymentMethod || '');
    modal('<h2>تعديل المقدم: وحدة ' + esc(p.code || '') + '</h2><div class="hint">السطر ده بيتحسب من الوحدة نفسها، مش سطر مكتوب في الخزينة. تعديل المبلغ هنا بيعدل المقدم المسجل على الوحدة، والقيمة القديمة والجديدة بتتحفظ في سجل التدقيق.</div>' +
        '<div class="fr"><span>العميل</span><b>' + esc(p.buyerName || '') + '</b></div>' +
        '<div class="fr"><span>المقدم المسجل</span><b class="n">' + f(P(p.downPaymentReceived)) + '</b></div>' +
        '<div class="fr"><span>المقدم الصح</span><input id="bk_dp_v" value="' + esc((P(p.downPaymentReceived) / 100).toFixed(2)) + '"></div>' +
        '<div class="fr"><span>طريقة السداد</span><select id="bk_dp_m"><option value="كاش"' + (dm.indexOf('تحويل') >= 0 ? '' : ' selected') + '>كاش</option><option value="تحويل بنكي"' + (dm.indexOf('تحويل') >= 0 ? ' selected' : '') + '>تحويل بنكي</option></select></div>' +
        '<div class="fr"><span>اسم البنك (لو تحويل)</span><input id="bk_dp_b" value="' + esc(p.bankName || '') + '"></div>' +
        '<div class="fr"><span>سبب التعديل</span><input id="bk_dp_w" style="flex:1"></div>' +
        '<button class="btn g" data-act="cashdpgo" data-v="' + esc(propId) + '">حفظ التعديل</button> <button class="btn l" data-act="close">إلغاء</button>');
}
async function cashDpGo(propId) {
    const p = (S.props || []).find((x) => x.id === propId); if (!p) return;
    const v = parseAmt(val('bk_dp_v')), m = val('bk_dp_m'), b = val('bk_dp_b').trim(), why = val('bk_dp_w').trim();
    if (!(v >= 0)) { toast('اكتب مبلغ صحيح'); return; }
    if (!why) { toast('اكتب سبب التعديل'); return; }
    const before = 'المقدم: ' + f(P(p.downPaymentReceived)) + ' | ' + (p.downPaymentMethod || '') + (p.bankName ? ' (' + p.bankName + ')' : '');
    if (!confirm('تأكيد تعديل مقدم الوحدة ' + (p.code || '') + '؟\nقبل: ' + before + '\nبعد: ' + f(v) + ' | ' + m + (b ? ' (' + b + ')' : '') + '\nالتعديل بيتكتب على بيانات الوحدة نفسها.')) return;
    try {
        await store.updateProp(propId, { downPaymentReceived: v / 100, downPaymentMethod: m, bankName: m === 'تحويل بنكي' ? b : (p.bankName || '') });
        await audit('تعديل مقدم وحدة ' + (p.code || ''), before, 'المقدم: ' + f(v) + ' | ' + m + (b ? ' (' + b + ')' : '') + ' | السبب: ' + why);
        if (window.__invalidatePropsMemo) window.__invalidatePropsMemo();
        modal(''); S.props = null; S.cashAll = null; shell(); toast('اتعدل المقدم.');
    } catch (e) { toast('تعذر الحفظ: ' + e.message); }
}

// --- audit log
function logHTML() {
    const rows = (S.audit || []).slice().sort((a, b) => b.atMs - a.atMs);
    return '<div class="hint">سجل التدقيق المالي: كل حركة بتتسجل هنا تلقائي (مين، إمتى، إيه اللي اتغير من وإلى). مفيش زر مسح ولا تعديل لأي حد. بيشوفه صاحب صلاحية سجل التدقيق بس.</div><table><thead><tr><th>#</th><th>الوقت</th><th>مين</th><th>إيه اللي حصل</th><th>من</th><th>إلى</th></tr></thead><tbody>' + (rows.map((l, i) => '<tr><td>' + (rows.length - i) + '</td><td class="n">' + esc(l.atMs ? new Date(l.atMs).toLocaleString('en-GB') : '') + '</td><td>' + esc(l.byName || l.by) + '</td><td style="text-align:right">' + esc(l.what) + '</td><td style="text-align:right">' + esc(l.from) + '</td><td style="text-align:right;font-size:12px">' + esc(l.to) + '</td></tr>').join('') || '<tr><td colspan="6">لسه مفيش حركات.</td></tr>') + '</tbody></table>';
}

// --- entry detail + correction
function showEntry(id) {
    const e = S.ents.find((x) => x.id === id); if (!e) return;
    const canFix = has('canAccCorrect') && !e.legacy && !e.revEntry && !e.revOf;
    modal('<h2>قيد رقم ' + e.no + ': ' + esc(e.desc) + '</h2><div class="hint">' + esc(e.date) + ' | ' + esc(e.ref) + '</div><table><thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead><tbody>' + lineRows(e.lines) + '</tbody>' + sumRow(e.lines) + '</table>' +
        (e.revEntry ? '<div class="hint">اتصحح: اتعكس بقيد رقم ' + e.revEntry.no + '. الأصل فاضل ظاهر.</div>' : '') +
        (e.legacy ? '<div class="hint">ده قيد من الخزينة اليومية القديمة. تعديله بيتم من تبويب الخزينة والبنوك في نفس اليومية العامة.</div>' : '') +
        (canFix ? '<div class="fr"><span>سبب التصحيح</span><input id="bk_rv" placeholder="مثلاً: مبلغ غلط" style="flex:1"></div><button class="btn r s" data-act="reverse" data-v="' + esc(e.id) + '">تصحيح: اعمل قيد عكسي</button> ' : '') +
        '<br><br><button class="btn l" data-act="close">إغلاق</button>');
}
async function doReverse(id) {
    const e = S.ents.find((x) => x.id === id); const why = val('bk_rv').trim();
    if (!e || e.legacy) return;
    if (!why) { toast('اكتب سبب التصحيح'); return; }
    try {
        await postEntries([{ date: todayStr(), desc: 'عكس قيد رقم ' + e.no + ' (تصحيح): ' + why, ref: 'قيد عكسي', cf: e.cf, kind: 'reversal', revOf: e.id, lines: e.lines.map((l) => [l[0], l[2] || 0, l[1] || 0, l[3]]) }], { propId: e.propId });
        await audit('تصحيح قيد رقم ' + e.no, 'قيد ' + e.no + ' شغال', 'اتعكس (الأصل متمسحش) | السبب: ' + why);
        modal(''); S.audit = null; renderScreen(); toast('اتعمل قيد عكسي جنب الأصل.');
    } catch (err) { toast('تعذر الحفظ: ' + err.message); }
}

// --- settings (opening balances)
function settingsModal() {
    const op = S.journal.find((e) => e.kind === 'opening' && !S.journal.some((r) => r.revOf === e.id));
    modal('<h2>إعدادات المحاسبة (لصاحب الصلاحية بس)</h2><table><tbody><tr><td>نوع الشركة</td><td>مالكة وبائعة للوحدات (ممكن وسيط)</td></tr><tr><td>الاعتراف بالإيراد</td><td>عند التعاقد</td></tr><tr><td>استحقاق العمولة</td><td>وقت البيع (التزام لحد الصرف)</td></tr><tr><td>تاريخ بداية القيود المعلقة</td><td>مفيش: كل المبيعات ظاهرة</td></tr></tbody></table>' +
        (op ? '<div class="hint">الأرصدة الافتتاحية اتسجلت في قيد رقم ' + (S.ents.find((x) => x.id === op.id) || {}).no + ' بتاريخ ' + esc(op.date) + '. لتصحيحها اعمل قيد عكسي من تفاصيل القيد.</div>' :
            '<h3>الأرصدة الافتتاحية (بتتسجل مرة واحدة)</h3><div class="fr"><span>التاريخ</span><input id="bk_od" type="date" value="' + todayStr() + '"></div><div class="fr"><span>خزينة</span><input id="bk_o1" placeholder="0.00"></div><div class="fr"><span>بنوك</span><input id="bk_o2" placeholder="0.00"></div><div class="fr"><span>مخزون وحدات</span><input id="bk_o3" placeholder="0.00"></div><div class="hint">رأس المال بيتحسب تلقائي = مجموع الأصول، فالقيد متزن دايماً. خد بالك: لو الخزينة القديمة فيها حركات قبل تاريخ الأرصدة، هتتحسب هي كمان.</div><button class="btn g" data-act="saveopen">سجل الأرصدة</button> ') +
        '<div id="payMethodsBox"></div><br><br><button class="btn l" data-act="close">إغلاق</button>');
}
async function saveOpening() {
    const d = val('bk_od'); const a = [parseAmt(val('bk_o1') || '0'), parseAmt(val('bk_o2') || '0'), parseAmt(val('bk_o3') || '0')];
    if (!d || a.some((x) => isNaN(x) || x < 0) || !a.some((x) => x > 0)) { toast('اكتب أرصدة صحيحة (رقم بحد أقصى خانتين عشريتين)'); return; }
    const tot = a[0] + a[1] + a[2];
    const lines = [];
    if (a[0]) lines.push([1010, a[0], 0, '']); if (a[1]) lines.push([1020, a[1], 0, '']); if (a[2]) lines.push([1300, a[2], 0, '']);
    lines.push([3010, 0, tot, '']);
    try { await postEntries([{ date: d, desc: 'الأرصدة الافتتاحية', ref: 'إعدادات', cf: 'open', kind: 'opening', lines }], {}); modal(''); S.tab = 'all'; shell(); toast('اتسجلت الأرصدة الافتتاحية.'); } catch (e) { toast('تعذر الحفظ: ' + e.message); }
}

// --- manual entry
function manualHTML() {
    return '<div class="card"><h3 style="margin:0 0 8px">قيد يدوي: مصروف / إيراد / سداد التزام</h3><div class="fr"><span>النوع</span><select id="bk_mt" data-act="mtype"><option value="exp">مصروف</option><option value="inc">إيراد</option><option value="pay">سداد عمولة السيلز (التزام)</option></select></div><div class="fr"><span>الحساب</span><select id="bk_ma"></select></div><div class="fr"><span>المبلغ</span><input id="bk_mv" placeholder="0.00"></div><div class="fr"><span>الدفع</span><select id="bk_mm"><option value="cash">كاش</option><option value="bank">تحويل بنكي</option></select></div><div class="fr"><span>التاريخ</span><input id="bk_md" type="date" value="' + todayStr() + '"></div><div class="fr"><span>البيان</span><input id="bk_mn" style="flex:1" placeholder="مثلاً مرتب نوفمبر"></div><button class="btn g" data-act="mreview">راجع القيد</button></div>';
}
function manualAccounts() {
    const t = val('bk_mt') || 'exp'; const sel = $('bk_ma'); if (!sel) return;
    const opts = t === 'inc' ? [[4020, FIXED[4020][0]]] : t === 'pay' ? [[2020, FIXED[2020][0]]] : [[5020, FIXED[5020][0]], [5030, FIXED[5030][0]], [5010, FIXED[5010][0]]];
    if (t !== 'pay') Object.keys(S.dyn).forEach((c) => { if (S.dyn[c].type === (t === 'inc' ? 'إيراد' : 'مصروف')) opts.push([c, S.dyn[c].name]); });
    sel.innerHTML = opts.map((o) => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join('');
}
function manualReview() {
    const t = val('bk_mt'), a = val('bk_ma'), acc = isNaN(a) ? a : Number(a), v = parseAmt(val('bk_mv')), m = METH[val('bk_mm')], d = val('bk_md');
    if (!(v > 0)) { toast('اكتب مبلغ صحيح (رقم بحد أقصى خانتين عشريتين)'); return; }
    if (!d) { toast('اكتب التاريخ'); return; }
    const lines = t === 'inc' ? [[m[1], v, 0, ''], [acc, 0, v, '']] : [[acc, v, 0, ''], [m[1], 0, v, '']];
    const desc = val('bk_mn').trim() || accName(acc, S.dyn);
    S.pendingManual = { date: d, desc, ref: m[0] + ' | يدوي', cf: t === 'inc' ? 'oth' : t === 'pay' ? 'comm' : (acc === 5020 ? 'sal' : 'exp'), kind: 'manual', lines };
    modal('<h2>تأكيد ترحيل قيد يدوي بتاريخ ' + esc(d) + '</h2><table><thead><tr><th>الحساب</th><th>مدين</th><th>دائن</th></tr></thead><tbody>' + lineRows(lines) + '</tbody>' + sumRow(lines) + '</table><br><button class="btn g" data-act="mpost">تأكيد الترحيل</button> <button class="btn l" data-act="close">إلغاء</button>');
}
async function manualPost() {
    try { await postEntries([S.pendingManual], {}); modal(''); S.tab = 'all'; shell(); toast('اترحل في اليومية.'); } catch (e) { toast('تعذر الحفظ: ' + e.message); }
}

// --- pending (sales + reservations from properties)
async function loadPend() {
    if (!S.flags) S.flags = await store.loadFlags();
    S.props = await store.loadProps(['تم البيع', 'تم الحجز']);
    computePend();
}
function latestFlag(propId, kind) {
    let best = null;
    S.flags.forEach((x) => { if (x.propId === propId && x.kind === kind && (!best || x.atMs >= best.atMs)) best = x; });
    return best;
}
// وحدة "لها بيانات بيع/حجز" لو عندها أي أثر للتعاقد (عميل/سيلز/تاريخ/سعر بيع/مقدم/جدول). الوحدات القديمة بدون بيانات بتتخفى من القيود المعلقة وكشف العميل.
const hasDealData = (p) => !!(p && (String(p.buyerName || '').trim() || String(p.salesName || '').trim() || p.priceAtSale || p.statusDate || p.saleDate || p.contractDate || (Number(p.downPaymentReceived) > 0) || (Array.isArray(p.installmentsSchedule) && p.installmentsSchedule.length > 0)));
function propDeposit(propId) {
    let d = 0;
    S.journal.forEach((e) => { if (e.propId === propId && e.kind === 'res' && !S.journal.some((r) => r.revOf === e.id)) (e.lines || []).forEach((l) => { if (l.a === 2010) d += (l.c || 0) - (l.d || 0); }); });
    return d;
}
function propHasKind(propId, kind) { return S.journal.some((e) => e.propId === propId && e.kind === kind && !S.journal.some((r) => r.revOf === e.id)); }
function computePend() {
    const rows = (S.props || []).filter(hasDealData).map((p) => {
        const sold = p.status === 'تم البيع';
        const kind = sold ? 'sale' : 'res';
        const posted = propHasKind(p.id, kind) || (sold && propHasKind(p.id, 'sale'));
        const left = (() => { const l = latestFlag(p.id, 'left'); return !!(l && l.on); })();
        const sok = (() => { const l = latestFlag(p.id, 'sales_ok'); return !!(l && l.on); })();
        let st = posted ? 'مُرحّلة' : left ? 'متروكة' : (!sold && !sok) ? 'مستني تأكيد السيلز' : 'جاهزة للترحيل';
        return { p, sold, kind, posted, left, sok, st };
    });
    rows.sort((a, b) => String(b.p.statusDate || '').localeCompare(String(a.p.statusDate || '')));
    S.pend = rows; S.pendCount = rows.filter((r) => r.st === 'جاهزة للترحيل' || r.st === 'مستني تأكيد السيلز').length;
}
const pNum = (p) => { let x = Number(p.priceAtSale) || Number(p.price) || 0; if (!x && typeof p.price === 'string') x = Number(p.price.replace(/[^0-9.]+/g, '')) || 0; return x; };
function pendHTML() {
    const rows = S.pend.map((r, i) => {
        const p = r.p; const pill = r.st === 'مُرحّلة' ? 'p-ok' : r.st === 'متروكة' ? 'p-left' : 'p-wait';
        let act = '';
        if (r.st === 'مستني تأكيد السيلز') act = has('canAccSalesConfirm') ? '<button class="btn g s" data-act="salesok" data-v="' + i + '">السيلز: أكد إنه حجز جدي</button> ' : '';
        if (r.st === 'جاهزة للترحيل' || r.st === 'متروكة') act += '<button class="btn g s" data-act="postform" data-v="' + i + '">ترحيل</button> ';
        if (r.st === 'جاهزة للترحيل' || r.st === 'مستني تأكيد السيلز') act += '<button class="btn l s" data-act="leave" data-v="' + i + '">سيبها</button>';
        if (r.st === 'مُرحّلة' && !r.sold && propDeposit(p.id) > 0 && !propHasKind(p.id, 'cancel')) act += '<button class="btn r s" data-act="cancelform" data-v="' + i + '">قيد إلغاء حجز</button>';
        return '<tr><td>' + esc(p.code || '-') + '</td><td>' + esc(p.buyerName || '-') + '</td><td>' + (r.sold ? 'تعاقد' : 'جدية حجز') + '</td><td>' + esc(p.statusDate || p.date || '-') + '</td><td class="n">' + f(P(pNum(p))) + '</td><td class="n">' + f(P(p.downPaymentReceived)) + '</td><td><span class="pill ' + pill + '">' + r.st + '</span></td><td>' + act + '</td></tr>';
    }).join('');
    return '<div class="hint">كل المبيعات والحجوزات الحالية (بدون تاريخ بداية). القرار لصاحب الصلاحية: يرحل أو يسيب، وأي ترحيل بيتسجل في سجل التدقيق. مفيش قيد بيتعمل قبل تأكيد السيلز (للحجز) وتأكيد استلام الفلوس من المالية.</div><table><thead><tr><th>الكود</th><th>العميل</th><th>النوع</th><th>التاريخ</th><th>السعر</th><th>المقدم/الجدية المسجل</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>' + (rows || '<tr><td colspan="8">مفيش مبيعات أو حجوزات.</td></tr>') + '</tbody></table>';
}
async function setFlag(propId, kind, on, label, code) {
    await store.addFlag({ propId, kind, on });
    S.flags = await store.loadFlags();
    await audit(label + ' ' + code, '-', on ? 'تم' : 'اتلغى');
    computePend(); S.audit = null;
}
// منتقي الحساب (طرفين فقط): مدين/دائن من دليل الحسابات الكامل، والافتراضي حسب طريقة الدفع
function acctOpts(sel) {
    const all = Object.keys(FIXED).map((c) => [String(c), FIXED[c][0]]).concat(Object.keys(S.dyn || {}).map((c) => [String(c), S.dyn[c].name]));
    return all.map((o) => '<option value="' + esc(o[0]) + '"' + (o[0] === String(sel) ? ' selected' : '') + '>' + esc(o[0] + ' - ' + o[1]) + '</option>').join('');
}
function sidesHTML(methKey, creditDef, creditLabel) {
    return '<div class="fr" title="الحساب اللي هيتسجل مدين: الخزينة أو البنك حسب طريقة الدفع، وتقدر تغيره"><span>الطرف المدين (استلام)</span><select id="bk_dr">' + acctOpts(METH[methKey][1]) + '</select></div>'
        + '<div class="fr" title="الحساب اللي هيتسجل دائن: ' + esc(creditLabel) + '، وتقدر تغيره"><span>الطرف الدائن</span><select id="bk_cr2">' + acctOpts(creditDef) + '</select></div>';
}
function methChanged() { const m = METH[val('bk_pm')]; const d = $('bk_dr'); if (m && d) d.value = String(m[1]); }
function pickSides() {
    const dr = val('bk_dr'), cr = val('bk_cr2');
    const n = (c) => (isNaN(c) ? c : Number(c));
    if (!dr || !cr) { toast('اختار الحسابين'); return null; }
    if (dr === cr) { toast('الطرف المدين والدائن لازم يكونوا حسابين مختلفين'); return null; }
    return { dr: n(dr), cr: n(cr) };
}
function postForm(i) {
    const r = S.pend[i], p = r.p, price = P(pNum(p));
    const dp = P(p.downPaymentReceived), comm = (Number(p.commissionAmount) > 0) ? P(p.commissionAmount) : Math.round(price * 0.02);
    if (!r.sold) {
        modal('<h2>ترحيل جدية حجز: ' + esc(p.code) + '، ' + esc(p.buyerName || '') + '</h2><div class="fr"><span>التاريخ</span><input id="bk_pd" type="date" value="' + esc(String(p.statusDate || todayStr()).slice(0, 10)) + '"></div><div class="fr"><span>مبلغ الجدية</span><input id="bk_pa" value="' + (dp ? (dp / 100).toFixed(2) : '') + '" placeholder="0.00"></div><div class="fr"><span>طريقة الدفع</span><select id="bk_pm"><option value="cash">كاش</option><option value="bank">تحويل بنكي</option></select></div>' + sidesHTML('cash', 2010, 'جدية الحجز (التزام)') + '<label style="display:block;margin:8px 0"><input type="checkbox" id="bk_pc"> أنا المسؤول المالي وبأكد إن الجدية اتستلمت، والسيلز أكد إنه حجز جدي</label><button class="btn g" data-act="postres" data-v="' + i + '">ترحيل</button> <button class="btn l" data-act="close">رجوع</button>');
    } else {
        const dep = propDeposit(p.id);
        const _oldSch = (Array.isArray(p.installmentsSchedule) && p.installmentsSchedule.length) ? p.installmentsSchedule : null;
        S.tempSched = [];
        const _mnt0 = Number(p.maintenancePrice) > 0 ? Number(p.maintenancePrice).toFixed(2) : '';
        const _gar0 = Number(p.garagePrice) > 0 ? Number(p.garagePrice).toFixed(2) : '';
        const _schSec = !has('canManageContracts')
            ? '<div class="hint">جدول الأقساط بيتعمل من قسم التعاقدات (محتاج صلاحية إدارة التعاقدات وجدولة الأقساط).</div>'
            : '<div class="hint">' + (_oldSch ? 'الوحدة دي ليها جدول مسجل (' + _oldSch.length + ' قسط). لو اعتمدت جدول جديد من هنا هيحل محله. ' : '') + 'المتبقي للتقسيط = سعر الوحدة + الصيانة + الجراج − المقدم المستلم، وآخر قسط بيمتص فرق التقريب عشان الإجمالي يطلع بالظبط.</div>'
            + '<div class="card"><b style="display:block;margin-bottom:6px">⚙️ بيانات الجدولة الآلية</b>'
            + '<div class="fr"><span>تاريخ استحقاق أول قسط</span><input id="bk_sd" type="date" value="' + esc(String(p.statusDate || todayStr()).slice(0, 10)) + '"></div>'
            + '<div class="fr"><span>عدد الشهور الكلي</span><input id="bk_sm" placeholder="مثال: 36"></div>'
            + '<div class="fr"><span>كرر كل كام شهر (1 = شهري / 3 = ربع سنوي)</span><input id="bk_se" value="1"></div>'
            + '<div class="fr"><span>عدد الأقساط (اختياري: مع مبلغ القسط)</span><input id="bk_sc" placeholder="مثال: 8"></div>'
            + '<div class="fr"><span>مبلغ القسط الواحد (اختياري)</span><input id="bk_sa" placeholder="مثال: 25000"></div>'
            + '<div class="hint" style="margin:6px 0">طرق الجدولة: 1) عدد الشهور الكلي + التكرار (شهري أو كل 3 شهور للربع سنوي) والمبلغ يتقسم بالتساوي. 2) عدد الأقساط + مبلغ القسط الواحد وآخر قسط يكمل المتبقي بالظبط. 3) دفعات استثنائية بتواريخها فقط من الخانة اللي تحت (سيب عدد الشهور فاضي).</div>'
            + '<div style="background:#fdf3dd;border:1px solid #e3c97f;border-radius:10px;padding:8px;margin:6px 0"><b style="display:block;margin-bottom:4px">🚀 دفعات استثنائية بتواريخها (سنوية / كل 3 أو 6 شهور / دفعة استلام)</b><div style="font-size:11px;color:#6b5b1b;margin-bottom:6px">لو العميل عنده دفعات كبيرة في تواريخ معينة، أضفها هنا والسيستم هيخصمها من الحسبة ويجدولها مع الباقي.</div><div id="bk_srows"></div><button class="btn l s" data-act="schadd">+ إضافة دفعة استثنائية بتاريخها</button></div>'
            + '<button class="btn g" data-act="schcalc" data-v="' + i + '">معاينة الجدول ⚙️</button>'
            + '<div id="bk_sprev"></div></div>';
        modal('<h2>ترحيل تعاقد: ' + esc(p.code) + '، ' + esc(p.buyerName || '') + '</h2><div class="hint">تحذير: سعر الوحدة بيتسجل دلوقتي وبعد الترحيل مش هيتعدل تاني (التصحيح بقيد عكسي). راجع الرقم.</div>'
            + '<div class="card"><div class="fr"><span>كود الوحدة</span><b>' + esc(p.code || '-') + '</b></div>'
            + '<div class="fr"><span>العميل</span><b>' + esc(p.buyerName || '-') + '</b></div>'
            + '<div class="fr"><span>تاريخ التعاقد</span><input id="bk_pd" type="date" value="' + esc(String(p.statusDate || todayStr()).slice(0, 10)) + '"></div>'
            + '<div class="fr"><span>سعر الوحدة</span><input id="bk_ppr" value="' + (price / 100).toFixed(2) + '"></div>'
            + '<div class="fr"><span>رسوم صيانة (مستحقة لاحقاً)</span><input id="bk_pmn" value="' + _mnt0 + '" placeholder="0.00"></div>'
            + '<div class="fr"><span>جراج (مستحق لاحقاً)</span><input id="bk_pg" value="' + _gar0 + '" placeholder="0.00"></div>'
            + '<div class="fr"><span>المقدم المستلم' + (dep ? ' (يشمل الجدية ' + f(dep) + ')' : '') + '</span><input id="bk_pa" value="' + (dp ? (dp / 100).toFixed(2) : '') + '" placeholder="0.00"></div>'
            + '<div class="fr"><span>طريقة الدفع</span><select id="bk_pm"><option value="cash"' + (String(p.downPaymentMethod || '').includes('تحويل') ? '' : ' selected') + '>كاش</option><option value="bank"' + (String(p.downPaymentMethod || '').includes('تحويل') ? ' selected' : '') + '>تحويل بنكي</option></select></div>'
            + sidesHTML(String(p.downPaymentMethod || '').includes('تحويل') ? 'bank' : 'cash', 1100, 'العميل (ذمم)')
            + '<div class="fr"><span>المتبقي للتقسيط (السعر + الصيانة + الجراج − المقدم)</span><input id="bk_rem" readonly style="background:#ece9e1;font-weight:900"></div>'
            + '<div class="fr"><span>تكلفة الوحدة (من المخزون)</span><input id="bk_pco" placeholder="0.00"></div>'
            + '<div class="fr"><span>عمولة السيلز (التزام)</span><input id="bk_pcm" value="' + (comm / 100).toFixed(2) + '"></div></div>'
            + '<div class="hint">العمولة بتتحسب على سعر الوحدة بس. الصيانة والجراج خارج العمولة وبيتضافوا للمتبقي للتقسيط. لو ما عملتش جدول هنا، جدول الوحدة الحالي (لو موجود) هو اللي بيظهر في كشف العميل.</div>' + _schSec + '<label style="display:block;margin:8px 0"><input type="checkbox" id="bk_pc"> أنا المسؤول المالي وبأكد إن العقد كامل والفلوس اتستلمت</label><button class="btn g" data-act="postsale" data-v="' + i + '">ترحيل</button> <button class="btn l" data-act="close">رجوع</button>');
        updSchRem();
    }
}

function schAddRow() {
    const c = $('bk_srows'); if (!c) return;
    const d = document.createElement('div');
    d.className = 'fr bks-row';
    d.innerHTML = '<span>دفعة استثنائية</span><input type="date" class="bks-date" style="flex:1"><input class="bks-amt" placeholder="المبلغ"><button class="btn r s" data-act="schdel">×</button>';
    c.appendChild(d);
}
function schRemaining() {
    const parseLb = (v) => { const x = parseAmt(String(v == null ? '' : v)); return isNaN(x) ? 0 : x / 100; };
    return Math.round((parseLb(val('bk_ppr')) + parseLb(val('bk_pg')) + parseLb(val('bk_pmn')) - parseLb(val('bk_pa'))) * 100) / 100;
}
function updSchRem() { const e = $('bk_rem'); if (e) e.value = f(P(schRemaining())) + ' ج'; }
function schCalc(i) {
    const r = S.pend[i]; if (!r) return;
    const parseLb = (v) => { const x = parseAmt(String(v == null ? '' : v)); return isNaN(x) ? 0 : x / 100; };
    const round2 = (x) => Math.round(x * 100) / 100;
    const price = parseLb(val('bk_ppr')), down = parseLb(val('bk_pa')), gar = parseLb(val('bk_pg')), mnt = parseLb(val('bk_pmn'));
    if (!(price > 0)) { toast('راجع سعر الوحدة الأول'); return; }
    const months = parseInt(val('bk_sm')) || 0;
    const everyN = Math.max(1, parseInt(val('bk_se')) || 1);
    const cntF = parseInt(val('bk_sc')) || 0;
    const amtF = parseLb(val('bk_sa'));
    const startDate = val('bk_sd');
    const exceptions = [];
    document.querySelectorAll('#bk_srows .bks-row').forEach((row) => {
        const a = parseLb(row.querySelector('.bks-amt').value), d = row.querySelector('.bks-date').value;
        if (a > 0 && d) exceptions.push({ date: d, amount: a });
    });
    let remaining = round2(price + gar + mnt - down - round2(exceptions.reduce((n, x) => n + x.amount, 0)));
    if (remaining < 0) { toast('المقدم + الدفعات الاستثنائية أكبر من إجمالي التعاقد (السعر + الصيانة + الجراج)'); return; }
    const useFixed = cntF > 0 && amtF > 0, useMonths = !useFixed && months > 0;
    if ((useFixed || useMonths) && !startDate) { toast('اختار "تاريخ استحقاق أول قسط"'); return; }
    if (!useFixed && !useMonths && !exceptions.length) { toast('اكتب عدد الشهور، أو عدد الأقساط مع مبلغ القسط الواحد، أو أضف دفعات مخصصة بتواريخها'); return; }
    if (!useFixed && !useMonths && remaining > 0) {
        if (!confirm('إجمالي الدفعات المخصصة أقل من المتبقي بعد المقدم (' + f(P(remaining)) + ' ج). أضيف الفرق على آخر دفعة؟')) return;
        exceptions[exceptions.length - 1].amount = round2(exceptions[exceptions.length - 1].amount + remaining);
        remaining = 0;
    }
    const rows = exceptions.map((x) => ({ date: x.date, amount: x.amount, ex: true }));
    if (remaining > 0 && (useFixed || useMonths)) {
        const dt = new Date(startDate), sY = dt.getUTCFullYear(), sM = dt.getUTCMonth(), sD = dt.getUTCDate();
        const count = useFixed ? cntF : Math.ceil(months / everyN);
        const base = useFixed ? round2(amtF) : Math.round(remaining / count);
        let acc = 0;
        for (let k = 0; k < count; k++) {
            const lastDay = new Date(Date.UTC(sY, sM + k * everyN + 1, 0)).getUTCDate();
            const dd = new Date(Date.UTC(sY, sM + k * everyN, Math.min(sD, lastDay)));
            const amt = (k === count - 1) ? round2(remaining - acc) : base;
            if (!(amt > 0)) { toast('عدد الأقساط بالمبلغ ده بيغطي المتبقي أو يزيد عنه. قلل العدد أو المبلغ.'); return; }
            acc = round2(acc + amt);
            rows.push({ date: dd.toISOString().split('T')[0], amount: amt, ex: false });
        }
    }
    rows.sort((a, b) => new Date(a.date) - new Date(b.date));
    S.tempSched = rows.map((x, k) => ({ num: k + 1, date: x.date, amount: x.amount, paid: false, paidDate: '' }));
    const sum = round2(rows.reduce((n, x) => n + x.amount, 0));
    const prev = $('bk_sprev'); if (!prev) return;
    prev.innerHTML = '<table><thead><tr><th>#</th><th>التاريخ</th><th>المبلغ</th><th>النوع</th></tr></thead><tbody>'
        + S.tempSched.map((x) => '<tr><td>' + x.num + '</td><td>' + esc(x.date) + '</td><td class="n">' + f(P(x.amount)) + '</td><td>' + (rows[x.num - 1].ex ? 'دفعة مخصصة' : 'قسط دوري') + '</td></tr>').join('')
        + '<tr><td colspan="2"><b>الإجمالي</b></td><td class="n"><b>' + f(P(sum)) + '</b></td><td></td></tr></tbody></table>'
        + '<div class="hint">الجدول هيتسجل مع الترحيل (' + S.tempSched.length + ' قسط). المتبقي للتقسيط بعد المقدم (شامل الصيانة والجراج): ' + f(P(round2(price + gar + mnt - down))) + ' ج. لو غيرت السعر أو الصيانة أو الجراج أو المقدم بعد المعاينة، اضغط معاينة تاني.</div>';
}
async function syncUnitDown(propId, centsAmt, methodLabel) {
    // المالية هي مصدر المقدم: بعد الترحيل نكتب نفس المبلغ والطريقة على الوحدة علشان كشف العميل والشاشات القديمة والإلغاء يقروه.
    // حماية: بنقرأ الوحدة طازة من السيرفر (قراءة واحدة)، وما نكتبش مبلغ أقل من المسجل عليها أو من مجموع المقدمات القديمة (legacyDownPayments).
    if (!(centsAmt > 0)) return;
    const warn = (t) => alert('تنبيه مهم: القيد اترحل، لكن ' + t);
    let p = null;
    try { p = store.getPropFresh ? await store.getPropFresh(propId) : ((S.props || []).find((x) => x.id === propId) || null); }
    catch (e) { warn('قراءة الوحدة فشلت (' + (e && e.message ? e.message : e) + ') فما اتحدثش المقدم على الوحدة. عدّله من شاشة تعديل المقدم، وإلا كشف حساب العميل هيظهر المقدم ناقص.'); return; }
    if (!p) { warn('الوحدة مش موجودة في قاعدة البيانات فما اتحدثش المقدم عليها. راجع الوحدة قبل أي خطوة تانية.'); return; }
    const cur = P(p.downPaymentReceived);
    const leg = (Array.isArray(p.legacyDownPayments) ? p.legacyDownPayments : []).reduce((n, x) => n + P(x && x.amount), 0);
    try {
        if (centsAmt < Math.max(cur, leg)) {
            warn('المقدم المسجل على الوحدة (' + f(Math.max(cur, leg)) + ' ج) أكبر من المبلغ اللي رحّلته (' + f(centsAmt) + ' ج)، فما غيرتش المسجل على الوحدة علشان ما يضيعش مبلغ مسجل قبل كده (مقدم قديم أو تعديل يدوي). راجع الفرق، ولو المسجل غلط صححه من شاشة تعديل المقدم.');
            return;
        }
        const patch = centsAmt === cur ? ((p.downPaymentMethod === methodLabel) ? null : { downPaymentMethod: methodLabel }) : { downPaymentReceived: centsAmt / 100, downPaymentMethod: methodLabel };
        if (!patch) return;
        await store.updateProp(propId, patch);
        const c = (S.props || []).find((x) => x.id === propId); if (c) Object.assign(c, patch);
    } catch (e) {
        warn('تحديث المقدم على الوحدة ما اتحفظش (' + (e && e.message ? e.message : e) + '). لازم تعدله من شاشة تعديل المقدم، وإلا كشف حساب العميل هيظهر المقدم ناقص.');
    }
}
async function doPostRes(i) {
    const r = S.pend[i], p = r.p; if (!$('bk_pc').checked) { toast('لازم تأكد استلام الفلوس الأول. مفيش قيد قبل التأكيد.'); return; }
    const a = parseAmt(val('bk_pa')), m = METH[val('bk_pm')], d = val('bk_pd');
    if (!(a > 0) || !d) { toast('اكتب المبلغ والتاريخ'); return; }
    const sd = pickSides(); if (!sd) return;
    try {
        await postEntries([{ date: d, desc: 'جدية حجز ' + (p.code || '') + ' ' + (p.buyerName || ''), ref: m[0] + ' | حجز', cf: 'cust', kind: 'res', lines: [[sd.dr, a, 0, ''], [sd.cr, 0, a, (p.code || '') + ' ' + (p.buyerName || '')]] }], { propId: p.id });
        await syncUnitDown(p.id, a, m[0]);
        await audit('ترحيل جدية حجز ' + (p.code || ''), r.st, 'مُرحّلة'); modal(''); computePend(); shell(); toast('اترحلت الجدية بتاريخ ' + d + '.');
    } catch (e) { toast('تعذر الحفظ: ' + e.message); }
}
async function doPostSale(i) {
    const r = S.pend[i], p = r.p; if (!$('bk_pc').checked) { toast('لازم تأكد استلام الفلوس واكتمال العقد الأول. مفيش قيد قبل التأكيد.'); return; }
    const price = parseAmt(val('bk_ppr')), gar = parseAmt(val('bk_pg') || '0'), mnt = parseAmt(val('bk_pmn') || '0'), cost = parseAmt(val('bk_pco') || '0'), comm = parseAmt(val('bk_pcm') || '0'), amt = parseAmt(val('bk_pa') || '0'), m = METH[val('bk_pm')], d = val('bk_pd');
    if (![price, gar, mnt, cost, comm, amt].every((x) => !isNaN(x) && x >= 0) || !(price > 0) || !d) { toast('راجع الأرقام (أرقام بحد أقصى خانتين عشريتين والسعر أكبر من صفر)'); return; }
    const dep = propDeposit(p.id); if (amt < dep) { toast('المقدم لازم يغطي الجدية (' + f(dep) + ')'); return; }
    const sd = pickSides(); if (!sd) return;
    if (S.tempSched && S.tempSched.length) {
        const schSum = Math.round(S.tempSched.reduce((n, x) => n + (Number(x.amount) || 0), 0) * 100);
        if (Math.abs(schSum - (price + gar + mnt - amt)) > 1) { toast('مجموع جدول الأقساط (' + f(schSum) + ' ج) لازم يساوي المتبقي بعد المقدم شامل الصيانة والجراج (' + f(price + gar + mnt - amt) + ' ج) بالظبط. اعمل معاينة للجدول تاني بعد تعديل السعر أو الصيانة أو الجراج أو المقدم.'); return; }
    }
    const tot = price + gar + mnt, who = (p.code || '') + ' ' + (p.buyerName || ''), cust = p.buyerName || '';
    const groups = [{ date: d, desc: 'تعاقد ' + (p.code || '') + ': إثبات البيع (وحدة + جراج + صيانة)', ref: 'عقد', cf: 'nc', kind: 'sale', lines: [[1100, tot, 0, cust], [4010, 0, price]].concat(gar ? [[4040, 0, gar]] : [], mnt ? [[4050, 0, mnt]] : []) }];
    if (cost > 0) groups.push({ date: d, desc: 'تكلفة الوحدة ' + (p.code || ''), ref: 'تكلفة الوحدة', cf: 'nc', kind: 'sale', lines: [[5000, cost, 0, ''], [1300, 0, cost, '']] });
    if (amt > 0) groups.push({ date: d, desc: 'مقدم تعاقد ' + (p.code || '') + ' (' + m[0] + (dep ? ' + تحويل الجدية' : '') + ')', ref: m[0], cf: 'cust', kind: 'sale', lines: [[sd.dr, amt - dep, 0, ''], ...(dep ? [[2010, dep, 0, who]] : []), [sd.cr, 0, amt, cust]].filter((l) => (l[1] || l[2])) });
    if (comm > 0) groups.push({ date: d, desc: 'استحقاق عمولة ' + (p.code || '') + ' (لسه ما اتصرفتش)', ref: 'بيعة ' + (p.code || ''), cf: 'nc', kind: 'sale', lines: [[5010, comm, 0, ''], [2020, 0, comm, who]] });
    try {
        await postEntries(groups, { propId: p.id });
        if (S.tempSched && S.tempSched.length && store.saveSchedule) {
            try {
                await store.saveSchedule(p.id, p.code || '', p.buyerName || '', S.tempSched, (Array.isArray(p.installmentsSchedule) ? p.installmentsSchedule.length : 0));
                await audit('جدولة أقساط ' + (p.code || '') + ' مع ترحيل التعاقد', '-', S.tempSched.length + ' قسط');
            } catch (e2) { toast('القيد اترحل لكن جدول الأقساط ما اتحفظش (' + (e2 && e2.message ? e2.message : e2) + '). اعمله من قسم التعاقدات.'); }
        }
        S.tempSched = [];
        try { const stamp = { salePostedAt: d }; await store.updateProp(p.id, stamp); const c = (S.props || []).find((x) => x.id === p.id); if (c) Object.assign(c, stamp); } catch (e3) { alert('تنبيه: القيد اترحل لكن ختم التأكيد على الوحدة ما اتحفظش، فالعمولة مش هتظهر لحد ما يتعاد. ' + (e3 && e3.message ? e3.message : e3)); }
        await syncUnitDown(p.id, amt, m[0]);
        await audit('ترحيل تعاقد ' + (p.code || ''), r.st, 'مُرحّلة | إجمالي التعاقد ' + f(tot)); modal(''); computePend(); shell(); toast('اترحل التعاقد بتاريخ ' + d + '.');
    } catch (e) { toast('تعذر الحفظ: ' + e.message); }
}
function cancelForm(i) {
    const p = S.pend[i].p, dep = propDeposit(p.id);
    modal('<h2>قيد إلغاء حجز: ' + esc(p.code) + '، ' + esc(p.buyerName || '') + '</h2><div class="fr"><span>الجدية المدفوعة</span><b class="n">' + f(dep) + '</b></div><div class="fr"><span>الجزء المرتجع للعميل</span><input id="bk_cr" placeholder="0.00"></div><div class="fr"><span>الجزء المحتجز (إيراد إلغاء حجوزات)</span><input id="bk_ck" placeholder="0.00"></div><div class="fr"><span>السبب</span><input id="bk_cs" style="flex:1" placeholder="سبب الإلغاء"></div><div class="hint">السيستم مش بيخصم حاجة لوحده. اكتب المبلغين بإيدك (ممكن أي واحد يبقى صفر) ومجموعهم لازم يساوي الجدية. القيد مبيتسجلش إلا بعد قرارك.</div><button class="btn g" data-act="docancel" data-v="' + i + '">سجل قيد الإلغاء</button> <button class="btn l" data-act="close">رجوع</button>');
}
async function doCancel(i) {
    const p = S.pend[i].p, dep = propDeposit(p.id);
    if (val('bk_cr').trim() === '' || val('bk_ck').trim() === '') { toast('اكتب المرتجع والمحتجز بإيدك (اكتب صفر لو مفيش)'); return; }
    const r = parseAmt(val('bk_cr')), k = parseAmt(val('bk_ck')), why = val('bk_cs').trim();
    if (isNaN(r) || isNaN(k) || r < 0 || k < 0) { toast('أرقام غير صحيحة'); return; }
    if (r + k !== dep) { toast('المرتجع + المحتجز لازم يساووا الجدية بالظبط (' + f(dep) + ')'); return; }
    if (!why) { toast('اكتب سبب الإلغاء'); return; }
    const who = (p.code || '') + ' ' + (p.buyerName || '');
    try {
        await postEntries([{ date: todayStr(), desc: 'قيد إلغاء حجز ' + (p.code || '') + ': رد ' + f(r) + ' للعميل واحتجاز ' + f(k) + ' (سبب: ' + why + ')', ref: 'سند رد', cf: 'refund', kind: 'cancel', lines: [[2010, dep, 0, who], ...(r ? [[1010, 0, r, '']] : []), ...(k ? [[4020, 0, k, '']] : [])] }], { propId: p.id });
        modal(''); computePend(); shell(); toast('اتسجل قيد إلغاء حجز.');
    } catch (e) { toast('تعذر الحفظ: ' + e.message); }
}

// --- ledger (+ customer statement)
function ledgerScreen() {
    const codes = {}; S.ents.forEach((e) => e.lines.forEach((l) => { codes[l[0]] = 1; }));
    Object.keys(FIXED).forEach((c) => { codes[c] = 1; });
    const list = Object.keys(codes).sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    if (!list.includes(String(S.acct))) S.acct = '1010';
    return '<h2 style="margin:0 0 8px;font-weight:900">دفتر الأستاذ</h2>' + rangeBar() + '<div class="card"><div class="fr"><span>الحساب</span><select id="bk_acct">' + list.map((c) => '<option value="' + esc(c) + '"' + (String(S.acct) === String(c) ? ' selected' : '') + '>' + esc((isNaN(c) ? '' : c + ' - ') + accName(isNaN(c) ? c : Number(c), S.dyn)) + '</option>').join('') + '</select></div><div class="fr" id="bk_custrow" style="display:none"><span>كشف العميل: ابحث بالاسم</span><input id="bk_cq" placeholder="اسم العميل" data-act="custsearch"></div></div><div id="bk_ledbody"></div>';
}
function afterLedger() { ledgerBody(); }
function ledgerBody() {
    const body = $('bk_ledbody'); if (!body) return;
    const code = isNaN(S.acct) ? S.acct : Number(S.acct);
    const cr = $('bk_custrow'); if (cr) cr.style.display = code === 1100 ? 'flex' : 'none';
    const q = ($('bk_cq') ? $('bk_cq').value : '').trim();
    const open = balances(S.from, S.to, true);
    let run = A(open, code); const rows = [];
    let td = 0, tc = 0;
    S.ents.filter((e) => inRange(e, S.from, S.to)).forEach((e) => e.lines.forEach((l) => {
        if (l[0] !== code) return; if (q && String(l[3] || '').indexOf(q) < 0) return;
        run += (l[1] || 0) - (l[2] || 0); td += l[1] || 0; tc += l[2] || 0;
        rows.push('<tr><td>' + esc(e.date) + '</td><td>' + e.no + '</td><td style="text-align:right">' + esc(e.desc) + (l[3] ? ' <small>(' + esc(l[3]) + ')</small>' : '') + '</td><td class="n">' + (l[1] ? f(l[1]) : '') + '</td><td class="n">' + (l[2] ? f(l[2]) : '') + '</td><td class="n">' + f(run) + '</td></tr>');
    }));
    let html = '<table><thead><tr><th>التاريخ</th><th>قيد</th><th>البيان</th><th>مدين</th><th>دائن</th><th>الرصيد</th></tr></thead><tbody>' + (S.from && !q ? '<tr><td colspan="5">رصيد أول الفترة</td><td class="n">' + f(A(open, code)) + '</td></tr>' : '') + (rows.join('') || '<tr><td colspan="6">مفيش حركات.</td></tr>') + '</tbody><tfoot><tr><td colspan="3">الإجمالي والرصيد الختامي</td><td class="n">' + f(td) + '</td><td class="n">' + f(tc) + '</td><td class="n">' + f(run) + '</td></tr></tfoot></table>';
    if (code === 1100 && q) {
        const prop = (S.props || []).find((p) => String(p.buyerName || '').indexOf(q) >= 0);
        if (prop && Array.isArray(prop.installmentsSchedule) && prop.installmentsSchedule.length) html += '<h3 style="margin-top:12px">جدول الأقساط (من الوحدة ' + esc(prop.code || '') + ')</h3><table><thead><tr><th>#</th><th>الاستحقاق</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody>' + prop.installmentsSchedule.map((x, k) => '<tr><td>' + (x.num || k + 1) + '</td><td>' + esc(x.date || x.dueDate || '') + '</td><td class="n">' + f(P(x.amount)) + '</td><td>' + (x.paid ? 'مدفوع' : 'مستحق') + '</td></tr>').join('') + '</tbody></table>';
        else if (!S.props) html += '<div class="hint">جدول الأقساط بيظهر بعد ما تفتح تبويب القيود المعلقة مرة (علشان نوفر القراءات).</div>';
    }
    body.innerHTML = html;
}

// --- reports
function tbScreen() {
    const b = balances(S.from, S.to, false); const codes = Object.keys(b).filter((c) => b[c] !== 0).sort((a, c) => String(a).localeCompare(String(c), undefined, { numeric: true }));
    let D = 0, C = 0;
    const rows = codes.map((c) => { const k = isNaN(c) ? c : Number(c); const v = b[c]; const d = v > 0 ? v : 0, cr = v < 0 ? -v : 0; D += d; C += cr; return '<tr><td>' + esc(isNaN(c) ? '' : c) + '</td><td style="text-align:right">' + esc(accName(k, S.dyn)) + '</td><td>' + accType(k, S.dyn) + '</td><td class="n">' + (d ? f(d) : '') + '</td><td class="n">' + (cr ? f(cr) : '') + '</td></tr>'; }).join('');
    return '<h2 style="margin:0 0 8px;font-weight:900">ميزان المراجعة</h2>' + rangeBar() + '<table><thead><tr><th>الكود</th><th>الحساب</th><th>النوع</th><th>مدين</th><th>دائن</th></tr></thead><tbody>' + (rows || '<tr><td colspan="5">مفيش حركات.</td></tr>') + '</tbody><tfoot><tr><td colspan="3">الإجمالي</td><td class="n">' + f(D) + '</td><td class="n">' + f(C) + '</td></tr></tfoot></table><div class="hint" style="background:' + (D === C ? '#cfe5d6' : '#f1c6c6') + '">' + (D === C ? 'الميزان متزن: المدين = الدائن.' : 'تنبيه: الميزان غير متزن! الفرق ' + f(D - C)) + '</div>';
}
function incScreen() {
    const n = reportNums(S.from, S.to);
    const row = (t, v, bold) => '<tr' + (bold ? ' style="font-weight:900;background:#ece9e1"' : '') + '><td style="text-align:right">' + esc(t) + '</td><td class="n">' + f(v) + '</td></tr>';
    return '<h2 style="margin:0 0 8px;font-weight:900">قائمة الدخل</h2>' + rangeBar() + '<table><tbody>' + row('إيراد مبيعات الوحدات', n.sales) + row('إيراد جراجات ورسوم صيانة', n.extra) + (n.disc ? row('خصم تعجيل', -n.disc) : '') + row('صافي المبيعات', n.net, 1) + row('تكلفة الوحدات المباعة', -n.cogs) + row('مجمل الربح', n.gp, 1) + n.otherRows.map((r) => row(r[0], r[1])).join('') + n.opxRows.map((r) => row(r[0], -r[1])).join('') + row('صافي الربح', n.ni, 1) + '</tbody></table>';
}
function bsScreen() {
    const b = balances('', S.to, false); const n = reportNums('', S.to);
    const grp = { 'أصل': [], 'التزام': [], 'حقوق ملكية': [] };
    Object.keys(b).forEach((c) => { const k = isNaN(c) ? c : Number(c); const t = accType(k, S.dyn); if (grp[t] && b[c] !== 0) grp[t].push([accName(k, S.dyn), t === 'أصل' ? b[c] : -b[c]]); });
    const tot = (a) => a.reduce((s, x) => s + x[1], 0);
    const A_ = tot(grp['أصل']), L_ = tot(grp['التزام']), E_ = tot(grp['حقوق ملكية']) + n.ni;
    const row = (t, v, bold) => '<tr' + (bold ? ' style="font-weight:900;background:#ece9e1"' : '') + '><td style="text-align:right">' + esc(t) + '</td><td class="n">' + f(v) + '</td></tr>';
    return '<h2 style="margin:0 0 8px;font-weight:900">الميزانية</h2><div class="card">كما في: <input type="date" id="bk_to" value="' + esc(S.to) + '"> <button class="btn s" data-act="range">تطبيق</button> <button class="btn l s" data-act="rangeall">لحد النهارده</button></div><table><tbody>' + '<tr><th colspan="2">الأصول</th></tr>' + grp['أصل'].map((r) => row(r[0], r[1])).join('') + row('إجمالي الأصول', A_, 1) + '<tr><th colspan="2">الالتزامات</th></tr>' + grp['التزام'].map((r) => row(r[0], r[1])).join('') + row('إجمالي الالتزامات', L_, 1) + '<tr><th colspan="2">حقوق الملكية</th></tr>' + grp['حقوق ملكية'].map((r) => row(r[0], r[1])).join('') + row('أرباح (خسائر) الفترة', n.ni) + row('إجمالي حقوق الملكية', E_, 1) + '</tbody></table><div class="hint" style="background:' + (A_ === L_ + E_ ? '#cfe5d6' : '#f1c6c6') + '">' + (A_ === L_ + E_ ? 'الميزانية متزنة: الأصول = الالتزامات + حقوق الملكية.' : 'تنبيه: الميزانية غير متزنة! الفرق ' + f(A_ - L_ - E_)) + '</div>';
}
function cfScreen() {
    const open = balances(S.from, S.to, true); const op = A(open, 1010) + A(open, 1020);
    const byCf = {}; let net = 0;
    S.ents.filter((e) => inRange(e, S.from, S.to)).forEach((e) => e.lines.forEach((l) => { if (l[0] !== 1010 && l[0] !== 1020) return; const v = (l[1] || 0) - (l[2] || 0); byCf[e.cf] = (byCf[e.cf] || 0) + v; net += v; }));
    const row = (t, v, bold) => '<tr' + (bold ? ' style="font-weight:900;background:#ece9e1"' : '') + '><td style="text-align:right">' + esc(t) + '</td><td class="n">' + f(v) + '</td></tr>';
    const close = balances('', S.to, false); const cl = A(close, 1010) + A(close, 1020);
    const ok = (S.from ? op : 0) + net === cl;
    return '<h2 style="margin:0 0 8px;font-weight:900">التدفقات النقدية</h2>' + rangeBar() + '<table><tbody>' + row('رصيد الخزينة والبنوك أول الفترة', S.from ? op : 0, 1) + Object.keys(byCf).map((k) => row((byCf[k] >= 0 ? 'داخل: ' : 'خارج: ') + (CF_LABEL[k] || k), byCf[k])).join('') + row('صافي الحركة', net, 1) + row('رصيد الخزينة والبنوك آخر الفترة', cl, 1) + '</tbody></table><div class="hint" style="background:' + (ok ? '#cfe5d6' : '#f1c6c6') + '">' + (ok ? 'الرصيد الختامي = الافتتاحي + صافي الحركة، ويساوي رصيد الخزينة والبنوك في الميزان.' : 'تنبيه: فيه فرق في تسوية النقدية.') + '</div>';
}

// --- customer statement (كشف حساب العميل): قراءة فقط، من بيانات الوحدات والدفاتر
function stmtGroups() {
    const m = {};
    (S.props || []).forEach((p) => { if (!hasDealData(p)) return; const n = String(p.buyerName || '').trim() || ('(بدون اسم) ' + (p.code || p.id)); (m[n] = m[n] || []).push(p); });
    return m;
}
function stmtMethod(p, i, act) {
    const nm = String(p.buyerName || '').trim();
    const t = (S.legacy || []).find((x) => x.type === 'income' && String(x.creditSub || '').trim() === nm && String(x.date || '').slice(0, 10) === String(i.paidDate || '').slice(0, 10) && Math.abs(P(x.amount) - act) <= 1);
    return t ? String(t.paymentMethod || '') : '';
}
function stmtUnit(p) {
    const price = P(pNum(p)), down = P(p.downPaymentReceived);
    const ins = Array.isArray(p.installmentsSchedule) ? p.installmentsSchedule : [];
    const today = todayStr();
    let paidNom = 0, paidCash = 0, disc = 0, unpaid = 0, late = 0, lateAmt = 0, next = null;
    const rows = ins.map((i) => {
        const a = P(i.amount), d = String(i.date || '').slice(0, 10), paid = !!i.paid;
        let act = a, days = 0, st = 'قادم';
        if (paid) {
            if (i.actualPaidAmount !== undefined && i.actualPaidAmount !== null && i.actualPaidAmount !== '') act = P(i.actualPaidAmount);
            paidNom += a; paidCash += act; disc += P(i.discountGiven); st = 'مُحصل';
        } else {
            unpaid += a;
            if (!next || d < String(next.date).slice(0, 10)) next = i;
            if (d && d < today) { late++; lateAmt += a; days = Math.floor((new Date(today) - new Date(d)) / 86400000); st = 'متأخر'; }
        }
        return { num: i.num, date: d, a, paid, act, disc: P(i.discountGiven), paidDate: String(i.paidDate || '').slice(0, 10), st, days, method: paid ? stmtMethod(p, i, act) : '' };
    });
    // المتبقي = مجموع الأقساط المستحقة + أي جزء من السعر مش مجدول − رصيد العميل غير الموزع
    const schedTotal = ins.reduce((a, i) => a + P(i.amount), 0);
    const gap = Math.max(0, price - down - schedTotal);
    const over = Math.max(0, schedTotal - (price - down));
    const credit = P(p.customerCredit);
    const remaining = Math.max(0, unpaid + gap - credit);
    return { p, price, down, rows, paidNom, paidCash, disc, unpaid, late, lateAmt, next, remaining, credit, gap, over, received: down + paidCash, unsched: remaining - unpaid };
}
function stmtMethodLabel(p) {
    const m = String(p.downPaymentMethod || '').trim();
    return m ? (m + (p.bankName && m.indexOf('تحويل') >= 0 ? ' (' + p.bankName + ')' : '')) : 'غير مسجل';
}
function stmtHTML(name) {
    const units = (stmtGroups()[name] || []).map(stmtUnit);
    if (!units.length) return '<div class="card">مفيش وحدات للعميل ده.</div>';
    const T = units.reduce((a, u) => { a.price += u.price; a.rec += u.received; a.rem += u.remaining; a.late += u.late; a.lateAmt += u.lateAmt; a.disc += u.disc; a.credit += u.credit; return a; }, { price: 0, rec: 0, rem: 0, late: 0, lateAmt: 0, disc: 0, credit: 0 });
    let led = 0; S.ents.forEach((e) => e.lines.forEach((l) => { if (l[0] === 1100 && String(l[3] || '').trim() === name) led += (l[1] || 0) - (l[2] || 0); }));
    const box = (t, v, c) => '<div class="st-b"' + (c ? ' style="border-color:' + c + '"' : '') + '><small>' + t + '</small><b class="n">' + v + '</b></div>';
    let h = '<div class="card"><h3 style="margin:0 0 8px">' + esc(name) + '</h3><div class="st-g">' + box('إجمالي السعر', f(T.price)) + box('المدفوع', f(T.rec), '#2f6f4f') + box('المتبقي', f(T.rem), '#a33b3b') + box('أقساط متأخرة', T.late ? T.late + ' (' + f(T.lateAmt) + ')' : '0', T.late ? '#a33b3b' : '') + (T.disc ? box('خصم تعجيل', f(T.disc)) : '') + (T.credit ? box('رصيد غير موزع', f(T.credit), '#b8860b') : '') + box('رصيد حساب العميل في الدفاتر', f(led)) + '</div></div>';
    units.forEach((u) => {
        const p = u.p;
        h += '<div class="card"><h3 style="margin:0 0 6px">الوحدة ' + esc(p.code || '-') + ' <span class="pill ' + (p.status === 'تم البيع' ? 'p-ok' : 'p-wait') + '">' + (p.status === 'تم البيع' ? 'تعاقد' : 'حجز') + '</span></h3>';
        h += '<div class="st-g">' + box('تاريخ التعاقد / الحجز', esc(String(p.statusDate || p.date || '-').slice(0, 10))) + box('سعر الوحدة', f(u.price)) + box('المقدم', f(u.down)) + box('المدفوع', f(u.received), '#2f6f4f') + box('المتبقي', f(u.remaining), '#a33b3b') + (u.credit ? box('رصيد غير موزع', f(u.credit), '#b8860b') : '') + box('القسط القادم', u.next ? esc(String(u.next.date).slice(0, 10)) + ' | ' + f(P(u.next.amount)) : (u.remaining > 0 ? 'مفيش' : 'خلصت')) + '</div>';
        if (!u.price) h += '<div class="hint">سعر الوحدة مش مسجل، فالمتبقي مش دقيق.</div>';
        if (!u.rows.length && u.remaining > 0) h += '<div class="hint">مفيش جدول أقساط محفوظ للوحدة دي، والمتبقي ' + f(u.remaining) + ' من غير ميعاد.</div>';
        if (u.credit > 0) h += '<div class="hint" style="background:#fdf3dd;border-color:#e3c97f">فيه ' + f(u.credit) + ' ج مدفوعة من العميل ومسجلة كرصيد لسه مش موزع على الأقساط. وزّعها من شاشة الأقساط في الإدارة المالية.</div>';
        if (u.rows.length && u.gap > 0) h += '<div class="hint">فيه ' + f(u.gap) + ' من المتبقي مش داخل في الأقساط المجدولة (فرق بين السعر والأقساط).</div>';
        if (u.rows.length && u.over > 0) h += '<div class="hint">جدول الأقساط أكبر من المتبقي على سعر الوحدة بـ ' + f(u.over) + ' (ممكن يكون جراج أو صيانة أو دفعات إضافية جوه الجدول). راجعه.</div>';
        h += '<h4 style="margin:10px 0 4px">الدفعات</h4><table><thead><tr><th>البند</th><th>التاريخ</th><th>المبلغ المدفوع</th><th>خصم تعجيل</th><th>طريقة السداد</th></tr></thead><tbody>';
        h += '<tr><td>المقدم</td><td>' + esc(String(p.statusDate || p.date || '-').slice(0, 10)) + '</td><td class="n">' + f(u.down) + '</td><td></td><td>' + esc(stmtMethodLabel(p)) + '</td></tr>';
        u.rows.filter((r) => r.paid).forEach((r) => { h += '<tr><td>قسط ' + esc(r.num) + '</td><td>' + esc(r.paidDate || '-') + '</td><td class="n">' + f(r.act) + '</td><td class="n">' + (r.disc ? f(r.disc) : '') + '</td><td>' + esc(r.method || 'غير مسجل') + '</td></tr>'; });
        h += '</tbody><tfoot><tr><td colspan="2">الإجمالي</td><td class="n">' + f(u.received) + '</td><td class="n">' + (u.disc ? f(u.disc) : '') + '</td><td></td></tr></tfoot></table>';
        if (u.rows.length) {
            h += '<h4 style="margin:10px 0 4px">جدول الأقساط</h4><table><thead><tr><th>#</th><th>الاستحقاق</th><th>القسط</th><th>الحالة</th><th>تاريخ السداد</th></tr></thead><tbody>';
            u.rows.forEach((r) => { h += '<tr><td>' + esc(r.num) + '</td><td>' + esc(r.date) + '</td><td class="n">' + f(r.a) + '</td><td><span class="pill ' + (r.st === 'مُحصل' ? 'p-ok' : r.st === 'متأخر' ? 'st-late' : 'p-wait') + '">' + r.st + (r.st === 'متأخر' ? ' ' + r.days + ' يوم' : '') + '</span></td><td>' + esc(r.paid ? r.paidDate : '') + '</td></tr>'; });
            h += '</tbody><tfoot><tr><td colspan="2">الإجمالي</td><td class="n">' + f(u.rows.reduce((a, r) => a + r.a, 0)) + '</td><td colspan="2">غير مسدد: ' + f(u.unpaid) + '</td></tr></tfoot></table>';
        }
        h += '</div>';
    });
    return h;
}
function stmtList() {
    const g = stmtGroups(), q = (S.sq || '').trim().toLowerCase();
    S.stNames = Object.keys(g).filter((n) => !q || n.toLowerCase().indexOf(q) >= 0 || g[n].some((p) => String(p.code || '').toLowerCase().indexOf(q) >= 0)).sort((a, b) => { const x = a.indexOf('(بدون اسم)') === 0 ? 1 : 0, y = b.indexOf('(بدون اسم)') === 0 ? 1 : 0; return (x - y) || a.localeCompare(b, 'ar'); });
    const shown = S.stNames.slice(0, 60);
    const rows = shown.map((n, i) => {
        const us = g[n].map(stmtUnit); const price = us.reduce((a, u) => a + u.price, 0), rem = us.reduce((a, u) => a + u.remaining, 0), late = us.reduce((a, u) => a + u.late, 0);
        return '<tr data-act="stmtopen" data-v="' + i + '" style="cursor:pointer"><td style="text-align:right"><b>' + esc(n) + '</b></td><td>' + g[n].map((p) => esc(p.code || '-')).join('، ') + '</td><td class="n">' + f(price) + '</td><td class="n">' + f(rem) + '</td><td>' + (late ? '<span class="pill st-late">' + late + ' متأخر</span>' : '') + '</td></tr>';
    }).join('');
    return '<table><thead><tr><th>العميل</th><th>الوحدات</th><th>إجمالي السعر</th><th>المتبقي</th><th></th></tr></thead><tbody>' + (rows || '<tr><td colspan="5">مفيش عميل بالاسم ده.</td></tr>') + '</tbody></table>' + (S.stNames.length > 60 ? '<div class="hint">ظاهر أول 60 من ' + S.stNames.length + '، اكتب جزء أكتر من الاسم.</div>' : '') + '<div class="hint">اضغط على العميل يفتح كشف حسابه.</div>';
}
function stmtScreen() {
    if (!document.getElementById('bk_stcss')) { const st = document.createElement('style'); st.id = 'bk_stcss'; st.textContent = '.bk .st-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}.bk .st-b{background:#fff;border:2px solid #d3cfc6;border-radius:10px;padding:8px;text-align:center}.bk .st-b small{display:block;color:#5b6670;font-size:11px}.bk .st-b b{font-size:15px}.bk .st-late{background:#efc3c3;color:#7a1f1f}'; document.head.appendChild(st); }
    return '<h2 style="margin:0 0 8px;font-weight:900">كشف حساب العميل</h2><div class="card"><div class="fr"><span style="min-width:90px">ابحث بالاسم</span><input id="bk_sq" value="' + esc(S.sq || '') + '" placeholder="اسم العميل أو كود الوحدة" style="flex:1"> <button class="btn l s" data-act="stmtback">كل العملاء</button></div></div><div id="bk_stbody"><div class="card">جاري تحميل بيانات العملاء...</div></div>';
}
async function afterStmt() {
    try { if (!S.props) S.props = await store.loadProps(['تم البيع', 'تم الحجز']); } catch (e) { const b = $('bk_stbody'); if (b) b.innerHTML = '<div class="card">تعذر التحميل: ' + esc(e.message) + '</div>'; return; }
    stmtBody();
}
function stmtBody() {
    const b = $('bk_stbody'); if (!b) return;
    if (S.stCust) b.innerHTML = '<div class="card" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn l s" data-act="stmtback">رجوع للقائمة</button><button class="btn s" data-act="stmtprint">طباعة / PDF</button></div><div id="bk_stprint">' + stmtHTML(S.stCust) + '</div>';
    else b.innerHTML = stmtList();
}
function stmtPrint() {
    const el = $('bk_stprint'); if (!el) return;
    const w = window.open('', '_blank'); if (!w) { toast('المتصفح منع نافذة الطباعة، اسمح بالنوافذ المنبثقة.'); return; }
    w.document.write('<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>كشف حساب ' + esc(S.stCust) + '</title><style>body{font-family:Cairo,Segoe UI,Tahoma,sans-serif;padding:16px;color:#25303b}table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:8px}th,td{border:1px solid #bbb;padding:5px;text-align:center}th{background:#e6e3dc}.n{direction:ltr}.card{border:1px solid #ccc;border-radius:8px;padding:8px;margin-bottom:10px;page-break-inside:avoid}.st-g{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.st-b{border:1px solid #bbb;border-radius:6px;padding:5px;text-align:center}.st-b small{display:block;font-size:10px}.hint{font-size:11px;color:#6b5b1b}.pill{font-weight:700}button{display:none}</style></head><body><h2>كشف حساب العميل</h2><div>طُبع بتاريخ ' + todayStr() + '</div>' + el.innerHTML + '</body></html>');
    w.document.close(); w.focus(); setTimeout(() => w.print(), 400);
}

// ---------------- events ----------------
async function onClick(ev) {
    const t = ev.target.closest('[data-act]'); if (!t) return;
    const act = t.getAttribute('data-act'), v = t.getAttribute('data-v');
    if (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.getAttribute('data-act'))) return;
    try {
        if (act === 'go') await go(v);
        else if (act === 'pendgo') { S.screen = 'journal'; S.tab = 'pend'; shell(); }
        else if (act === 'tab') { S.tab = v; renderScreen(); }
        else if (act === 'refresh') { S.flags = null; S.audit = null; S.props = null; await loadAll(); shell(); toast('اتحدثت من الداتا.'); }
        else if (act === 'entry') showEntry(v);
        else if (act === 'close') modal('');
        else if (act === 'reverse') await doReverse(v);
        else if (act === 'settings') settingsModal();
        else if (act === 'saveopen') await saveOpening();
        else if (act === 'mreview') manualReview();
        else if (act === 'mpost') await manualPost();
        else if (act === 'range') { S.from = val('bk_from') || (S.screen === 'bs' ? '' : S.from); S.to = val('bk_to'); renderScreen(); }
        else if (act === 'rangeall') { S.from = ''; S.to = ''; renderScreen(); }
        else if (act === 'crange') { S.cmonth = val('bk_cm') || ''; S.from = val('bk_from') || ''; S.to = val('bk_to') || ''; S.cashAll = null; renderScreen(); }
        else if (act === 'crangeall') { S.cmonth = ''; S.from = ''; S.to = ''; S.cashAll = null; renderScreen(); }
        else if (act === 'cashadd' && !has('canManageExpenses')) toast('مفيش صلاحية')
        else if (/^cash(edit|saveedit|rev|revgo|dp|dpgo)$/.test(act) && !has('canEditCashRows')) toast('مفيش صلاحية تعديل سطور اليومية')
        else if (act === 'cashadd') cashAddForm();
        else if (act === 'cashsave') await cashAddSave();
        else if (act === 'cashedit') cashEditForm(v);
        else if (act === 'cashsaveedit') await cashEditSave(v);
        else if (act === 'cashrev') cashRevForm(v);
        else if (act === 'cashrevgo') await cashRevGo(v);
        else if (act === 'cashdp') cashDpForm(v);
        else if (act === 'cashdpgo') await cashDpGo(v);
        else if (act === 'salesok') { const r = S.pend[+v]; await setFlag(r.p.id, 'sales_ok', true, 'تأكيد حجز جدي', r.p.code || ''); $('bk_jbody').innerHTML = pendHTML(); }
        else if (act === 'leave') { const r = S.pend[+v]; await setFlag(r.p.id, 'left', true, 'قرار: سيب من غير ترحيل', r.p.code || ''); $('bk_jbody').innerHTML = pendHTML(); }
        else if (act === 'schadd') schAddRow();
        else if (act === 'schdel') { const row = t.closest('.bks-row'); if (row) row.remove(); }
        else if (act === 'schcalc') schCalc(+v);
        else if (act === 'postform') postForm(+v);
        else if (act === 'postres') await doPostRes(+v);
        else if (act === 'postsale') await doPostSale(+v);
        else if (act === 'cancelform') cancelForm(+v);
        else if (act === 'docancel') await doCancel(+v);
        else if (act === 'stmtopen') { S.stCust = (S.stNames || [])[+v] || ''; stmtBody(); }
        else if (act === 'stmtback') { S.stCust = ''; S.sq = ''; const q = $('bk_sq'); if (q) q.value = ''; stmtBody(); }
        else if (act === 'stmtprint') stmtPrint();
    } catch (e) { toast('حصل خطأ: ' + (e && e.message ? e.message : e)); }
}
function onChange(ev) {
    if (ev.target && ev.target.id === "bk_pm") methChanged();
    const t = ev.target;
    if (t.id === 'bk_mt') manualAccounts();
    if (t.id === 'bk_acct') { S.acct = t.value; ledgerBody(); }
}
function onInput(ev) { if (ev.target.id === 'bk_cq') ledgerBody(); if (ev.target.id === 'bk_sq') { S.sq = ev.target.value; S.stCust = ''; stmtBody(); } if (['bk_ppr', 'bk_pg', 'bk_pmn', 'bk_pa'].indexOf(ev.target.id) >= 0) updSchRem(); }

async function loadAll() {
    const [j, lg] = await Promise.all([store.loadJournal(), store.loadLegacy()]);
    S.journal = j; S.legacy = lg; buildAll();
}

export async function openBooks(c) {
    ctx = c;
    root = document.getElementById('booksSheet');
    if (!root) return;
    if (S && S.loaded) { shell(); return; }
    if (!document.getElementById('bk_css')) { const st = document.createElement('style'); st.id = 'bk_css'; st.textContent = CSS; document.head.appendChild(st); }
    root.classList.add('bk');
    root.innerHTML = '<div class="bk-main"><div class="card">جاري تحميل الدفاتر...</div></div>';
    S = { journal: [], legacy: [], ents: [], dyn: {}, screen: 'journal', tab: 'cash', from: '', to: '', cmonth: '', cashAll: null, acct: '1010', flags: null, audit: null, props: null, pend: [], pendCount: 0 };
    try {
        store = window.__BOOKS_TEST_STORE || await realStore(ctx);
        await loadAll(); S.loaded = true;
        { const nv = document.getElementById('finBooksNav'); if (nv) nv.addEventListener('click', onClick); }
        root.addEventListener('click', onClick); root.addEventListener('change', onChange); root.addEventListener('input', onInput);
        document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.bk-modal')) onClick(e); });
        document.addEventListener('change', (e) => { if (e.target.closest && e.target.closest('.bk-modal')) onChange(e); });
        document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('.bk-modal')) onInput(e); });
        shell();
    } catch (e) { S = null; root.innerHTML = '<div class="bk-main"><div class="card">تعذر تحميل الدفاتر: ' + esc(e && e.message ? e.message : e) + '</div></div>'; }
}
window.__openBooks = openBooks;
// تاريخ الأرصدة الافتتاحية (لو اتسجلت) — بيستخدمه تسجيل الدفعات القديمة للتنبيه
window.__bkOpeningDate = () => {
    try {
        const j = (S && Array.isArray(S.journal)) ? S.journal : [];
        const op = j.find((e) => e.kind === 'opening' && !j.some((r) => r.revOf === e.id));
        return op ? String(op.date || '').slice(0, 10) : '';
    } catch (e) { return ''; }
};
// نسخة async: لو الدفاتر لسه مفتحتش في الجلسة، بتقرأ القيد الافتتاحي من fin_journal مرة واحدة وقت الحاجة
let __openingCache = null;
window.__bkOpeningDateAsync = async () => {
    try {
        const fast = window.__bkOpeningDate();
        if (fast) return fast;
        if (__openingCache !== null) return __openingCache;
        const cfg = await import('./firebase-config.js');
        const fsx = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
        const ops = await fsx.getDocs(fsx.query(fsx.collection(cfg.db, 'fin_journal'), fsx.where('kind', '==', 'opening')));
        let found = '';
        for (const d of ops.docs) {
            const rev = await fsx.getDocs(fsx.query(fsx.collection(cfg.db, 'fin_journal'), fsx.where('revOf', '==', d.id)));
            if (rev.empty) { found = String(d.data().date || '').slice(0, 10); break; }
        }
        __openingCache = found;
        return found;
    } catch (e) { return ''; }
};


