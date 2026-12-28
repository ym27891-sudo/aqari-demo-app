
// Operations > Commissions tab (edit copy). Layout = the chosen s10 drawing. Display and explicit saves only. No automatic writes.
import { load, compute, saveDefaults, saveOverride, state, onChange, overrideFor, ensureYear, yearStatus } from './commission_effective.js';
const C = globalThis.CommissionCore;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (Number(n) || 0).toLocaleString('en-US');
/* رسالة تأكيد عائمة: بتظهر فوق أي حتة في الصفحة (الجدول طويل، والرسالة اللي فوق الصفحة مش بتتشاف وانت تحت). */
function toast(msg, bad) {
  try {
    var old = document.getElementById('cmToast'); if (old) old.remove();
    var t = document.createElement('div');
    t.id = 'cmToast'; t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99999;padding:12px 22px;border-radius:14px;font-weight:800;font-size:14px;box-shadow:0 8px 24px rgba(15,23,42,.25);color:#fff;background:' + (bad ? '#9A3B2E' : '#2F7D57') + ';max-width:92vw;text-align:center';
    document.body.appendChild(t);
    setTimeout(function () { if (t && t.parentNode) t.remove(); }, bad ? 6500 : 4200);
  } catch (e) {}
}
const SRC = { personal: 'ديركت السيلز (مجهود شخصي)', company: 'عميل الشركة', indirect: 'بروكر خارجي', board: 'مجلس إدارة', target_only: 'تارجت فقط' };
// display label of a sale's type; for company clients also the recorded lead source (existing fields companyLeadType / companyCampaignName), only when present. Display only.
const srcLabel = (p) => { let s = SRC[p.commissionSource] || ''; if (p.commissionSource === 'company') { const l = String(p.companyLeadType || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim(), c = String(p.companyCampaignName || '').trim(); if (l) s += ' · ' + l; if (c) s += ' · ' + c; } return s; };
const MODE = { perMillion: 'لكل مليون', fixed: 'مبلغ ثابت' };
const COLS = [['indirect', 'بروكر خارجي (غير مباشر)'], ['company', 'عميل الشركة'], ['personal', 'ديركت السيلز (مجهود شخصي)']];
const MGMT = ['salesmgr', 'opsmgr', 'admin', 'hr'];
const ui = { roster: {}, year: new Date().getFullYear(), months: new Set(), q: '', sel: new Set(), cur: null, view: 'list', picker: false, price: 1000000, draft: null, msg: '', msgBad: false, printHtml: '' };
const soldDate = (p) => String(p.statusDate || p.date || p.saleDate || '').slice(0, 10);
/* بوابة البيعة في تبويب العمولات: نفس بوابة تقرير العمولات في المالية (finance_app.js) وكشف حساب الموظف —
   مبيعة مرحّلة القيد أو مبيعة ليها تاريخ بيع. القيد مش شرط (قرار ١٠ ديسمبر). قبل كده كان الشرط salePostedAt
   لوحده، ومفيش أي مكان في التطبيق بيكتب salePostedAt غير ترحيل القيد في الدفاتر، فالتبويب كان بيفضل فاضي. */
const soldGate = (p) => !!(p.salePostedAt || p.statusDate || p.saleDate || p.contractDate || p.priceAtSale);
const props = () => (typeof globalThis.__opsGetProps === 'function' ? globalThis.__opsGetProps() : []).filter((p) => p.status === 'تم البيع' && soldGate(p) && p.commissionSource !== 'board'); // board-owned sales (exact commissionSource 'board') are hidden from this commission tab, list, selection and printing only. Target-only and every other type stay. Nothing is deleted or changed in the sales data.
const isCalc = (p) => !!(p.commissionSource && soldDate(p));
const canEditBrokerAll = () => !!globalThis.__opsBrokerEditAll;
const latest = () => { const v = state().versions; return v[v.length - 1]; };
const salePrice = (p) => Number(p.priceAtSale) || Number(p.price) || 0;
// بنود اتصرفت من الإدارة المالية (commissionLines على البيعة): عرض للقراءة فقط عشان أي تعديل مبلغ أو اسم في المالية يظهر هنا
const finPaidBlock = (p) => { const L = p && p.commissionLines && typeof p.commissionLines === 'object' ? p.commissionLines : null; const ks = L ? Object.keys(L) : []; if (!ks.length) return '';
  return `<div class="mini" style="margin-top:6px"><b>المصروف من الإدارة المالية:</b> ${ks.map((k) => { const x = L[k] || {}; return esc(x.person || '-') + ' (' + esc(x.role || '') + ') ' + fmt(Math.round(Number(x.amount) || 0)) + ' ج ' + esc(x.date || ''); }).join(' | ')}</div>`; };
const finAdvBlock = (p) => { const A = p && p.commissionAdvances && typeof p.commissionAdvances === 'object' ? p.commissionAdvances : null; const ks = A ? Object.keys(A).filter((k) => A[k] && Array.isArray(A[k].payments) && A[k].payments.length) : []; if (!ks.length) return '';
  return `<div class="mini" style="margin-top:6px"><b>السلف والدفعات (من الإدارة المالية، للقراءة فقط):</b><table class="ops-table" style="margin-top:4px"><thead><tr><th>المستلم</th><th>الوظيفة</th><th>إجمالي العمولة</th><th>المصروف</th><th>المتبقي</th><th>الدفعات</th></tr></thead><tbody>${ks.map((k) => { const a = A[k]; const paid = Math.round(a.payments.reduce((s, x) => s + (Number(x.amount) || 0), 0) * 100) / 100; const tot = Number(a.total) || 0; return '<tr><td>' + esc(a.person || '-') + '</td><td>' + esc(a.role || '') + '</td><td>' + fmt(Math.round(tot)) + ' ج</td><td>' + fmt(Math.round(paid)) + ' ج</td><td>' + fmt(Math.max(0, Math.round(tot - paid))) + ' ج</td><td>' + a.payments.map((x) => esc(x.date || '') + ': ' + fmt(Math.round(Number(x.amount) || 0)) + (x.note ? ' (' + esc(x.note) + ')' : '')).join(' | ') + '</td></tr>'; }).join('')}</tbody></table></div>`; };
// المصروف لكل مستفيد على البيعة (سلف/دفعات + بنود اتصرفت كاملة) للإكسيل
const advPaidFor = (p, name, amount) => { const nm = String(name || '').trim(); if (!nm) return 0; let paid = 0; const A = p && p.commissionAdvances && typeof p.commissionAdvances === 'object' ? p.commissionAdvances : {}; const L = p && p.commissionLines && typeof p.commissionLines === 'object' ? p.commissionLines : {};
  Object.keys(A).forEach((k) => { const a = A[k]; if (a && String(a.person || '').trim() === nm && Array.isArray(a.payments)) paid += a.payments.reduce((s, x) => s + (Number(x.amount) || 0), 0); });
  Object.keys(L).forEach((k) => { const l = L[k]; if (l && String(l.person || '').trim() === nm && !(A[k] && Array.isArray(A[k].payments))) paid += Number(l.amount) || 0; });
  return Math.min(Math.round(paid), Math.round(Number(amount) || 0)); };
const uinfoLine = (p, d, priceNum) => 'اسم العميل: <b>' + esc(p.buyerName || '—') + '</b> · تاريخ التعاقد: <b>' + esc(d || soldDate(p) || '—') + '</b> · اسم المشروع: <b>' + esc(p.area || '—') + '</b> · كود الوحدة: <b>' + esc(p.code || '—') + '</b> · مساحة الوحدة: <b>' + esc(String(p.size || '—')) + '</b> · إجمالي سعر البيع: <b>' + fmt(Number(priceNum) || salePrice(p)) + '</b> ج';
const specAmt = (s, price) => !s ? 0 : s.mode === 'fixed' ? Math.round(Number(s.value) || 0) : Math.round(price / 1e6 * (Number(s.value) || 0));
const specPct = (s, price) => !s ? '' : s.mode === 'perMillion' ? +(Number(s.value) / 10000).toFixed(4) : '';

function css() {
  if ($('cmStyle')) return; const s = document.createElement('style'); s.id = 'cmStyle';
  s.textContent = `#opsTab_commissions{font-family:Tahoma,Arial,sans-serif;color:#25303b}
#opsTab_commissions .cm-card{background:#f1efe9;border-radius:14px;padding:18px 20px}
#opsTab_commissions .cm-note{background:#efe6cc;color:#6b5a22;border-radius:9px;padding:9px 13px;font-size:12px;line-height:1.8;margin-bottom:10px}
#opsTab_commissions .cm-bad{background:#f1dedb;color:#7a2f27}
#opsTab_commissions .cm-btn{display:inline-block;padding:6px 13px;border-radius:9px;background:none;color:#3d4a56;border:1px solid #a9a79f;font-size:12.5px;cursor:pointer}
#opsTab_commissions .cm-btn.pri{background:#4f6f8f;color:#fff;border-color:#4f6f8f}#opsTab_commissions .cm-btn[disabled]{opacity:.45;cursor:default}
#opsTab_commissions .ch{display:inline-block;padding:5px 11px;border-radius:18px;background:#e8e5df;color:#3d4a56;font-size:12.5px;border:1px solid #cfcbc2;cursor:pointer}#opsTab_commissions .ch.on{background:#4f6f8f;color:#fff;border-color:#4f6f8f}
#opsTab_commissions .selbar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:#dbe4ee;border-radius:12px;padding:10px 14px;margin:8px 0}#opsTab_commissions .pk td.cd,#opsTab_commissions .pk td.tm,#opsTab_commissions .pk td.cm2{text-align:right}
#opsTab_commissions .pick{max-height:560px;overflow:auto;border-radius:10px;margin-top:8px;background:#f1efe9}#opsTab_commissions .pk{margin:0}#opsTab_commissions .pk th{position:sticky;top:0;background:#e8e5df;font-size:14px;padding:11px 10px;font-weight:700}#opsTab_commissions .pk td{background:transparent;font-size:14px;padding:13px 10px;border-bottom:1px solid #d3cfc6;vertical-align:middle}#opsTab_commissions .pk td.cd b{font-size:inherit;font-weight:inherit}#opsTab_commissions .sinfo{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;background:#f1efe9;border-radius:10px;padding:12px 14px;margin:8px 0}#opsTab_commissions .sinfo .si{display:flex;flex-direction:column;gap:3px;text-align:right}#opsTab_commissions .sinfo .si b{font-size:14px;font-weight:600}#opsTab_commissions .pk input[type=checkbox]{accent-color:#4f6f8f;width:17px;height:17px}#opsTab_commissions .pk .tag{font-size:12px;padding:3px 12px}#opsTab_commissions .pk .cm-btn{padding:8px 14px;border-radius:9px;font-size:13px}#opsTab_commissions .pk tr:hover td{background:#eeebe4}#opsTab_commissions .pk tr.cur td{background:#dbe4ee}
#opsTab_commissions .chip2{display:inline-block;background:#dbe4ee;border-radius:16px;padding:4px 11px;font-size:12.5px;margin-left:6px;cursor:pointer}#opsTab_commissions .chip2.cur{background:#4f6f8f;color:#fff}
#opsTab_commissions .fl{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin-bottom:11px}
#opsTab_commissions input[type=text],#opsTab_commissions input[type=number],#opsTab_commissions select{border:1px solid #a9a79f;background:#faf9f6;border-radius:8px;padding:4px 8px;font-size:13px;color:#25303b}
#opsTab_commissions .basis{display:flex;align-items:center;gap:10px;background:#e8e5df;border-radius:10px;padding:9px 13px;margin-bottom:11px;font-size:13px;flex-wrap:wrap}
#opsTab_commissions table.cm{width:100%;border-collapse:collapse;font-size:13px}
#opsTab_commissions table.cm th{background:#e8e5df;color:#3d4a56;padding:8px;font-weight:700;border-bottom:1px solid #d3cfc6}
#opsTab_commissions table.cm td{padding:6px 7px;border-bottom:1px solid #d3cfc6;text-align:center;vertical-align:middle}
#opsTab_commissions table.cm td.n{text-align:right;font-weight:700;width:230px}#opsTab_commissions td.n small{color:#53606a;font-weight:400;font-size:11px;margin-right:5px}
#opsTab_commissions tr.sec td{background:#e2dfd8;color:#3d5a78;font-weight:700;text-align:right;font-size:12px;padding:5px 10px}
#opsTab_commissions .cmwrap:not(.showall) .cmh{display:none}#opsTab_commissions .grp{border-right:1px solid #d3cfc6}#opsTab_commissions .act{border-top:3px solid #4f6f8f}
#opsTab_commissions .dim{opacity:.55}#opsTab_commissions .ovc{background:#efe6cc !important}
#opsTab_commissions table.cm tr:not(.open) .nt,#opsTab_commissions table.cm tr:not(.open) .dtx,#opsTab_commissions table.cm tr:not(.open) .msel{display:none !important}
#opsTab_commissions table.cm{font-size:14px}#opsTab_commissions table.cm th{padding:9px 8px;font-size:14px}#opsTab_commissions table.cm th.grp+th,#opsTab_commissions table.cm tr+tr th{font-size:12px;font-weight:600}
#opsTab_commissions table.cm td{padding:7px 8px}#opsTab_commissions table.cm td.n{width:190px}
#opsTab_commissions table.cm td.n input[type=text],#opsTab_commissions table.cm input[data-r-title],#opsTab_commissions table.cm input[data-d-title]{border:1px solid transparent !important;background:transparent !important;font-weight:700;font-size:14px;padding:2px 4px}
#opsTab_commissions table.cm td.n input[type=text]:hover,#opsTab_commissions table.cm td.n input[type=text]:focus,#opsTab_commissions table.cm input[data-r-title]:hover,#opsTab_commissions table.cm input[data-d-title]:hover{border-color:#a9a79f !important;background:#faf9f6 !important}
#opsTab_commissions table.cm td:nth-child(2) input{text-align:center;font-weight:400 !important}
#opsTab_commissions table.cm td.val{white-space:nowrap}#opsTab_commissions table.cm td.n input[type=text]{width:62% !important}#opsTab_commissions table.cm td.n label.mini{white-space:nowrap}#opsTab_commissions .pick{margin-bottom:8px}#opsTab_commissions .cmwrap{overflow-x:auto;-webkit-overflow-scrolling:touch}
#opsTab_commissions .dtgl{display:inline-block;font-size:11px;color:#53606a;cursor:pointer;margin-right:8px;text-decoration:underline;font-weight:400}
#opsTab_commissions .val{font-weight:800;color:#25303b;font-size:15px}#opsTab_commissions .val small{font-weight:400;color:#53606a;font-size:11px}
#opsTab_commissions .fixbox{display:inline-flex;align-items:center;gap:5px;font-size:11px;font-weight:700;color:#2f5b87;margin-top:4px;white-space:nowrap;cursor:pointer}
#opsTab_commissions .fixbox input{accent-color:#4f6f8f;width:15px;height:15px;cursor:pointer}
#opsTab_commissions .in{display:inline-block;width:88px;text-align:center;background:#e8e5df !important;border:1px solid #a9a79f !important;border-radius:8px !important;padding:5px 8px !important;color:#25303b;font-weight:700;font-size:15px !important}#opsTab_commissions td:nth-child(3) .in,#opsTab_commissions th.first{border-color:#4f7396 !important}
#opsTab_commissions .vin{width:74px;text-align:center;background:transparent !important;border:1px solid transparent !important;border-radius:8px !important;font-weight:800;font-size:15px !important}#opsTab_commissions .vin:hover{border-color:#a9a79f !important;background:#faf9f6 !important}#opsTab_commissions .vin:focus{border-color:#4f7396 !important;background:#fff !important}#opsTab_commissions .dim{opacity:.55}
#opsTab_commissions .msel{font-size:10px !important;color:#7a8794;border:none !important;background:transparent !important;padding:0 !important}#opsTab_commissions .plain{font-weight:700;font-size:15px}
#opsTab_commissions .tag{display:inline-block;font-size:11px;padding:1px 8px;border-radius:20px;background:#d9d5cc;color:#3d4a56;margin:1px}#opsTab_commissions .tag.w{background:#efe6cc;color:#6b5a22}
#opsTab_commissions .bar2{background:#dbe4ee;border-radius:10px;padding:10px 14px;margin:12px 0;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px}
#opsTab_commissions .mini{font-size:11px;color:#53606a}#opsTab_commissions .nt{width:100%;margin-top:3px;font-size:11px}
#opsTab_commissions .cm-tag{display:inline-block;background:#e8e5df;border-radius:6px;padding:0 6px;font-size:10px;font-weight:800;margin:1px}
#opsTab_commissions .ops-table{border-collapse:collapse;width:100%}#opsTab_commissions .ops-table th,#opsTab_commissions .ops-table td{border:1px solid #d3cfc6;padding:4px 6px;text-align:center;font-size:12px;background:#f4f2ed}#opsTab_commissions .ops-table td.uinfo{background:#faf9f6;border-top:1px dashed #c9c4b8;padding:3px 8px;font-size:11px;color:#5a564d;text-align:right}`;
  document.head.appendChild(s);
}

function salesList() {
  const q = ui.q.trim().toLowerCase();
  return props().filter(isCalc).filter((p) => {
    const d = soldDate(p); if (ui.months.size) { const [y, m] = d.split('-').map(Number); if (y !== ui.year || !ui.months.has(m)) return false; } else if (Number(d.slice(0, 4)) !== ui.year) return false;
    if (!q) return true;
    const r = compute(p);
    return [p.code, p.salesName, ...r.rows.map((x) => x.name + ' ' + x.title)].join(' ').toLowerCase().includes(q);
  }).sort((a, b) => soldDate(b).localeCompare(soldDate(a)));
}
const dateLabel = (p) => { const d = soldDate(p); return d.length === 7 ? esc(d) + ' <span class="cm-tag">شهر فقط</span>' : esc(d); };
function basisLabel(p, r) {
  const t = [];
  if (overrideFor(p)) t.push('معدّلة لهذه البيعة'); else if (r.frozen) t.push('محفوظة وقت البيع'); else if (r.versionFrom) t.push('جدول محدّث'); else t.push('الجدول الأساسي');
  if (r.flags.includes('TL_TWO_TEAMS_UNALLOCATED')) t.push('عمولة التيم غير موزّعة بين التيمين (أكتر من سيلزين، مفيش قاعدة معتمدة)');
  if (r.flags.includes('ORDER_UNCERTAIN')) t.push('ترتيب التاريخ غير مؤكد، القيمة المحفوظة ثابتة');
  if (r.flags.includes('BROKER_ON_NON_INDIRECT')) t.push('عمولة بروكر محفوظة على بيعة غير مباشرة');
  return t.map((x) => `<span class="cm-tag">${esc(x)}</span>`).join('');
}

function totals(sel) {
  const t = { sales: {}, tl: {}, staff: {}, broker: 0, total: 0, n: sel.length };
  sel.forEach((p) => { const r = compute(p);
    r.allocation.forEach((a) => { t.sales[a.name || 'سيلز'] = (t.sales[a.name || 'سيلز'] || 0) + a.amount; });
    tlPartsOf(p, r).forEach((a) => { t.tl[a.team || 'بدون تيم'] = (t.tl[a.team || 'بدون تيم'] || 0) + a.amount; });
    r.rows.forEach((x) => { if (x.id !== 'sales' && x.id !== 'tl') { const k = x.name + ' (' + x.title + ')'; t.staff[k] = (t.staff[k] || 0) + x.amount; } });
    t.broker += r.broker; t.total += r.total; });
  return t;
}
const kv = (o) => Object.keys(o).sort((a, b) => o[b] - o[a]).map((k) => `<tr><td>${esc(k)}</td><td class="eng-num">${fmt(o[k])}</td></tr>`).join('') || '<tr><td colspan=2>-</td></tr>';

function setMsg(m, bad) { ui.msg = m; ui.msgBad = !!bad; toast(m, bad); render(); }
const curSale = () => props().find((x) => x.id === ui.cur) || null;
let noPreTick = false; // print copy must keep showing unconfirmed as unconfirmed
function templateRoster(p) {
  const c = p.commissionSource === 'personal' ? 'personal' : p.commissionSource === 'indirect' ? 'indirect' : 'company';
  return latest().rows.filter((x) => x.role !== 'sales' && x.role !== 'tl').map((x) => ({ id: x.id, name: x.name, title: x.title, note: '', active: !noPreTick, suggested: true, spec: JSON.parse(JSON.stringify(x[c])) }));
}
// باقي الفريق المحسوب مبدئيًا لبيعة لسه ما اتحفظش لها مستفيدين: نفس طريقة الإدارة المالية بالظبط (عرض فقط، لا يكتب أي بيانات)
function staffAmt(p) {
  try {
    const r = compute(p);
    if (!r) return 0;
    let s = 0;
    (r.rows || []).forEach((x) => { if (x.id !== 'sales' && x.id !== 'tl') s += Number(x.amount) || 0; });
    if (p.commissionSource !== 'indirect') s += Number(r.broker) || 0;
    if (r.rosterSource === 'unassigned' && globalThis.CommissionCore) {
      const col = p.commissionSource === 'personal' ? 'personal' : p.commissionSource === 'indirect' ? 'indirect' : 'company';
      const pr = Number(salePrice(p)) || 0;
      (latest().rows || []).forEach((x) => { if (x.role === 'sales' || x.role === 'tl' || !x.active || !String(x.name || '').trim()) return; s += Number(globalThis.CommissionCore.amountFor(x[col], pr)) || 0; });
    }
    return Math.round(s);
  } catch (e) { return 0; }
}
const rosterProj = (rows) => JSON.stringify((rows || []).map((e) => [e.id, e.name, e.title || '', e.note || '', !!e.active, e.spec || null]));
function seedRoster(p, r, ov) {
  if (ui.roster[p.id]) return ui.roster[p.id].rows;
  let rows;
  if (ov.roster) rows = JSON.parse(JSON.stringify(ov.roster.rows || []));
  else if (r.rosterSource === 'version') rows = r.rows.filter((x) => x.id !== 'sales' && x.id !== 'tl').map((x) => ({ id: x.id, name: x.name, title: x.title, note: x.note || '', active: true, spec: JSON.parse(JSON.stringify((latest().rows.find((y) => y.id === x.id) || {})[p.commissionSource === 'personal' ? 'personal' : p.commissionSource === 'indirect' ? 'indirect' : 'company'] || null)) }));
  else rows = templateRoster(p);
  ui.roster[p.id] = { rows, seeded: true };
  if (!ov.roster && r.rosterSource !== 'version') ui.roster[p.id].def = rosterProj(rows); // untouched default (pre-ticked), not a user edit
  return rows;
}
// one pair of cells (% and EGP at the displayed price). active = editable
function pair(k, spec, price, active, edited, extra) {
  const amt = specAmt(spec, price), pc = specPct(spec, price);
  if (!active) return `<td class="grp dim">${spec ? (pc === '' ? '—' : '<span class="plain">' + pc + '%</span>') : '—'}</td><td class="val dim">${spec ? '<b>' + fmt(amt) + '</b> <small>ج</small>' : '—'}</td>`;
  const pm = !spec || spec.mode === 'perMillion';
  return `<td class="grp"><input type="text" inputmode="decimal" class="in ${edited ? 'ovc' : ''}" data-pp="${esc(k)}" value="${pc === '' ? '' : pc + '%'}" ${pm ? '' : 'disabled'}><br><label class="mini fixbox" title="مبلغ ثابت مش نسبة: المبلغ اللي في خانة الجنيه يفضل ثابت على أي بيعة الشخص ده فيها، مهما كان سعر البيع"><input type="checkbox" data-mf="${esc(k)}" ${pm ? '' : 'checked'}> مبلغ ثابت مش نسبة</label><select data-md="${esc(k)}" class="msel" style="display:none"><option value="perMillion" ${pm ? 'selected' : ''}>${MODE.perMillion}</option><option value="fixed" ${pm ? '' : 'selected'}>${MODE.fixed}</option></select></td>
<td class="val"><input type="text" inputmode="decimal" class="vin ${edited ? 'ovc' : ''}" data-pv="${esc(k)}" value="${spec ? fmt(amt) : ''}" ${extra || ''}> <small>ج</small></td>`;
}
const num0 = (s) => Number(String(s == null ? '' : s).replace(/[^0-9.\-]/g, '')) || 0;
function readCell(scope, k, orig, price) {
  const pv = scope.querySelector(`[data-pv="${k}"]`); if (!pv) return { spec: orig || null, edited: false };
  if (pv.dataset.edited !== '1') return { spec: orig ? { mode: orig.mode, value: orig.value } : null, edited: false };
  const mode = scope.querySelector(`[data-md="${k}"]`).value; const pc = scope.querySelector(`[data-pp="${k}"]`);
  let value;
  if (mode === 'fixed') value = num0(pv.value);
  else value = pv.dataset.basis === 'pct' ? Math.round(num0(pc.value) * 10000 * 1000) / 1000 : Math.round(num0(pv.value) * 1e6 / (price || 1) * 1000) / 1000;
  return { spec: { mode, value }, edited: true };
}
const srcCol = (p) => (p.commissionSource === 'personal' ? 'personal' : p.commissionSource === 'indirect' ? 'indirect' : 'company');
function tableHead(activeCol) {
  return `<tr><th rowspan="2">المستلم</th><th rowspan="2">الوظيفة</th>${COLS.map(([c, l]) => `<th colspan="2" class="grp ${c === activeCol ? 'act' : ''}" style="${c === 'indirect' ? 'color:#2f5b87' : ''}">${l}${activeCol ? (c === activeCol ? '<br><span class="tag w">نوع البيعة دي: القيمة المحفوظة الفعلية</span>' : '<br><span class="tag">افتراضي للمقارنة فقط، لا يُصرف</span>') : ''}</th>`).join('')}</tr>
<tr>${COLS.map(() => '<th class="grp" style="font-size:11px">النسبة %</th><th style="font-size:11px">القيمة (جنيه)</th>').join('')}</tr>`;
}
const sec = (x) => `<tr class="sec"><td colspan="8">${x}</td></tr>`;

// ---------- sale mode ----------
// Team shown when the sale has no stored team: the salesperson's current account team (same rule the administrative report and the operations team filter already use for older sales). Display only.
const acctTeam = (n) => { try { return typeof globalThis.__opsTeamOfAgent === 'function' ? String(globalThis.__opsTeamOfAgent(n) || '').trim() : ''; } catch (e) { return ''; } };
const acctTeams = (p) => { const names = String(p.salesName || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map((n) => n.trim()).filter(Boolean); const out = []; names.forEach((n) => { const t = acctTeam(n); if (t && t !== 'بدون تيم' && !out.includes(t)) out.push(t); }); return out; };
function tlPartsOf(p, r) {
  return ((r.tlAllocation && r.tlAllocation.parts) || []).map((a) => {
    if (a && a.team) return a;
    const fb = acctTeams(p); if (!fb.length) return a;
    return Object.assign({}, a, { team: fb.join(' + '), fb: true, unallocated: fb.length > 1 ? true : a.unallocated });
  });
}
const FBNOTE = '<div class="mini">حسب تيم السيلز الحالي (غير مسجل في البيعة)</div>';
// Recipient names come from the sale itself (stored names). Nothing is taken from the current roster. The role stays in its own column.
function recipientNames(id, label, r, p) {
  const unk = '<b>غير مسجل في البيعة</b>';
  if (id === 'sales') {
    const al = (r.allocation || []).filter((a) => a && a.name);
    return al.length ? '<b>' + al.map((a) => esc(a.name)).join(' + ') + '</b>' : unk;
  }
  const tn = tlPartsOf(p, r).filter((a) => a && a.team);
  if (!tn.length) return `${unk}<div class="mini">اسم الليدر غير مسجل في البيعة</div>`;
  return '<b>' + tn.map((a) => esc(a.team)).join(' + ') + '</b>' + (tn.some((a) => a.fb) ? FBNOTE : '') + (tn.some((a) => a.unallocated) ? '<div class="mini">غير موزّع بين التيمين</div>' : '');
}
// read-only breakdown rows under the core row: one per person (or per team lead), share % and amount from the same split the totals use
function splitRows(id, r, ac, p) {
  const parts = id === 'sales' ? (r.allocation || []).filter((a) => a && a.name).map((a) => ({ n: a.name, amount: a.amount, role: 'سيلز' }))
    : tlPartsOf(p, r).filter((a) => a && a.team && !a.unallocated).map((a) => ({ n: a.team, amount: a.amount, role: 'تيم ليدر', tl: true }));
  if (parts.length < 2) return '';
  const tot = parts.reduce((s, x) => s + (Number(x.amount) || 0), 0);
  return parts.map((x) => `<tr class="cm-split" data-split="${id}"><td class="n" style="padding-right:22px">↳ <b>${esc(x.n)}</b></td><td>${x.role}</td>${COLS.map(([c]) => c === ac ? `<td class="grp">${tot ? Math.round(x.amount / tot * 10000) / 100 : 0}%</td><td>${fmt(x.amount)}</td>` : '<td class="grp dim">—</td><td class="dim">—</td>').join('')}</tr>`).join('');
}
// marks the two scenario columns that do not apply to this sale's type (class cmh). Cells stay in the page (inputs untouched); CSS hides them unless the comparison toggle is on, print removes them.
function markOther(html, ac) {
  const box = document.createElement('div'); box.innerHTML = html; const k = { indirect: 0, company: 1, personal: 2 }[ac]; const t = box.querySelector('table.cm'); if (!t || k === undefined) return html;
  [...t.querySelectorAll('tr')].forEach((tr, i) => { const c = [...tr.children]; if (c.length === 1) return;
    if (i === 0) c.slice(2).forEach((x, j) => { if (j !== k) x.classList.add('cmh'); });
    else if (c.length === 6) c.forEach((x, j) => { if (Math.floor(j / 2) !== k) x.classList.add('cmh'); });
    else if (c.length === 8) c.slice(2).forEach((x, j) => { if (Math.floor(j / 2) !== k) x.classList.add('cmh'); }); });
  return box.innerHTML;
}
function saleTable(p) { return markOther(saleTableRaw(p), srcCol(p)); }
function saleTableRaw(p) {
  const r = compute(p); const ov = overrideFor(p) || {}; const rowsOv = ov.rows || {}; const price = salePrice(p); const ac = srcCol(p); const ver = latest();
  const roster = seedRoster(p, r, ov);
  const tplRow = (id) => ver.rows.find((x) => x.id === id) || {};
  const coreRow = (id, label, ident) => { const x = r.rows.find((y) => y.id === id); const o = rowsOv[id]; const excluded = o === null; const amount = x ? x.amount : 0;
    const spec = o || (x ? { mode: 'perMillion', value: price ? Math.round(amount * 1e6 / price * 1000) / 1000 : 0 } : null); const t = tplRow(id);
    const pay = ((ov.payout || {})[id] || {}).name || ''; const note = (ov.notes || {})[id] !== undefined ? ov.notes[id] : (x ? x.note : '');
    return `<tr data-core="${id}"><td class="n">${recipientNames(id, label, r, p)} <small>من البيعة</small><div class="mini dtx">حساب التقرير (لا يتغير): ${esc(ident || '-')}</div><input type="text" class="dtx" data-ov-payout="${id}" value="${esc(pay)}" placeholder="اسم الصرف (اختياري)" style="width:150px"><input class="nt" type="text" data-ov-note="${id}" value="${esc(note)}" placeholder="ملاحظة (تكتبها أنت)"><label class="mini dtx"><input type="checkbox" data-ov-rm="${id}" ${excluded ? 'checked' : ''}> بدون هذا المستفيد في هذه البيعة</label></td>
<td>${esc(t.title || label)}<br><span class="tag dtx">من الحساب</span></td>${COLS.map(([c]) => pair(id + '|' + c, c === ac ? spec : t[c], price, c === ac && !excluded, !!o)).join('')}</tr>`; };
  const rosterRow = (e, i) => { const orig = e.spec; const edited = !!e.spec && false;
    return `<tr data-ri="${i}"><td class="n"><input type="text" data-r-name="${i}" value="${esc(e.name)}" style="width:130px">${e.suggested ? (e.active ? ' <span class="tag w">مقترح، معلّم مبدئيًا ولم يُحفظ</span>' : ' <span class="tag w">مقترح، غير مؤكد</span>') : ''}<input class="nt" type="text" data-r-note="${i}" value="${esc(e.note || '')}" placeholder="ملاحظة (تكتبها أنت)"><label class="mini"><input type="checkbox" data-r-active="${i}" ${e.active === false ? '' : 'checked'}> كان موجود وقت البيع</label> <button class="cm-btn dtx" data-r-del="${i}" style="padding:0 8px;font-size:11px">حذف</button></td>
<td><input type="text" data-r-title="${i}" value="${esc(e.title)}" style="width:110px"></td>${COLS.map(([c]) => c === ac ? pair('r' + i + '|' + c, e.spec, price, true, false) : pair('r' + i + '|' + c, (ver.rows.find((y) => y.id === e.id) || {})[c] || null, price, false)).join('')}</tr>`; };
  const group = (ids) => roster.map((e, i) => [e, i]).filter(([e]) => ids(e)).map(([e, i]) => rosterRow(e, i)).join('');
  const isMg = (e) => MGMT.includes(e.id); const brk = ov.broker || {}; const brokerBox = p.commissionSource === 'indirect';
  const bRow = (k, label) => { const spec = (brk.type === k && brk.spec) ? brk.spec : ver.brokers[k];
    return `<tr><td class="n">${label} <small>بروكر</small>${brokerBox ? `<label class="mini"><input type="radio" name="cmBrk" value="${k}" ${brk.type === k ? 'checked' : ''}> اختيار هذا النوع (واحد فقط)</label>` : ''}</td><td>بروكر</td>${COLS.map(([c]) => c === 'indirect' ? (brokerBox ? pair('b|' + k, spec, price, true, brk.type === k) : `<td class="grp dim">—</td><td class="dim">—</td>`) : `<td class="grp dim">—</td><td class="dim">—</td>`).join('')}</tr>`; };
  const identS = p.salesName || '-', identT = p.dealTeamName || p.teamName || '-';
  return `<table class="cm">${tableHead(ac)}${sec('من البيعة نفسها')}${coreRow('sales', 'سيلز', identS)}${splitRows('sales', r, ac, p)}${coreRow('tl', 'تيم ليدر', identT)}${splitRows('tl', r, ac, p)}${sec('الإدارة والتشغيل')}${group(isMg)}${sec('باقي الفريق')}${group((e) => !isMg(e))}${sec('البروكر (غير مباشر فقط، كل واحد صف مستقل)')}${bRow('company', 'شركات البروكر')}${bRow('freelancer', 'بروكر فريلانسر')}</table>
<div class="mini" style="margin-top:6px">${r.rosterSource === 'unassigned' ? 'مستفيدو الفريق هنا محسوبون مبدئيًا (كلهم معلّمين) وبنفس الرقم في الإدارة المالية. لسه ما اتحفظوش على البيعة: اضغط حفظ لتثبيتهم.' : ''} بروكر محفوظ في البيعة: ${fmt(Math.round(Number(p.brokerCommission) || 0))} ج ${p.commissionSource !== 'indirect' && Number(p.brokerCommission) ? '(على بيعة غير مباشرة، ملاحظة فقط)' : ''}</div>${finPaidBlock(p)}${finAdvBlock(p)}`;
}
function buildOverride(scope, p) {
  const price = salePrice(p); const cur = overrideFor(p) || {}; const ac = srcCol(p); const out = {}; const rows = {};
  ['sales', 'tl'].forEach((id) => { const tr = scope.querySelector(`[data-core="${id}"]`); if (!tr) return; const rm = tr.querySelector(`[data-ov-rm="${id}"]`).checked;
    if (rm) rows[id] = null; else { const c = readCell(scope, id + '|' + ac, null, price); if (c.edited) rows[id] = c.spec; } });
  out.rows = rows;
  const notes = {}; scope.querySelectorAll('[data-ov-note]').forEach((i) => { if (i.value.trim()) notes[i.dataset.ovNote] = i.value.trim(); }); if (Object.keys(notes).length) out.notes = notes;
  const payout = {}; scope.querySelectorAll('[data-ov-payout]').forEach((i) => { if (i.value.trim()) payout[i.dataset.ovPayout] = { name: i.value.trim() }; }); if (Object.keys(payout).length) out.payout = payout;
  const src = ui.roster[p.id] ? ui.roster[p.id].rows : []; const rr = [];
  src.forEach((e, i) => { const tr = scope.querySelector(`[data-ri="${i}"]`); if (!tr) return; const act = tr.querySelector(`[data-r-active="${i}"]`).checked; const c = readCell(scope, 'r' + i + '|' + ac, e.spec, price);
    rr.push({ id: e.id, name: tr.querySelector(`[data-r-name="${i}"]`).value, title: tr.querySelector(`[data-r-title="${i}"]`).value, note: tr.querySelector(`[data-r-note="${i}"]`).value.trim(), active: act, suggested: !!e.suggested && !act, spec: c.spec }); });
  if (src.length && (cur.roster || rr.some((e) => e.active) || compute(p).rosterSource !== 'unassigned')) out.roster = { rows: rr };
  const bt = (scope.querySelector('input[name="cmBrk"]:checked') || {}).value;
  if (bt) { out.broker = { type: bt }; const c = readCell(scope, 'b|' + bt, null, price); if (c.edited) out.broker.spec = c.spec; }
  return out;
}
function previewHtml(p, scope) {
  const before = compute(p); let ov; try { ov = buildOverride(scope, p); } catch (e) { return ''; }
  const after = C.computeSale(p, state().versions, ov);
  const line = (id, l) => { const a = before.rows.find((x) => x.id === id), b = after.rows.find((x) => x.id === id); return `${l}: ${fmt(a ? a.amount : 0)} ج إلى ${fmt(b ? b.amount : 0)} ج`; };
  const d = after.total - before.total;
  return `<b>معاينة قبل الحفظ (${esc(p.code)} فقط):</b> ${line('sales', 'السيلز')}، ${line('tl', 'التيم ليدر')}. الإجمالي ${fmt(before.total)} ج إلى ${fmt(after.total)} ج، الفرق ${d > 0 ? '+' : ''}${fmt(d)} ج. بيعات تانية متأثرة: لا يوجد.`;
}

// ---------- default mode ----------
function ensureDraft() { if (!ui.draft) { const v = latest(); ui.draft = { base: state().versions.length, rows: JSON.parse(JSON.stringify(v.rows)), brokers: JSON.parse(JSON.stringify(v.brokers)) }; } return ui.draft; }
function defaultTable() {
  const d = ensureDraft(); const price = ui.price; const core = (r) => r.role === 'sales' || r.role === 'tl';
  const row = (r) => `<tr data-dr="${esc(r.id)}"><td class="n">${core(r) ? esc(r.title) + ' <small>من البيعة</small>' : `<input type="text" data-d-name="${esc(r.id)}" value="${esc(r.name)}" style="width:130px">`}<input class="nt" type="text" data-d-note="${esc(r.id)}" value="${esc(r.note || '')}" placeholder="ملاحظة (تكتبها أنت، تظهر في الطباعة)"><label class="mini dtx"><input type="checkbox" data-d-active="${esc(r.id)}" ${r.active ? 'checked' : ''}> فعّال</label> ${core(r) ? '' : `<button class="cm-btn dtx" data-d-del="${esc(r.id)}" style="padding:0 8px;font-size:11px">حذف الصف</button>`}</td>
<td>${core(r) ? esc(r.title) : `<input type="text" data-d-title="${esc(r.id)}" value="${esc(r.title)}" style="width:110px">`}</td>${COLS.map(([c]) => pair(r.id + '|' + c, r[c], price, true, false)).join('')}</tr>`;
  const bRow = (k, l) => `<tr><td class="n">${l} <small>بروكر</small></td><td>بروكر</td>${pair('b|' + k, d.brokers[k], price, true, false)}<td class="grp dim">—</td><td class="dim">—</td><td class="grp dim">—</td><td class="dim">—</td></tr>`;
  return `<table class="cm dflt">${tableHead(null)}${sec('من البيعة نفسها')}${d.rows.filter(core).map(row).join('')}${sec('الإدارة والتشغيل')}${d.rows.filter((r) => !core(r) && MGMT.includes(r.id)).map(row).join('')}${sec('باقي الفريق')}${d.rows.filter((r) => !core(r) && !MGMT.includes(r.id)).map(row).join('')}${sec('البروكر (غير مباشر فقط، كل واحد صف مستقل)')}${bRow('company', 'شركات البروكر')}${bRow('freelancer', 'بروكر فريلانسر')}</table>`;
}
function readDraft(scope) {
  const d = ensureDraft(); const price = ui.price; const base = latest();
  d.rows.forEach((r) => { const tr = scope.querySelector(`[data-dr="${r.id}"]`); if (!tr) return; const o = base.rows.find((x) => x.id === r.id) || {};
    const nm = tr.querySelector(`[data-d-name="${r.id}"]`); if (nm) r.name = nm.value; const tt = tr.querySelector(`[data-d-title="${r.id}"]`); if (tt) r.title = tt.value;
    r.note = tr.querySelector(`[data-d-note="${r.id}"]`).value; r.active = tr.querySelector(`[data-d-active="${r.id}"]`).checked;
    COLS.forEach(([c]) => { const x = readCell(scope, r.id + '|' + c, o[c] || r[c], price); if (x.spec) r[c] = x.spec; }); });
  ['company', 'freelancer'].forEach((k) => { const x = readCell(scope, 'b|' + k, (base.brokers || {})[k] || d.brokers[k], price); if (x.spec) d.brokers[k] = x.spec; });
}

// ---------- render ----------
export function render() {
  css(); const host = $('opsTab_commissions'); if (!host) return;
  const st = state(); const all = props(); const calc = all.filter(isCalc); const list = salesList(); const sel = props().filter((p) => ui.sel.has(p.id)); const T = totals(sel);
  if (ui.view === 'sale' && !curSale()) ui.view = 'list';
  const inList = ui.view === 'list';
  const p = ui.view === 'sale' ? curSale() : null;
  const months = Array.from({ length: 12 }, (_, i) => `<span class="ch ${ui.months.has(i + 1) ? 'on' : ''}" data-m="${i + 1}">شهر ${i + 1}</span>`).join(' ');
  const amt = (p, id) => { const x = compute(p).rows.find((y) => y.id === id); return x ? Math.round(x.amount) : 0; };
  const chips = `<table class="ops-table pk"><thead><tr><th></th><th>اسم العميل</th><th>تاريخ التعاقد</th><th>اسم المشروع</th><th>كود الوحدة</th><th>مساحة الوحدة</th><th>إجمالي سعر البيع</th><th>سيلز / تيم</th><th>العمولات (سيلز وتيم ليدر محفوظين، وباقي الفريق محسوب مبدئيًا)</th><th>حالة العمولة</th><th>إجراء</th></tr></thead><tbody>${list.map((x) => { const d = soldDate(x); const ed = !!overrideFor(x); return `<tr class="${ui.view === 'sale' && ui.cur === x.id ? 'cur' : ''}"><td><input type="checkbox" data-sel="${esc(x.id)}" ${ui.sel.has(x.id) ? 'checked' : ''}></td><td>${esc(x.buyerName || '—')}</td><td><span dir="ltr" style="unicode-bidi:isolate">${esc(d || '—')}</span>${d.length === 7 ? '<div class="mini">شهر فقط</div>' : ''}</td><td>${esc(x.area || '—')}</td><td class="cd"><b>${esc(x.code)}</b></td><td>${esc(x.size ? (String(x.size) + ' م²') : '—')}</td><td><span dir="ltr" style="unicode-bidi:isolate">${fmt(salePrice(x))}</span> ج</td><td class="tm">سيلز: ${esc(x.salesName || '—')}<div class="mini">تيم ليدر: ${esc(x.dealTeamName || x.teamName || acctTeams(x).join(' + ') || '—')}</div></td><td class="cm2">سيلز <b>${fmt(amt(x, 'sales'))}</b> ج<div class="mini">تيم ليدر <b>${fmt(amt(x, 'tl'))}</b> ج</div>${staffAmt(x) > 0 ? `<div class="mini">باقي المستفيدين (مبدئي) <b>${fmt(staffAmt(x))}</b> ج</div><div class="mini">الإجمالي <b>${fmt(amt(x, 'sales') + amt(x, 'tl') + staffAmt(x))}</b> ج</div>` : ''}</td><td><span class="tag ${ed ? 'w' : ''}">${ed ? 'معدّلة' : 'حسب الجدول'}</span>${(x.isCommissionPaid || x.isCommPaid) ? ' <span class="tag">تم الصرف</span>' : ''}</td><td><button class="cm-btn" data-chip="${esc(x.id)}">فتح العمولة</button>${x.commissionSource === 'indirect' && !x.isCommissionPaid && !x.isCommPaid && canEditBrokerAll() ? ` <button class="cm-btn" data-broker="${esc(x.id)}" title="تعديل اسم البروكر وعمولته على هذه البيعة">تعديل البروكر</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="11">لا توجد بيعات بهذه الشروط</td></tr>'}</tbody>${(() => {
    if (!list.length) return '';
    let tp = 0, ts = 0, tt = 0, tf = 0; list.forEach((x) => { tp += Number(salePrice(x)) || 0; ts += amt(x, 'sales'); tt += amt(x, 'tl'); tf += staffAmt(x); });
    const tc = ts + tt + tf; const pc = (v) => tp > 0 ? (Math.round(v / tp * 10000) / 100).toFixed(2) + '%' : '-';
    return `<tfoot><tr class="cm-foot"><td colspan="6"><b>الإجمالي (${list.length} بيعة)</b></td><td><b><span dir="ltr" style="unicode-bidi:isolate">${fmt(tp)}</span> ج</b></td><td></td><td class="cm2">سيلز <b>${fmt(ts)}</b> ج<div class="mini">تيم ليدر <b>${fmt(tt)}</b> ج</div>${tf > 0 ? `<div class="mini">باقي المستفيدين (مبدئي) <b>${fmt(tf)}</b> ج</div>` : ''}<div>إجمالي العمولة <b>${fmt(tc)}</b> ج</div></td><td colspan="2"></td></tr><tr class="cm-foot"><td colspan="8"><b>نسبة العمولة من المبيعات</b> <span class="mini">(إجمالي العمولة ÷ إجمالي سعر البيع)</span></td><td class="cm2"><b>${pc(tc)}</b><div class="mini">سيلز ${pc(ts)} · تيم ليدر ${pc(tt)}</div></td><td colspan="2"></td></tr></tfoot>`; })()}</table>`;
  let body = '', bar = '', basis = '';
  if (ui.view === 'default') {
    basis = `<div class="basis"><b>سعر المثال:</b><input type="text" id="cmPrice" class="in" style="width:130px" value="${fmt(ui.price)} ج"><span class="mini">مثال للعرض بس، مش بيعة حقيقية ولا أساس معتمد. غيّره وشوف القيم. النسبة هي اللي بتتعدل، والقيمة بتتحسب منها.</span></div>`;
    body = defaultTable();
    bar = `<div class="bar2"><span><b>الجدول الأساسي (نسخة ${st.versions.length}):</b> أي تعديل هنا بيعمل نسخة جديدة من لحظة الحفظ ولا يغيّر بيعات سابقة.</span><span><button class="cm-btn pri" id="cmSaveDefaults">حفظ كنسخة جديدة</button> <button class="cm-btn" id="cmCancelDefaults">إلغاء</button></span></div>`;
  } else if (p) {
    const cell = (k, v) => `<div class="si"><span class="mini">${k}</span><b>${v}</b></div>`;
    const info = `<div class="sinfo">${cell('اسم العميل', esc(p.buyerName || '—'))}${cell('تاريخ التعاقد', '<span dir="ltr" style="unicode-bidi:isolate">' + esc(soldDate(p) || '—') + '</span>')}${cell('اسم المشروع', esc(p.area || '—'))}${cell('كود الوحدة', esc(p.code || '—'))}${cell('مساحة الوحدة', esc(p.size ? String(p.size) + ' م²' : '—'))}${cell('إجمالي سعر البيع', '<span dir="ltr" style="unicode-bidi:isolate">' + fmt(salePrice(p)) + '</span> ج')}</div>`;
    basis = info + `<div class="basis"><b>سعر بيعة ${esc(p.code)}:</b><span class="in" style="width:auto;padding:5px 14px !important">${fmt(salePrice(p))} ج</span><span class="mini">تم البيع ${dateLabel(p)} · ${esc(srcLabel(p))}. الجدول بيعرض البيعة دي. الخانات الصفرا معدّلة لها بس، وأي تعديل هنا ما بيغيّرش الجدول الأساسي ولا باقي البيعات.</span></div>`;
    if (p.commissionSource === 'board' || p.commissionSource === 'target_only') body = `<div class="cm-note">هذه البيعة ${p.commissionSource === 'board' ? 'مجلس إدارة' : 'تارجت فقط'}، بدون عمولة حسب القاعدة الحالية. لا يوجد ما يُعدّل.</div>`;
    else { body = saleTable(p); bar = `<div class="bar2"><span id="cmPreview">${previewHtml(p, document.createElement('div')) || ''}</span><span><button class="cm-btn" id="cmCmp">عرض المقارنة</button> <button class="cm-btn pri" data-save-sale="${esc(p.id)}">حفظ على ${esc(p.code)} فقط</button> <button class="cm-btn" data-clear-sale="${esc(p.id)}">رجوع للافتراضي</button></span></div>`; }
  }
  host.innerHTML = `<div class="cm-card">
<div class="fl" style="justify-content:space-between"><div style="font-size:22px;font-weight:800">جدول العمولات</div><div> <button class="cm-btn pri" id="cmAdd">+ إضافة مستلم</button></div></div>
${yearStatus(ui.year) === 'loading' ? '<div class="cm-note">جاري تحميل تعديلات هذه السنة. الأرقام والطباعة غير نهائية حتى يكتمل التحميل.</div>' : yearStatus(ui.year) === 'error' ? '<div class="cm-note cm-bad">تعذر تحميل تعديلات هذه السنة. الأرقام المعروضة بدون التعديلات والطباعة متوقفة. حدّث الصفحة وأعد المحاولة.</div>' : ''}
${st.denied ? '<div class="cm-note cm-bad">صلاحيات قاعدة البيانات لا تسمح بقراءة جدول العمولات المحفوظ. بنعرض الجدول الأساسي من الشيت فقط.</div>' : ''}
${ui.msg ? `<div class="cm-note ${ui.msgBad ? 'cm-bad' : ''}">${esc(ui.msg)}</div>` : ''}
${inList ? `<div class="fl"><b>اختار البيعة:</b><input type="text" id="cmSearch" value="${esc(ui.q)}" placeholder="ابحث عن شخص أو كود وحدة" style="min-width:190px"><b>السنة</b><input type="text" id="cmYear" value="${ui.year}" style="width:64px"> ${months}</div>
<div class="selbar"><span><b>${sel.length ? 'تم تحديد ' + sel.length + ' بيعة' : 'لم يتم تحديد بيعات'}</b>${sel.length ? ' · مجموع عمولات السيلز المحددة: ' + fmt(Object.values(T.sales).reduce((a, b) => a + b, 0)) + ' ج' : ''}</span><span><button class="cm-btn" id="cmSelNone" ${sel.length ? '' : 'disabled'}>مسح التحديد</button> <button class="cm-btn" id="cmDefaultBtn">الجدول الافتراضي (السعر التجريبي)</button></span></div><div class="pick">${chips}</div>
<div class="mini" style="margin-bottom:8px">${calc.length} بيعة مسجّلة بتفاصيل كاملة. الوحدات المباعة قبل بدء النظام غير مدرجة. اضغط «فتح العمولة» لعرض جدول البيعة، وعلامة الصح = تدخل في ورقة الاعتماد.</div>`
: `<div class="selbar"><span><button class="cm-btn" id="cmBack">← رجوع لقائمة البيعات</button></span><span><b>${ui.view === 'default' ? 'الجدول الافتراضي (السعر التجريبي)' : 'بيعة ' + esc((curSale() || {}).code || '') + ' · ' + esc(soldDate(curSale() || {}))}</b></span></div>`}
${basis}
${inList ? '' : `<div class="cm-note">النسب والقيم هنا مأخوذة من أرقام الشيت (جنيه لكل مليون). النسب المكتوبة في الشيت نفسه مختلفة في بعض الصفوف، فكلها لسه مستنية تأكيدك. المستفيدون بيتحسبوا مبدئيًا بنفس رقم الإدارة المالية، ولا يتثبتوا على البيعة إلا بالحفظ.</div>`}
<div class="cmwrap">${body}</div>${bar}
${inList ? '' : '<div class="mini">كل تعديل بيعمل نسخة جديدة بتاريخها، والبيعات القديمة تفضل بأسماء ونسب وقت تسجيلها. ضغطة على أي صف في بيعة تفتح التعديل (حساب أو اسم يدوي). لو حد عمولته مبلغ ثابت مش نسبة، علّم «مبلغ ثابت مش نسبة» على صفه وسيب المبلغ في خانة الجنيه — هيفضل ثابت على أي بيعة هو فيها.</div>'}</div>
${inList && sel.length ? `<div class="cm-card" style="margin-top:10px"><b>إجمالي المحدد (${sel.length} بيعة)</b>${sel.some((x) => compute(x).rosterSource === 'unassigned') ? ' <span class="cm-tag">بعض البيعات مستفيدوها غير مؤكدين وغير محسوبين</span>' : ''}<div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:6px"><div><div>السيلز</div><table class="ops-table">${kv(T.sales)}</table></div><div><div>التيم ليدر</div><table class="ops-table">${kv(T.tl)}</table></div><div><div>باقي الموظفين</div><table class="ops-table">${kv(T.staff)}</table></div><div><div>البروكر</div><table class="ops-table"><tr><td>المجموع</td><td>${fmt(T.broker)}</td></tr></table></div><div><div>الإجمالي</div><table class="ops-table"><tr><td><b>${fmt(T.total)}</b></td></tr></table></div></div></div>` : ''}`;
  bind(host); { const pv = $('cmPreview'); if (pv && p) pv.innerHTML = previewHtml(p, host) || ''; }
  syncTopPrint();
}
// totals row under the sale recipients table: total of the confirmed recipients (same figure as the preview line) and its share of the sale price. Display only, recomputed on every edit.
function updateTotals(host, p) {
  const t = host.querySelector('table.cm'); if (!t || !p) return;
  let tf = t.querySelector('tfoot.cm-tot');
  if (!tf) {
    const ac = srcCol(p); const k = { indirect: 0, company: 1, personal: 2 }[ac];
    tf = document.createElement('tfoot'); tf.className = 'cm-tot';
    const cells = [0, 1, 2].map((j) => `<td class="grp ${j === k ? '' : 'cmh'}" ${j === k ? 'data-tot-pct' : ''} style="font-weight:800;background:#e2dfd8"></td><td class="val ${j === k ? '' : 'cmh'}" ${j === k ? 'data-tot-val' : ''} style="font-weight:800;background:#e2dfd8"></td>`).join('');
    tf.innerHTML = `<tr><td style="font-weight:800;background:#e2dfd8">الإجمالي (المؤكد فقط)</td><td style="background:#e2dfd8"><span class="mini">إجمالي العمولة ونسبتها من سعر البيعة</span></td>${cells}</tr>`;
    t.appendChild(tf);
  }
  try {
    const after = C.computeSale(p, state().versions, buildOverride(host, p)); const price = salePrice(p) || 0; const tot = Number(after.total) || 0;
    const pc = tf.querySelector('[data-tot-pct]'), vl = tf.querySelector('[data-tot-val]');
    if (pc) pc.textContent = price > 0 ? (Math.round(tot / price * 10000) / 100) + '%' : '-';
    if (vl) vl.innerHTML = fmt(tot) + ' <small>ج</small>';
  } catch (e) { /* display only */ }
}
function bind(host) {
  const on = (sel, ev, f) => host.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, f));
  const price = () => (ui.view === 'default' ? ui.price : salePrice(curSale() || {}));
  const upd = () => { const p = curSale(); const pv = $('cmPreview'); if (ui.view === 'sale' && p && pv) pv.innerHTML = previewHtml(p, host); if (ui.view === 'sale' && p) updateTotals(host, p); };
  on('[data-m]', 'click', (e) => { const m = Number(e.currentTarget.dataset.m); ui.months.has(m) ? ui.months.delete(m) : ui.months.add(m); render(); });
  on('#cmYear', 'change', async (e) => { ui.year = num0(e.target.value) || ui.year; await ensureYear(ui.year); render(); });
  on('#cmSearch', 'input', (e) => { ui.q = e.target.value; const pos = e.target.selectionStart; render(); const n = $('cmSearch'); n.focus(); n.setSelectionRange(pos, pos); });
  on('#cmAdd', 'click', () => { if (ui.view === 'default') { readDraft(host); const d = ensureDraft(); d.rows.push({ id: 'r' + Date.now(), title: '', name: '', active: true, note: '', role: null, personal: { mode: 'perMillion', value: 0 }, company: { mode: 'perMillion', value: 0 }, indirect: { mode: 'perMillion', value: 0 } }); toast('اتضاف صف مستلم جديد. اضغط «حفظ كنسخة جديدة» لتثبيته.'); render(); } else { const p = curSale(); if (!p) return; buildInto(host, p); ui.roster[p.id].rows.push({ id: 'x' + Date.now(), name: '', title: '', note: '', active: true, spec: { mode: 'fixed', value: 0 } }); toast('اتضاف المستلم. اكتب اسمه ومبلغه واضغط «حفظ على البيعة» لتثبيته.'); render(); } });
  on('#cmDefaultBtn', 'click', () => { ui.view = 'default'; ui.draft = null; render(); });
  on('#cmCmp', 'click', (e) => { const w = host.querySelector('.cmwrap'); if (!w) return; const sh = w.classList.toggle('showall'); e.currentTarget.textContent = sh ? 'إخفاء المقارنة' : 'عرض المقارنة'; });
  on('#cmBack', 'click', () => { if (isDirty(host)) { const ok = typeof confirm === 'function' ? confirm('فيه تعديلات لسه ماتحفظتش. ترجع للقائمة وتتجاهلها؟') : true; if (!ok) return; } ui.view = 'list'; ui.draft = null; delete ui.roster[ui.cur]; render(); });
  on('[data-chip]', 'click', (e) => { if (e.target.matches('input')) return; ui.cur = e.currentTarget.dataset.chip; ui.view = 'sale'; render(); });
  on('[data-broker]', 'click', (e) => { openOpsBrokerEdit(e.currentTarget.dataset.broker); });
  on('[data-sel]', 'change', (e) => { const id = e.target.dataset.sel; e.target.checked ? ui.sel.add(id) : ui.sel.delete(id); render(); });
  on('#cmSelAll', 'click', () => { salesList().forEach((x) => ui.sel.add(x.id)); render(); });
  on('#cmSelNone', 'click', () => { ui.sel.clear(); ui.cur = null; render(); });
  
  on('#cmPrice', 'change', (e) => { readDraft(host); ui.price = num0(e.target.value) || 1000000; render(); });
  // paired inputs
  host.querySelectorAll('[data-pv]').forEach((pv) => { const k = pv.dataset.pv; const pc = host.querySelector(`[data-pp="${k}"]`), md = host.querySelector(`[data-md="${k}"]`);
    pv.addEventListener('input', () => { pv.dataset.edited = '1'; pv.dataset.basis = 'egp'; if (pc && md.value === 'perMillion') pc.value = price() ? String(+(num0(pv.value) / price() * 100).toFixed(4)) + '%' : ''; upd(); });
    if (pc) pc.addEventListener('input', () => { pv.dataset.edited = '1'; pv.dataset.basis = 'pct'; pv.value = fmt(Math.round(price() * num0(pc.value) / 100)); upd(); });
    if (md) md.addEventListener('change', () => { pv.dataset.edited = '1'; pv.dataset.basis = 'egp'; const pm = md.value === 'perMillion'; if (pc) { pc.disabled = !pm; pc.value = pm && price() ? String(+(num0(pv.value) / price() * 100).toFixed(4)) + '%' : ''; } upd(); }); });
  host.querySelectorAll('[data-mf]').forEach((cb) => { cb.addEventListener('change', () => { const k = cb.dataset.mf; const md = host.querySelector(`[data-md="${k}"]`); if (!md) return; md.value = cb.checked ? 'fixed' : 'perMillion'; md.dispatchEvent(new Event('change')); }); });
  host.querySelectorAll('[data-r-active],[data-r-name],[data-r-title],[data-r-note],[data-ov-rm],[data-ov-note],[data-ov-payout],input[name="cmBrk"]').forEach((el) => el.addEventListener('input', upd));
  // defaults
    on('[data-d-del]', 'click', (e) => { readDraft(host); const d = ensureDraft(); d.rows = d.rows.filter((r) => r.id !== e.currentTarget.dataset.dDel); render(); });
  on('#cmCancelDefaults', 'click', () => { ui.draft = null; ui.view = 'list'; render(); });
  on('#cmSaveDefaults', 'click', async () => { readDraft(host); const d = ui.draft; const res = await saveDefaults(d.base, d.rows, d.brokers);
    if (res.ok) { ui.draft = null; setMsg('تم الحفظ كنسخة جديدة. تسري على البيعات الجديدة من الآن، والقديمة لم تتغير.'); } else setMsg(res.message, true); });
  // per sale
  on('[data-r-del]', 'click', (e) => { const p = curSale(); buildInto(host, p); ui.roster[p.id].rows.splice(Number(e.currentTarget.dataset.rDel), 1); render(); });
  on('[data-save-sale]', 'click', async () => { const p = curSale(); if (!p) return; const out = buildOverride(host, p);
    if (!Object.keys(out.rows).length && !out.broker && !out.roster && !out.notes && !out.payout) return setMsg('لا يوجد تغيير للحفظ.', true);
    const res = await saveOverride(p, out); if (res.ok) delete ui.roster[p.id]; setMsg(res.ok ? 'تم حفظ التعديل لهذه البيعة فقط.' : res.message, !res.ok); });
  on('[data-clear-sale]', 'click', async () => { const p = curSale(); if (!p) return; const res = await saveOverride(p, null); if (res.ok) delete ui.roster[p.id]; setMsg(res.ok ? 'تم الرجوع للقيمة الأصلية لهذه البيعة.' : res.message, !res.ok); });
  host.querySelectorAll('table.cm td.n').forEach((td) => { if (!td.querySelector('.nt,.dtx')) return; const a = document.createElement('span'); a.className = 'dtgl'; a.textContent = 'تفاصيل'; a.addEventListener('click', () => td.closest('tr').classList.toggle('open')); td.insertBefore(a, td.querySelector('.nt,.dtx')); });
  upd();
}
function isDirty(host) {
  try {
    if (ui.view === 'default') { if (!ui.draft) return false; readDraft(host); const b = latest(); return JSON.stringify([ui.draft.rows, ui.draft.brokers]) !== JSON.stringify([b.rows, b.brokers]); }
    const p = curSale(); if (!p) return false; const o = buildOverride(host, p); return !!(Object.keys(o.rows || {}).length || o.broker || o.notes || o.payout || (o.roster && !(!(overrideFor(p) || {}).roster && ui.roster[p.id] && ui.roster[p.id].def && rosterProj(o.roster.rows) === ui.roster[p.id].def) && JSON.stringify(o.roster) !== JSON.stringify((overrideFor(p) || {}).roster)));
  } catch (e) { return false; }
}
// keep roster edits when rows are added/removed
function buildInto(host, p) { const o = buildOverride(host, p); if (o.roster) ui.roster[p.id].rows = o.roster.rows.map((e, i) => Object.assign({}, ui.roster[p.id].rows[i], e)); }

// one printed section per chosen sale: code, then the same recipients/shares/amounts the table uses (stored names only, nothing from the current roster)
function saleSection(p) {
  const r = compute(p); const rows = [];
  const add = (n, role, pct, amt) => rows.push(`<tr><td>${n}</td><td>${role}</td><td>${pct}</td><td>${fmt(amt)}</td></tr>`);
  const sp = (r.allocation || []).filter((a) => a && a.name); const st = sp.reduce((t, a) => t + (Number(a.amount) || 0), 0);
  const sRow = r.rows.find((x) => x.id === 'sales'), tRow = r.rows.find((x) => x.id === 'tl');
  if (sp.length) sp.forEach((a) => add(esc(a.name), 'سيلز', sp.length > 1 && st ? (Math.round(a.amount / st * 10000) / 100) + '%' : '', a.amount)); else add('غير مسجل في البيعة', 'سيلز', '', sRow ? sRow.amount : 0);
  const tp = tlPartsOf(p, r).filter((a) => a && a.team); const tt = tp.reduce((t, a) => t + (Number(a.amount) || 0), 0);
  if (tp.length) tp.forEach((a) => add(esc(a.team) + (a.fb ? ' <small>(حسب تيم السيلز الحالي)</small>' : '') + (a.unallocated ? ' <small>غير موزّع بين التيمين</small>' : ''), 'تيم ليدر', tp.length > 1 && !a.unallocated && tt ? (Math.round(a.amount / tt * 10000) / 100) + '%' : '', a.amount)); else add('غير مسجل في البيعة', 'تيم ليدر', '', tRow ? tRow.amount : 0);
  r.rows.filter((x) => x.id !== 'sales' && x.id !== 'tl').forEach((x) => add(esc(x.name), esc(x.title || ''), '', x.amount));
  if (r.broker) add('بروكر', 'بروكر', '', r.broker);
  return `<div class="sale"><h3>بيعة ${esc(p.code)} <small>${esc(soldDate(p))} · ${esc(srcLabel(p))} · السعر ${fmt(p.priceAtSale || p.price)} ج</small></h3><table><tr><th>المستلم</th><th>الوظيفة</th><th>النسبة</th><th>القيمة (جنيه)</th></tr>${rows.join('')}<tr><td colspan="3"><b>الإجمالي</b></td><td><b>${fmt(r.total)}</b></td></tr></table></div>`;
}
// Full static copy of the same sale table the user opens (same saleTable model, controls turned into plain text). Unsaved edits in an open sale are not used; unconfirmed suggested beneficiaries stay labelled and are not in the total.
function staticSale(p) {
  const saved = ui.roster[p.id]; delete ui.roster[p.id]; let html = '';
  noPreTick = true; try { html = saleTable(p); } finally { noPreTick = false; if (saved) ui.roster[p.id] = saved; else delete ui.roster[p.id]; }
  const box = document.createElement('div'); box.innerHTML = html; box.querySelectorAll('.cmh').forEach((e) => e.remove());
  const sp = (t, c) => { const s = document.createElement('span'); s.textContent = t; if (c) s.className = c; return s; };
  box.querySelectorAll('label').forEach((l) => { const i = l.querySelector('input'); if (!i) return;
    if (i.dataset.rActive !== undefined) l.replaceWith(sp(i.checked ? 'مؤكد: كان موجود وقت البيع' : 'غير مؤكد، لا يُحتسب في الإجمالي', 'mini'));
    else if (i.dataset.ovRm !== undefined) { if (i.checked) l.replaceWith(sp('بدون هذا المستفيد في هذه البيعة', 'mini')); else l.remove(); }
    else if (i.type === 'radio') { if (i.checked) l.replaceWith(sp('المختار لهذه البيعة', 'mini')); else l.remove(); }
    else l.remove(); });
  box.querySelectorAll('input[type=text]').forEach((i) => { const v = i.value || ''; if (!v) { i.remove(); return; }
    const pre = i.dataset.ovNote !== undefined || i.dataset.rNote !== undefined ? 'ملاحظة: ' : (i.dataset.ovPayout !== undefined ? 'اسم الصرف: ' : '');
    const isMini = pre !== ''; i.replaceWith(sp(pre + v, isMini ? 'mini block' : '')); });
  box.querySelectorAll('select,button').forEach((e) => e.remove());
  box.querySelectorAll('tr[data-ri]').forEach((tr) => { const a = tr.querySelector('input'); });
  const t = box.querySelector('table.cm'); if (!t) return '';
  const r = compute(p);
  const rows = [...t.querySelectorAll('tr')];
  const th = document.createElement('thead');
  const ttl = document.createElement('tr'); ttl.innerHTML = `<th colspan="8" class="ttl">بيعة ${esc(p.code)} <span class="mini2">${esc(soldDate(p))} · ${esc(srcLabel(p))} · السعر ${fmt(p.priceAtSale || p.price)} ج</span><br><span class="mini2">${uinfoLine(p, soldDate(p), p.priceAtSale || p.price)}</span></th>`;
  th.appendChild(ttl); th.appendChild(rows[0]); th.appendChild(rows[1]); t.prepend(th);
  const tb = document.createElement('tbody'); [...t.querySelectorAll(':scope > tr')].forEach((x) => tb.appendChild(x)); t.appendChild(tb);
  const foot = document.createElement('tr'); foot.className = 'tot-row'; foot.innerHTML = `<td colspan="2">إجمالي البيعة (المؤكد فقط)</td><td colspan="6">${fmt(r.total)} ج${r.rosterSource === 'unassigned' ? ' (لم يتم تأكيد باقي المستفيدين)' : ''}</td>`; tb.appendChild(foot);
  return `<section class="sale">${box.innerHTML}</section>`;
}
export function printApproval() {
  const sel = salesList().filter((p) => ui.sel.has(p.id)); if (!sel.length) return;
  const bad = [...new Set(sel.map((p) => soldDate(p).slice(0, 4)))].filter((y) => yearStatus(y) !== 'ready');
  if (bad.length) { setMsg('لا يمكن الطباعة الآن: تعديلات سنة ' + bad.join('، ') + ' لم تُحمّل بعد أو فشل تحميلها. أعد المحاولة بعد تحديث الصفحة.', true); return; }
  const T = totals(sel);
  const noteRows = sel.flatMap((p) => compute(p).rows.filter((x) => x.note || x.payoutName).map((x) => `<tr><td>${esc(p.code)}</td><td>${esc(x.name)}${x.payoutName ? ' (اسم الصرف: ' + esc(x.payoutName) + ')' : ''}</td><td>${esc(x.title)}</td><td>${esc(x.note || '')}</td></tr>`)).join('');
  const rows = sel.map((p) => { const r = compute(p); return `<tr><td>${esc(p.code)}</td><td>${esc(soldDate(p))}${soldDate(p).length === 7 ? ' (شهر فقط)' : ''}</td><td>${esc(srcLabel(p))}</td><td>${fmt(p.priceAtSale || p.price)}</td><td>${fmt(r.total)}${r.rosterSource === 'unassigned' ? ' (بدون باقي المستفيدين)' : ''}</td></tr><tr><td class="uinfo" colspan="5">${uinfoLine(p, soldDate(p), p.priceAtSale || p.price)}</td></tr>`; }).join('');
  const html = `<html dir="rtl"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:9mm}body{font-family:Tahoma,Arial,sans-serif;padding:0;color:#222;margin:0}table{border-collapse:collapse;width:100%;margin:8px 0}td,th{border:1px solid #bbb;padding:4px 6px;font-size:11px;text-align:center}h2{margin:0 0 6px}h3{margin:8px 0 2px}.tot{page-break-before:always;break-before:page;break-inside:avoid}.sig{display:flex;justify-content:space-between;margin-top:60px;font-size:12px}.sig div{width:22%;border-top:1px solid #444;text-align:center;padding-top:6px}
.sale{break-before:page;page-break-before:always}.sale table{margin:0;font-size:10px}.sale td,.sale th{padding:2px 5px;font-size:10px;line-height:1.35}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}td.uinfo{background:#f7f5f0;font-size:9px;color:#555;text-align:right;padding:2px 8px;border-top:1px dashed #bbb}
.sale th.ttl{background:#dfe6ee;font-size:13px;text-align:right;padding:5px 8px}.mini2{font-weight:400;font-size:11px;color:#444;margin-right:10px}.sale th{background:#ece9e2}.sale td.n{text-align:right;font-weight:700}.sale tr.sec td{background:#e2dfd8;font-weight:700;text-align:right;color:#3d5a78}.sale .dim{color:#777}.sale .grp{border-right:1px solid #999}.sale .act{border-top:3px solid #4f6f8f}.sale .tag{display:inline-block;font-size:9px;background:#e7e3da;border-radius:8px;padding:0 6px}.sale .tag.w{background:#efe6cc}.sale .mini{font-size:9px;color:#555}.sale .block{display:block}.sale small{font-size:9px;color:#555}.sale .val b,.sale .grp .plain{font-weight:700}.sale tr.tot-row td{background:#efe6cc;font-weight:800;font-size:12px}.sale .dtx{display:block}.sale .cm-split td{background:#f7f5f0}</style></head><body><h2>عمولات شركة عقاري اليوم</h2><div style="font-size:12px;color:#555">مسودة للاعتماد. الأرقام مبدئية حتى توقيع المسؤولين.</div>
<table><tr><th>الوحدة</th><th>تم البيع</th><th>المصدر</th><th>السعر</th><th>إجمالي العمولات</th></tr>${rows}</table>
${sel.map(staticSale).join('')}
<div class="tot"><h3>إجمالي كل شخص</h3><table><tr><th colspan=2>السيلز</th></tr>${kv(T.sales)}</table><table><tr><th colspan=2>التيم ليدر</th></tr>${kv(T.tl)}</table><table><tr><th colspan=2>باقي الموظفين</th></tr>${kv(T.staff)}</table><table><tr><th>البروكر</th><th>الإجمالي</th></tr><tr><td>${fmt(T.broker)}</td><td><b>${fmt(T.total)}</b></td></tr></table>
${noteRows ? `<h3>ملاحظات</h3><table><tr><th>الوحدة</th><th>الشخص</th><th>الوظيفة</th><th>الملاحظة</th></tr>${noteRows}</table>` : ''}
<div class="sig"><div>مدير القطاع التجاري</div><div>مدير الحسابات</div><div>إدارة العمليات</div><div>رئيس مجلس الإدارة</div></div></div></body></html>`;
  ui.printHtml = html;
  /* الإطار كان بعرض وطول صفر، وبعض المتصفحات تطبع صفحة فاضية في الحالة دي.
     بنخليه بحجم حقيقي بعيد بره الشاشة، وبنربط onload قبل ما نحط المحتوى. */
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:-10000px;top:0;width:1024px;height:768px;border:0;';
  document.body.appendChild(f);
  f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {} setTimeout(() => f.remove(), 30000); };
  f.srcdoc = html;
}

// Top "طباعة / PDF" button of the Operations page: on the commissions tab it prints the ticked sales; on other tabs it keeps the normal page print.
const commTabOpen = () => { const t = $('opsTab_commissions'); return !!t && !t.classList.contains('hidden'); };
function syncTopPrint() { const b = document.getElementById('opsTopPrint'); if (!b) return; if (commTabOpen()) { const n = salesList().filter((p) => ui.sel.has(p.id)).length; b.textContent = n ? `🖨️ طباعة البيعات المحددة (${n})` : '🖨️ طباعة البيعات المحددة'; b.title = 'يطبع البيعات اللي معلّم عليها في قائمة العمولات'; } else { b.textContent = '🖨️ طباعة / PDF'; b.title = ''; } }
globalThis.opsPrintContext = () => { if (!commTabOpen()) { window.print(); return; } const n = salesList().filter((p) => ui.sel.has(p.id)).length; if (!n) { setMsg('علّم على بيعة أو أكتر من القائمة الأول (مربع الصح على اليمين)، وبعدها اضغط طباعة.', true); return; } printApproval(); };
try { const t = $('opsTab_commissions'); if (t && typeof MutationObserver === 'function') new MutationObserver(syncTopPrint).observe(t, { attributes: true, attributeFilter: ['class'] }); } catch (e) {}
globalThis.renderOpsCommissions = async () => { render(); await load(); await ensureYear(ui.year); render(); };
onChange(() => { if ($('opsTab_commissions') && !$('opsTab_commissions').classList.contains('hidden')) render(); });
export const _ui = ui;


// تعديل بيانات البروكر من صفحة الأوبريشن (صلاحية canEditBrokerAll). نفس مسار الحفظ الآمن: كتابة مستهدفة على وثيقة الوحدة + سجل رقابة. لا قراءات إضافية: بيانات البيعة محملة أصلاً.
async function openOpsBrokerEdit(propId) {
  if (!canEditBrokerAll()) return;
  const p = props().find((x) => String(x.id) === String(propId));
  if (!p || p.commissionSource !== 'indirect') return;
  if (p.isCommissionPaid || p.isCommPaid) { alert('تم صرف عمولة هذه البيعة بالفعل، لا يمكن تعديل بيانات البروكر.'); return; }
  document.getElementById('opsBrokerEditOverlay')?.remove();
  const price = salePrice(p);
  const oldName = p.brokerName || '';
  const oldAmt = Number(p.brokerCommission) || 0;
  const oldPct = Number(p.brokerPct) || 0;
  const ov = document.createElement('div');
  ov.id = 'opsBrokerEditOverlay';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(37,48,59,.35);display:flex;align-items:center;justify-content:center;direction:rtl';
  ov.innerHTML = `
  <div style="width:420px;max-width:92vw;background:#f4f2ed;border:1px solid #d3cfc6;border-radius:14px;padding:18px;color:#25303b;box-shadow:0 10px 30px rgba(0,0,0,.18);font-size:13px">
      <div style="font-size:15px;font-weight:800;margin-bottom:10px">تعديل بيانات البروكر — بيعة ${esc(p.code || '')}</div>
      <div style="margin-bottom:10px"><div style="margin-bottom:3px">اسم البروكر</div><input id="ob_name" value="${esc(oldName)}" placeholder="اكتب اسم البروكر" style="width:100%;padding:6px 8px;border:1px solid #d3cfc6;border-radius:8px;background:#faf9f6;box-sizing:border-box"></div>
      <div style="margin-bottom:10px"><div style="margin-bottom:3px">طريقة الحساب</div>
          <label style="display:block;margin-bottom:3px"><input type="radio" name="ob_mode" value="pct" ${oldPct ? 'checked' : ''}> نسبة من سعر البيع</label>
          <label style="display:block"><input type="radio" name="ob_mode" value="fixed" ${oldPct ? '' : 'checked'}> مبلغ ثابت</label></div>
      <div style="margin-bottom:10px;display:flex;gap:8px;align-items:center"><input id="ob_value" type="number" min="0" step="any" value="${oldPct || oldAmt || ''}" style="width:110px;padding:6px 8px;border:1px solid #d3cfc6;border-radius:8px;background:#faf9f6;text-align:center"> <span id="ob_unit"></span></div>
      <div id="ob_preview" style="background:#e8e5df;border-radius:8px;padding:8px 10px;margin-bottom:10px"></div>
      <div style="font-size:11px;color:#6b7280;margin-bottom:12px;line-height:1.7">يُحفظ على البيعة نفسها (اسم البروكر + العمولة) ويظهر في صفحة الأوبريشن وتقرير العمولات. كل تعديل يُسجَّل في سجل الرقابة بالقيمة القديمة والجديدة والمستخدم والوقت.</div>
      <div style="display:flex;gap:8px"><button id="ob_save" class="cm-btn" style="background:#2f7a4f;color:#fff;border-color:#2f7a4f">حفظ</button><button id="ob_cancel" class="cm-btn">إلغاء</button></div>
  </div>`;
  document.body.appendChild(ov);
  const calc = () => {
      const mode = ov.querySelector('input[name="ob_mode"]:checked').value;
      const v = Number(ov.querySelector('#ob_value').value) || 0;
      ov.querySelector('#ob_unit').textContent = mode === 'pct' ? '% من ' + fmt(price) + ' ج' : 'ج (مبلغ ثابت)';
      const amt = mode === 'pct' ? Math.round(price * v / 100) : Math.round(v);
      ov.querySelector('#ob_preview').innerHTML = 'عمولة البروكر: <b>' + fmt(amt) + ' ج</b>';
  };
  ov.querySelectorAll('input[name="ob_mode"], #ob_value').forEach((el) => el.addEventListener('input', calc));
  ov.querySelector('#ob_cancel').addEventListener('click', () => ov.remove());
  ov.querySelector('#ob_save').addEventListener('click', async () => {
      const mode = ov.querySelector('input[name="ob_mode"]:checked').value;
      const v = Number(ov.querySelector('#ob_value').value) || 0;
      const name = ov.querySelector('#ob_name').value.trim();
      await saveOpsBrokerEdit(propId, name, mode, v, ov);
  });
  calc();
}

async function saveOpsBrokerEdit(propId, name, mode, value, ov) {
  if (!canEditBrokerAll()) return;
  const p = props().find((x) => String(x.id) === String(propId));
  if (!p || p.commissionSource !== 'indirect') return;
  if (p.isCommissionPaid || p.isCommPaid) { alert('تم صرف عمولة هذه البيعة بالفعل، لا يمكن تعديل بيانات البروكر.'); return; }
  const price = salePrice(p);
  const amt = mode === 'pct' ? Math.round(price * (Number(value) || 0) / 100) : Math.round(Number(value) || 0);
  const oldName = p.brokerName || '';
  const oldAmt = Number(p.brokerCommission) || 0;
  if (!confirm('تأكيد حفظ بيانات البروكر للبيعة ' + (p.code || propId) + ':\nالاسم: "' + (oldName || '—') + '" ← "' + (name || '—') + '"\nالعمولة: ' + fmt(oldAmt) + ' ج ← ' + fmt(amt) + ' ج')) return;
  try {
      const [{ db, auth }, fs] = await Promise.all([import('./firebase-config.js'), import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js')]);
      const payload = { brokerName: name, brokerCommission: amt, brokerPct: mode === 'pct' ? (Number(value) || 0) : null };
      await fs.updateDoc(fs.doc(db, 'properties', propId), payload);
      try {
          await fs.addDoc(fs.collection(db, 'audit_logs'), {
              agentName: (auth.currentUser && auth.currentUser.email) || 'الأوبريشن',
              action: 'تعديل بيانات البروكر',
              details: 'بيعة ' + (p.code || propId) + ' من صفحة الأوبريشن: الاسم "' + (oldName || '—') + '" ← "' + (name || '—') + '"، العمولة ' + fmt(oldAmt) + ' ← ' + fmt(amt) + ' ج' + (mode === 'pct' ? ' (' + value + '%)' : ''),
              time: fs.serverTimestamp()
          });
      } catch (e) { console.error('Audit Error:', e); }
      p.brokerName = name; p.brokerCommission = amt; p.brokerPct = payload.brokerPct;
      if (ov) ov.remove();
      render();
      alert('تم حفظ بيانات البروكر بنجاح.');
  } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء الحفظ: ' + e.message);
  }
}


// Excel export for the commissions tab: same rows/columns as the list on screen (respects year, months and search). Second sheet lists each recipient (filtered by name when a search is typed). Read-only, downloads directly.
// Styled workbook builder (ExcelJS, loaded on demand). Pure formatting: takes the already computed rows.
async function opsLoadExcelJS() {
  if (globalThis.ExcelJS) return globalThis.ExcelJS;
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'; s.onload = ok; s.onerror = () => no(new Error('exceljs')); document.head.appendChild(s); });
  return globalThis.ExcelJS;
}
function opsStyledSheet(wb, name, title, head, rows, widths, moneyCols, totalRow) {
  const ws = wb.addWorksheet(name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 2, showGridLines: false }] });
  const n = head.length;
  const thin = { style: 'thin', color: { argb: 'FFB8C4CA' } };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  ws.columns = widths.map((w) => ({ width: w }));
  ws.mergeCells(1, 1, 1, n);
  const t = ws.getRow(1); t.height = 30;
  const tc = ws.getCell(1, 1); tc.value = title;
  tc.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF16404D' } };
  tc.alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };
  const h = ws.getRow(2); h.height = 28;
  head.forEach((x, i) => { const c = h.getCell(i + 1); c.value = x; c.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E5F' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' }; c.border = box; });
  rows.forEach((r, ri) => {
    const row = ws.getRow(ri + 3); row.height = 22;
    const last = totalRow && ri === rows.length - 1;
    r.forEach((v, i) => {
      const c = row.getCell(i + 1); c.value = (v === '' || v == null) ? null : v;
      c.font = { name: 'Arial', size: 11, bold: !!last, color: { argb: 'FF1B2A30' } };
      c.border = box;
      if (last) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE8EC' } };
      else if (ri % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F8FA' } };
      const money = moneyCols.includes(i);
      if (money) c.numFmt = '#,##0';
      c.alignment = { horizontal: money ? 'center' : 'right', vertical: 'middle', readingOrder: 'rtl', wrapText: false };
    });
  });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return ws;
}

globalThis.opsExcelContext = async () => {
  if (!commTabOpen()) { if (typeof globalThis.exportOpsExcel === 'function') globalThis.exportOpsExcel(); return; }
  if (typeof XLSX === 'undefined') { setMsg('مكتبة الإكسيل غير متاحة', true); return; }
  const picked = salesList().filter((x) => ui.sel.has(x.id));
  const list = picked.length ? picked : salesList();
  if (!list.length) { setMsg('مفيش بيعات بالشروط دي علشان تتصدّر.', true); return; }
  const amt = (p, id) => { const x = compute(p).rows.find((y) => y.id === id); return x ? Math.round(x.amount) : 0; };
  const head = ['العميل', 'تاريخ التعاقد', 'المشروع', 'كود الوحدة', 'مساحة الوحدة', 'إجمالي سعر البيع', 'سيلز', 'تيم ليدر', 'عمولة السيلز', 'عمولة التيم ليدر', 'إجمالي العمولة', 'الحالة'];
  let tp = 0, ts = 0, tt = 0;
  const rows = list.map((x) => { const s = amt(x, 'sales'), t = amt(x, 'tl'); tp += salePrice(x); ts += s; tt += t; return [x.buyerName || '', soldDate(x), x.area || '', x.code || '', x.size ? String(x.size) + ' م²' : '', salePrice(x), x.salesName || '', x.dealTeamName || x.teamName || acctTeams(x).join(' + ') || '', s, t, s + t, (x.isCommissionPaid || x.isCommPaid) ? 'تم الصرف' : (overrideFor(x) ? 'معدّلة' : 'حسب الجدول')]; });
  rows.push(['الإجمالي (' + list.length + ' بيعة' + (picked.length ? ' محددة' : '') + ')', '', '', '', '', tp, '', '', ts, tt, ts + tt, tp > 0 ? (Math.round((ts + tt) / tp * 10000) / 100) + '%' : '']);
  const q = ui.q.trim().toLowerCase();
  const det = []; list.forEach((x) => compute(x).rows.forEach((r) => { if (!(Number(r.amount) > 0)) return; if (q && !picked.length && !(String(r.name) + ' ' + String(r.title)).toLowerCase().includes(q) && !String(x.code || '').toLowerCase().includes(q)) return; det.push([x.buyerName || '', soldDate(x), x.area || '', x.code || '', salePrice(x), (r.id === 'sales' && x.salesName && (!r.name || /فريق/.test(String(r.name)))) ? x.salesName : ((r.id === 'tl' && (!r.name || /^\s*(تيم ليدر|فريق)/.test(String(r.name)))) ? (x.dealTeamName || x.teamName || acctTeams(x).join(' + ') || r.name || '') : (r.name || '')), r.title || '', Math.round(Number(r.amount) || 0)].concat((() => { const nm = (r.id === 'sales' && x.salesName && (!r.name || /فريق/.test(String(r.name)))) ? x.salesName : ((r.id === 'tl' && (!r.name || /^\s*(تيم ليدر|فريق)/.test(String(r.name)))) ? (x.dealTeamName || x.teamName || acctTeams(x).join(' + ') || r.name || '') : (r.name || '')); const pd = advPaidFor(x, nm, r.amount); return [pd, Math.max(0, Math.round(Number(r.amount) || 0) - pd)]; })())); }));
  const fname = 'العمولات_' + ui.year + (ui.months.size ? '_شهر_' + [...ui.months].sort((a, b) => a - b).join('-') : '') + (picked.length ? '_محدد_' + picked.length : (q ? '_بحث' : '')) + '.xlsx';
  const period = 'سنة ' + ui.year + (ui.months.size ? ' - شهر ' + [...ui.months].sort((a, b) => a - b).join('، ') : '') + (picked.length ? ' - ' + picked.length + ' بيعة محددة' : (q ? ' - بحث: ' + ui.q.trim() : ''));
  let EJ = null;
  try { EJ = await opsLoadExcelJS(); } catch (e) { EJ = null; }
  if (EJ) {
    const wb = new EJ.Workbook(); wb.views = [{ rightToLeft: true }];
    opsStyledSheet(wb, 'العمولات', 'تقرير العمولات - ' + period, head, rows, [24, 15, 18, 16, 16, 18, 18, 18, 16, 18, 16, 14], [5, 8, 9, 10], true);
    const dh = ['العميل', 'تاريخ التعاقد', 'المشروع', 'كود الوحدة', 'إجمالي سعر البيع', 'المستفيد', 'الوظيفة', 'العمولة', 'المصروف', 'المتبقي'];
    const dt = det.reduce((z, r) => z + (Number(r[7]) || 0), 0);
    opsStyledSheet(wb, 'المستفيدون', 'المستفيدون من العمولات - ' + period, dh, det.concat([['الإجمالي', '', '', '', '', '', '', dt, det.reduce((z, r) => z + (Number(r[8]) || 0), 0), det.reduce((z, r) => z + (Number(r[9]) || 0), 0)]]), [24, 15, 18, 16, 18, 24, 20, 16, 16, 16], [4, 7, 8, 9], true);
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    return;
  }
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([head, ...rows]); ws1['!views'] = [{ RTL: true }]; ws1['!cols'] = head.map(() => ({ wch: 18 }));
  const ws2 = XLSX.utils.aoa_to_sheet([['العميل', 'تاريخ التعاقد', 'المشروع', 'كود الوحدة', 'إجمالي سعر البيع', 'المستفيد', 'الوظيفة', 'العمولة', 'المصروف', 'المتبقي'], ...det]); ws2['!views'] = [{ RTL: true }]; ws2['!cols'] = [18, 14, 18, 14, 16, 22, 18, 14].map((w) => ({ wch: w }));
  XLSX.utils.book_append_sheet(wb, ws1, 'العمولات'); XLSX.utils.book_append_sheet(wb, ws2, 'المستفيدون');
  XLSX.writeFile(wb, fname);
};



