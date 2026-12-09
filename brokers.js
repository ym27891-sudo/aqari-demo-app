// brokers.js - real brokers screen (replaces the demo preview). Collection: brokers
import { db, auth } from './firebase-config.js';
import { collection, addDoc, updateDoc, doc, deleteDoc, query, where, getDocs } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = () => window.myPermissions || {};
const isAdmin = () => window.currentUserRole === 'admin';
const seeAll = () => isAdmin() || !!P().canManageBrokers;
const isLeader = () => !seeAll() && !!P().isTeamLeader;
const canAdd = () => seeAll() || !!P().canAddBrokers;
const uid = () => (auth.currentUser && auth.currentUser.uid) || '';
const canEdit = (b) => seeAll() || (!!P().canEditBrokers && b.ownerUid === uid());
const canDel = (b) => seeAll() || (!!P().canDeleteBrokers && b.ownerUid === uid());
const toast = (m, t) => { if (window.showToast) window.showToast(m, t); };

let list = [];
let q = '';
let editing = null; // id or 'new' or null
let loading = false;
let loadError = '';

const digits = (s) => String(s || '').replace(/[\u0660-\u0669]/g, c => c.charCodeAt(0) - 1632).replace(/\D/g, '');
const normPhone = (raw) => {
  let d = digits(raw);
  if (d.indexOf('0020') === 0) d = d.slice(2);
  if (d.length === 11 && d.charAt(0) === '0') d = '20' + d.slice(1);
  else if (d.length === 10 && d.charAt(0) === '1') d = '20' + d;
  return /^201[0125]\d{8}$/.test(d) ? d : null;
};
const phoneLbl = (raw) => { const n = normPhone(raw); return '<bdi dir="ltr" style="white-space:nowrap">' + (n ? ('0' + n.slice(2, 5) + ' ' + n.slice(5, 8) + ' ' + n.slice(8)) : esc(raw)) + '</bdi>'; };
const waBtn = (raw, msg) => { const n = normPhone(raw); if (!n) return '<span class="pv-wa off">رقم غير صالح</span>'; return '<a class="pv-wa" href="https://wa.me/' + n + (msg ? ('?text=' + encodeURIComponent(msg)) : '') + '" target="_blank" rel="noopener" onclick="this.classList.add(\'done\')">واتساب</a>'; };

function ensureModal() {
  let m = document.getElementById('brokersReal');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'brokersReal';
  m.className = 'pv';
  m.setAttribute('style', 'display:none;position:fixed;inset:0;z-index:1100;background:rgba(37,48,59,.45);align-items:flex-start;justify-content:center;padding:24px 12px;overflow:auto');
  m.onclick = (e) => { if (e.target === m) m.style.display = 'none'; };
  m.innerHTML = '<div id="brkBox" style="background:#e8e5df;border:1px solid #d3cfc6;border-radius:16px;width:100%;max-width:460px;padding:14px" dir="rtl"></div>';
  document.body.appendChild(m);
  const st = document.createElement('style');
  st.textContent = '#brokersReal .pv-card{background:#f1efe9;border:1px solid #d3cfc6;border-radius:12px;overflow:hidden;margin-bottom:12px}#brokersReal .pv-head{padding:10px 14px;font-size:11px;font-weight:900;color:#53606a;background:#e8e5df;border-bottom:1px solid #d3cfc6;display:flex;justify-content:space-between;align-items:center;gap:8px}#brokersReal .pv-btn{background:#25303b;color:#fff;border:0;border-radius:10px;padding:8px 12px;font-weight:900;font-size:11px;cursor:pointer}#brokersReal .pv-btn.pv-q{background:#f1efe9;color:#25303b;border:1px solid #d3cfc6}#brokersReal .pv-btn.pv-d{background:#fff;color:#9b2c2c;border:1px solid #d3cfc6}#brokersReal .pv-t{font-weight:900;font-size:12px;color:#25303b}#brokersReal .pv-sm{font-size:10px;color:#53606a;font-weight:600}#brokersReal input,#brokersReal textarea{width:100%;border:1px solid #d3cfc6;border-radius:10px;padding:9px;font-size:12px;background:#faf9f6;color:#25303b;outline:none}#brokersReal .pv-form{padding:12px 14px;display:grid;gap:8px}#brokersReal .pv-rowc{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 14px;border-bottom:1px solid #d3cfc6}#brokersReal .pv-rowc:last-child{border-bottom:0}#brokersReal .pv-wa{display:inline-block;padding:7px 12px;border-radius:10px;background:#25303b;color:#fff!important;font-weight:900;font-size:11px;text-decoration:none;white-space:nowrap}#brokersReal .pv-wa.off{background:#d3cfc6;color:#53606a!important;pointer-events:none}#brokersReal .pv-wa.done{background:#53606a}#brokersReal .pv-warn{background:#faf9f6;border:1px solid #d3cfc6;border-radius:10px;padding:8px 12px;font-size:10px;color:#53606a;font-weight:700;line-height:1.7;margin:10px 14px}#brokersReal .pv-chk{width:auto!important;margin-inline-end:8px}';
  document.head.appendChild(st);
  return m;
}

async function load() {
  loading = true; loadError = ''; render();
  try {
    const col = collection(db, 'brokers');
    let snap;
    if (seeAll()) snap = await getDocs(col);
    else if (isLeader() && window.currentUserTeamId) snap = await getDocs(query(col, where('teamId', '==', window.currentUserTeamId)));
    else snap = await getDocs(query(col, where('ownerUid', '==', uid())));
    list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    // a team leader also sees his own brokers
    if (isLeader() && window.currentUserTeamId) {
      try {
        const own = await getDocs(query(col, where('ownerUid', '==', uid())));
        own.docs.forEach(d => { if (!list.find(x => x.id === d.id)) list.push({ id: d.id, ...d.data() }); });
      } catch (e) { /* ignore */ }
    }
    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (e) {
    list = [];
    loadError = (e && e.code === 'permission-denied') ? 'السيرفر رفض قراءة الوسطاء (صلاحيات قاعدة البيانات لسه ما اتفعلتش).' : 'تعذر تحميل الوسطاء، حاول تاني.';
  }
  loading = false; render();
}

function filtered() {
  const s = q.trim().toLowerCase();
  const sd = digits(q);
  return list.filter(b => !s || String(b.name || '').toLowerCase().includes(s) || String(b.company || '').toLowerCase().includes(s) || String(b.ownerName || '').toLowerCase().includes(s) || (sd.length >= 3 && digits(b.phone).includes(sd)));
}

function formHtml(b) {
  return '<div class="pv-card"><div class="pv-head"><span>' + (b.id ? 'تعديل وسيط' : 'إضافة وسيط') + '</span></div><div class="pv-form">' +
    '<input id="brkName" placeholder="اسم الوسيط *" value="' + esc(b.name) + '">' +
    '<input id="brkPhone" dir="ltr" inputmode="tel" placeholder="رقم الموبايل *" value="' + esc(b.phone) + '">' +
    '<input id="brkCompany" placeholder="الشركة (اختياري)" value="' + esc(b.company) + '">' +
    '<textarea id="brkNote" rows="2" placeholder="ملاحظة (اختياري)">' + esc(b.note) + '</textarea>' +
    '<div style="display:flex;gap:8px"><button class="pv-btn" id="brkSave">حفظ</button><button class="pv-btn pv-q" id="brkCancel">إلغاء</button></div></div></div>';
}

function render() {
  const box = document.getElementById('brkBox');
  if (!box) return;
  let h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:15px;color:#25303b">الوسطاء</b><button class="pv-btn pv-q" id="brkClose">إغلاق</button></div>';
  if (editing !== null) {
    h += formHtml(editing === 'new' ? {} : (list.find(x => x.id === editing) || {}));
  } else {
    h += '<div class="pv-card"><div class="pv-head"><span>' + (seeAll() ? 'كل الوسطاء' : (isLeader() ? 'وسطاء فريقي' : 'وسطائي')) + ' (' + list.length + ')</span>' +
      '<span style="display:flex;gap:6px">' + (seeAll() ? '<button class="pv-btn pv-q" id="brkOffer">إرسال عرض</button>' : '') + (canAdd() ? '<button class="pv-btn" id="brkAdd">إضافة وسيط</button>' : '') + '</span></div>' +
      '<div style="padding:10px 14px;border-bottom:1px solid #d3cfc6"><input id="brkQ" dir="auto" placeholder="ابحث بالاسم أو رقم الموبايل" value="' + esc(q) + '"></div>';
    if (loading) h += '<div class="pv-warn">جاري التحميل...</div>';
    else if (loadError) h += '<div class="pv-warn">' + esc(loadError) + '</div>';
    else {
      const f = filtered();
      if (!f.length) h += '<div class="pv-warn">' + (list.length ? 'لا توجد نتائج.' : 'لا يوجد وسطاء حتى الآن.' + (canAdd() ? ' اضغط "إضافة وسيط".' : '')) + '</div>';
      f.forEach((b) => {
        h += '<div class="pv-rowc"><div style="flex:1;min-width:0"><div class="pv-t">' + esc(b.name) + '</div><div class="pv-sm">' + phoneLbl(b.phone) + '</div>' +
          (b.company ? '<div class="pv-sm">' + esc(b.company) + '</div>' : '') + (b.note ? '<div class="pv-sm">' + esc(b.note) + '</div>' : '') +
          ((seeAll() || isLeader()) && b.ownerName ? '<div class="pv-sm">السيلز المسؤول: <b>' + esc(b.ownerName) + '</b></div>' : '') +
          '<div style="display:flex;gap:6px;margin-top:6px">' + (canEdit(b) ? '<button class="pv-btn pv-q brkEd" data-id="' + esc(b.id) + '">تعديل</button>' : '') + (canDel(b) ? '<button class="pv-btn pv-d brkDel" data-id="' + esc(b.id) + '">حذف</button>' : '') + '</div></div>' + waBtn(b.phone, '') + '</div>';
      });
    }
    h += '</div><div id="brkOfferBox"></div>';
  }
  box.innerHTML = h;
  bind();
}

function bind() {
  const g = (i) => document.getElementById(i);
  if (g('brkClose')) g('brkClose').onclick = () => { g('brokersReal').style.display = 'none'; };
  if (g('brkAdd')) g('brkAdd').onclick = () => { editing = 'new'; render(); };
  if (g('brkCancel')) g('brkCancel').onclick = () => { editing = null; render(); };
  if (g('brkSave')) g('brkSave').onclick = save;
  if (g('brkOffer')) g('brkOffer').onclick = offerUi;
  if (g('brkQ')) g('brkQ').oninput = (e) => { q = e.target.value; const pos = e.target.selectionStart; render(); const n = g('brkQ'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) { } } };
  document.querySelectorAll('.brkEd').forEach(b => b.onclick = () => { editing = b.getAttribute('data-id'); render(); });
  document.querySelectorAll('.brkDel').forEach(b => b.onclick = () => del(b.getAttribute('data-id')));
}

async function save() {
  const name = document.getElementById('brkName').value.trim();
  const phone = document.getElementById('brkPhone').value.trim();
  const company = document.getElementById('brkCompany').value.trim();
  const note = document.getElementById('brkNote').value.trim();
  if (!name) return toast('اكتب اسم الوسيط', 'error');
  if (!normPhone(phone)) return toast('رقم الموبايل غير صالح (مثال 01001234567)', 'error');
  const n = normPhone(phone);
  if (list.find(x => x.id !== editing && normPhone(x.phone) === n)) return toast('الرقم ده مسجل قبل كده', 'error');
  const btn = document.getElementById('brkSave'); if (btn) btn.disabled = true;
  try {
    if (editing === 'new') {
      if (!canAdd()) return toast('لا تملك صلاحية إضافة وسيط', 'error');
      await addDoc(collection(db, 'brokers'), { name, phone, company, note, ownerUid: uid(), ownerName: window.currentAgentName || (auth.currentUser && auth.currentUser.email) || '', teamId: window.currentUserTeamId || '', createdAt: Date.now() });
      toast('تمت إضافة الوسيط');
    } else {
      const b = list.find(x => x.id === editing);
      if (!b || !canEdit(b)) return toast('لا تملك صلاحية تعديل هذا الوسيط', 'error');
      await updateDoc(doc(db, 'brokers', editing), { name, phone, company, note, updatedAt: Date.now() });
      toast('تم حفظ التعديل');
    }
    editing = null; await load();
  } catch (e) {
    if (btn) btn.disabled = false;
    toast((e && e.code === 'permission-denied') ? 'السيرفر رفض الحفظ (صلاحيات قاعدة البيانات)' : 'تعذر الحفظ، حاول تاني', 'error');
  }
}

async function del(id) {
  const b = list.find(x => x.id === id);
  if (!b || !canDel(b)) return toast('لا تملك صلاحية الحذف', 'error');
  if (!confirm('حذف الوسيط "' + b.name + '"؟')) return;
  try { await deleteDoc(doc(db, 'brokers', id)); toast('تم حذف الوسيط'); await load(); }
  catch (e) { toast((e && e.code === 'permission-denied') ? 'السيرفر رفض الحذف (صلاحيات قاعدة البيانات)' : 'تعذر الحذف', 'error'); }
}

function offerUi() {
  if (!seeAll()) return;
  const box = document.getElementById('brkOfferBox');
  box.innerHTML = '<div class="pv-card"><div class="pv-head"><span>عرض للوسطاء</span></div><div class="pv-form"><textarea id="brkOfferTxt" rows="4" placeholder="اكتب العرض هنا"></textarea>' +
    '<label style="font-size:11px;font-weight:800"><input type="checkbox" class="pv-chk" id="brkSelAll">تحديد كل الوسطاء</label>' +
    list.map((b, i) => '<label class="pv-rowc" style="padding:6px 0;cursor:pointer"><span><input type="checkbox" class="pv-chk brkSel" data-i="' + i + '">' + esc(b.name) + '</span><span class="pv-sm">' + phoneLbl(b.phone) + '</span></label>').join('') +
    '<button class="pv-btn" id="brkBuild">تجهيز قائمة الإرسال</button><div id="brkSend"></div></div></div>';
  document.getElementById('brkSelAll').onchange = (e) => document.querySelectorAll('.brkSel').forEach(c => c.checked = e.target.checked);
  document.getElementById('brkBuild').onclick = () => {
    const t = document.getElementById('brkOfferTxt').value.trim();
    if (!t) return toast('اكتب نص العرض', 'error');
    let h = '<div class="pv-warn">واتساب يفتح محادثة واحدة في كل مرة. اضغط زر كل وسيط والنص جاهز، ثم اضغط إرسال في واتساب.</div>', n = 0;
    document.querySelectorAll('.brkSel').forEach(c => { if (c.checked) { const b = list[+c.getAttribute('data-i')]; n++; h += '<div class="pv-rowc"><div><div class="pv-t">' + esc(b.name) + '</div><div class="pv-sm">' + phoneLbl(b.phone) + '</div></div>' + waBtn(b.phone, t) + '</div>'; } });
    document.getElementById('brkSend').innerHTML = n ? h : '<div class="pv-warn">اختر وسيطاً واحداً على الأقل.</div>';
  };
}

window.openBrokersPreview = function () {
  const m = ensureModal();
  q = ''; editing = null;
  m.style.display = 'flex';
  load();
};
