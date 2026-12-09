/* finance_extras.js — تبويب الأقساط: (1) تذكير واتساب بالأقساط القادمة قبل الميعاد، (2) سجل الشيكات (مستلم / اتحصّل / مرتد).
   التذكير بيقرا من بيانات الأقساط المحملة، مفيش قراءة جديدة. الشيكات ليها كولكشن خاص (cheques) وصلاحية خاصة canManageCheques. */
import { db } from './firebase-config.js';
import { collection, addDoc, updateDoc, getDocs, doc, query, orderBy } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (n) => Number(n || 0).toLocaleString('en-US');
const can = (k) => (window.financeCan ? window.financeCan(k) : false);
const STATUS = { received: 'مستلم', collected: 'اتحصّل', bounced: 'مرتد' };

function css() {
    if (document.getElementById('finExtrasCss')) return;
    const st = document.createElement('style'); st.id = 'finExtrasCss';
    st.textContent = '#finExtrasModal{position:fixed;inset:0;z-index:99990;background:rgba(37,48,59,.45);display:flex;align-items:center;justify-content:center;direction:rtl}' +
        '#finExtrasModal .bx{background:#faf8f3;border:1px solid #ddd6c8;border-radius:14px;width:min(980px,95vw);max-height:88vh;overflow:auto;padding:18px 20px;color:#2b3440}' +
        '#finExtrasModal h3{margin:0;font-size:18px;font-weight:900;color:#2f4a63}#finExtrasModal .hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}' +
        '#finExtrasModal .x{border:0;background:#ece7db;border-radius:8px;width:32px;height:32px;font-size:18px;cursor:pointer}' +
        '#finExtrasModal table{width:100%;border-collapse:collapse;font-size:13px}#finExtrasModal th,#finExtrasModal td{padding:8px 10px;border-bottom:1px solid #e4ddcf;text-align:right}' +
        '#finExtrasModal th{background:#ece7db;font-weight:900}#finExtrasModal .b{border:1px solid #ccc5b5;background:#fff;border-radius:8px;padding:5px 10px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit}' +
        '#finExtrasModal input,#finExtrasModal select{border:1px solid #ddd6c8;border-radius:8px;padding:6px 9px;background:#fff;font-family:inherit;font-size:13px}' +
        '#finExtrasModal .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}#finExtrasModal .mut{color:#6a7480;font-size:12px}' +
        '#finExtrasModal .tg{border-radius:6px;padding:2px 8px;font-size:11px;font-weight:900}';
    document.head.appendChild(st);
}
function close() { const m = document.getElementById('finExtrasModal'); if (m) m.remove(); }
function shell(title, body) {
    css(); close();
    const m = document.createElement('div'); m.id = 'finExtrasModal';
    m.innerHTML = '<div class="bx"><div class="hd"><h3>' + esc(title) + '</h3><button class="x" type="button" aria-label="إغلاق">&times;</button></div><div id="finExBody">' + body + '</div></div>';
    m.addEventListener('click', (e) => { if (e.target === m) close(); });
    m.querySelector('.x').onclick = close;
    document.body.appendChild(m);
    return m;
}
const dayDiff = (iso) => { const t = new Date(); t.setHours(0, 0, 0, 0); const d = new Date(iso); d.setHours(0, 0, 0, 0); return Math.round((d - t) / 86400000); };

/* ===== 1) تذكير بالأقساط القادمة ===== */
function upcoming(days) {
    const out = [];
    (Array.isArray(window.dataStore) ? window.dataStore : []).forEach((p) => {
        if (!(p.status === 'تم البيع' || p.status === 'تم الحجز' || p.status === 'تم التعاقد')) return;
        (Array.isArray(p.installmentsSchedule) ? p.installmentsSchedule : []).forEach((i) => {
            if (i.paid || !i.date) return;
            const dd = dayDiff(i.date);
            if (dd >= 0 && dd <= days) out.push({ code: p.code, name: p.buyerName || '', phone: p.buyerPhone || '', date: i.date, amount: Number(i.amount) || 0, dd });
        });
    });
    return out.sort((a, b) => a.dd - b.dd);
}
window.finRemindUpcoming = (name, phone, amount, code, date) => {
    if (!phone || phone === '-') return alert('لا يوجد رقم موبايل مسجل لهذا العميل!');
    let ph = String(phone).trim(); if (ph.startsWith('01')) ph = '20' + ph.substring(1);
    const msg = 'عناية الأستاذ/ة: ' + name + '\nتحية طيبة.\n\nتذكير ودي بأن قسط الوحدة (كود ' + code + ') بقيمة ' + Number(amount).toLocaleString('en-US') + ' ج.م يستحق بتاريخ ' + date + '.\nنشكر لكم حسن التعاون.';
    window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(msg), '_blank');
};
function drawUpcoming(days) {
    const list = upcoming(days);
    const rows = list.map((r) => '<tr><td>' + esc(r.code) + '</td><td>' + esc(r.name) + '</td><td dir="ltr" style="text-align:right">' + esc(r.phone || '-') + '</td><td>' + esc(r.date) + '</td><td>' + (r.dd === 0 ? 'النهاردة' : 'بعد ' + r.dd + ' يوم') + '</td><td>' + money(r.amount) + ' ج</td><td><button class="b" type="button" data-i="' + esc(JSON.stringify([r.name, r.phone, r.amount, r.code, r.date])) + '" title="يفتح واتساب برسالة تذكير ودية جاهزة، ولا يتبعت حاجة غير لما تضغط إرسال">تذكير واتساب</button></td></tr>').join('');
    const el = document.getElementById('finExBody');
    el.innerHTML = '<div class="row"><label>الأقساط اللي بتستحق خلال <select id="finExDays">' + [3, 7, 14, 30].map((d) => '<option value="' + d + '"' + (d === days ? ' selected' : '') + '>' + d + ' أيام</option>').join('') + '</select></label><span class="mut">' + list.length + ' قسط</span></div>' +
        (list.length ? '<table><thead><tr><th>الوحدة</th><th>العميل</th><th>الموبايل</th><th>الاستحقاق</th><th>باقي</th><th>القيمة</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="mut">مفيش أقساط قريبة في الفترة دي. لو القايمة فاضية اضغط تحديث القائمة الأول.</div>');
    el.querySelector('#finExDays').onchange = (e) => drawUpcoming(Number(e.target.value));
    el.querySelectorAll('button[data-i]').forEach((b) => { b.onclick = () => { const a = JSON.parse(b.getAttribute('data-i')); window.finRemindUpcoming(a[0], a[1], a[2], a[3], a[4]); }; });
}
window.finOpenUpcoming = () => { if (!can('canManageCollections')) return alert('عفواً، ليس لديك صلاحية.'); shell('تذكير بالأقساط القادمة قبل الميعاد', ''); drawUpcoming(7); };

/* ===== 2) سجل الشيكات ===== */
let cheques = [];
async function loadCheques() {
    const snap = await getDocs(query(collection(db, 'cheques'), orderBy('dueDate')));
    cheques = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
function drawCheques(filter) {
    const f = filter || 'all';
    const list = cheques.filter((c) => f === 'all' || c.status === f);
    const tot = list.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const tag = (s) => '<span class="tg" style="background:' + (s === 'collected' ? '#cfe0d3' : s === 'bounced' ? '#e6c9c4' : '#efdfb8') + '">' + STATUS[s] + '</span>';
    const rows = list.map((c) => '<tr><td>' + esc(c.number) + '</td><td>' + esc(c.bank) + '</td><td>' + esc(c.client) + '</td><td>' + esc(c.unitCode) + '</td><td>' + esc(c.dueDate) + '</td><td>' + money(c.amount) + ' ج</td><td>' + tag(c.status) + '</td><td>' +
        (c.status === 'received' ? '<button class="b" data-s="collected" data-id="' + esc(c.id) + '">اتحصّل</button> <button class="b" data-s="bounced" data-id="' + esc(c.id) + '">مرتد</button>' : (c.status === 'bounced' ? '<button class="b" data-s="received" data-id="' + esc(c.id) + '">رجّعه مستلم</button>' : '')) + '</td></tr>').join('');
    const el = document.getElementById('finExBody');
    el.innerHTML = '<div class="row"><select id="finChF"><option value="all">الكل</option><option value="received">مستلم</option><option value="collected">اتحصّل</option><option value="bounced">مرتد</option></select><span class="mut">' + list.length + ' شيك، إجمالي ' + money(tot) + ' ج</span></div>' +
        '<div class="row" style="background:#f1ede2;border-radius:10px;padding:10px"><input id="chN" placeholder="رقم الشيك" style="width:110px"><input id="chB" placeholder="البنك" style="width:110px"><input id="chC" placeholder="العميل" style="width:130px"><input id="chU" placeholder="كود الوحدة" style="width:100px"><input id="chD" type="date" title="تاريخ الاستحقاق"><input id="chA" type="number" placeholder="المبلغ" style="width:110px"><button class="b" id="chAdd" type="button">تسجيل شيك مستلم</button></div>' +
        (list.length ? '<table><thead><tr><th>رقم الشيك</th><th>البنك</th><th>العميل</th><th>الوحدة</th><th>الاستحقاق</th><th>المبلغ</th><th>الحالة</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="mut">مفيش شيكات مسجلة بالفلتر ده.</div>');
    const sel = el.querySelector('#finChF'); sel.value = f; sel.onchange = () => drawCheques(sel.value);
    el.querySelector('#chAdd').onclick = async () => {
        const v = (id) => el.querySelector('#' + id).value.trim();
        const amount = Number(v('chA'));
        if (!v('chN') || !v('chC') || !v('chD') || !(amount > 0)) return alert('اكتب رقم الشيك والعميل وتاريخ الاستحقاق والمبلغ.');
        try {
            await addDoc(collection(db, 'cheques'), { number: v('chN'), bank: v('chB'), client: v('chC'), unitCode: v('chU'), dueDate: v('chD'), amount, status: 'received', at: Date.now(), by: window.currentUserName || '' });
            await loadCheques(); drawCheques(f);
        } catch (e) { alert('حصل خطأ ولم يتم الحفظ: ' + (e && e.message)); }
    };
    el.querySelectorAll('button[data-id]').forEach((b) => { b.onclick = async () => {
        try { await updateDoc(doc(db, 'cheques', b.getAttribute('data-id')), { status: b.getAttribute('data-s'), statusAt: Date.now() }); await loadCheques(); drawCheques(f); }
        catch (e) { alert('حصل خطأ ولم يتم التعديل: ' + (e && e.message)); }
    }; });
}
window.finOpenCheques = async () => {
    if (!can('canManageCheques')) return alert('عفواً، ليس لديك صلاحية سجل الشيكات.');
    shell('سجل الشيكات', '<div class="mut">جاري التحميل...</div>');
    try { await loadCheques(); drawCheques('all'); } catch (e) { document.getElementById('finExBody').innerHTML = '<div class="mut">تعذر تحميل الشيكات: ' + esc(e && e.message) + '</div>'; }
};

/* ===== الأزرار في تبويب الأقساط ===== */
function inject() {
    const anchor = document.querySelector('button[onclick="window.loadInstallmentsReport()"]');
    if (!anchor || !anchor.parentNode) return;
    const box = anchor.parentNode;
    if (!document.getElementById('finUpcomingBtn')) {
        const b = document.createElement('button'); b.id = 'finUpcomingBtn'; b.type = 'button'; b.className = anchor.className; b.style.display = 'none';
        b.title = 'الأقساط اللي هتستحق خلال أيام، وزرار تذكير واتساب لكل عميل قبل الميعاد'; b.textContent = 'تذكير قبل الميعاد'; b.onclick = window.finOpenUpcoming; box.appendChild(b);
    }
    if (!document.getElementById('finChequesBtn')) {
        const b = document.createElement('button'); b.id = 'finChequesBtn'; b.type = 'button'; b.className = anchor.className; b.style.display = 'none';
        b.title = 'سجل الشيكات: مستلم / اتحصّل / مرتد'; b.textContent = 'سجل الشيكات'; b.onclick = window.finOpenCheques; box.appendChild(b);
    }
    const u = document.getElementById('finUpcomingBtn'), c = document.getElementById('finChequesBtn');
    if (u) u.style.display = can('canManageCollections') ? '' : 'none';
    if (c) c.style.display = can('canManageCheques') ? '' : 'none';
}
let n = 0; const t = setInterval(() => { inject(); if (++n > 400) clearInterval(t); }, 1500);
inject();
