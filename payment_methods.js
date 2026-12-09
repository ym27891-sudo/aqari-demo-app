/* payment_methods.js — طرق السداد القابلة للتخصيص (قايمة على مستوى الشركة)
   القايمة بتتقرا من settings/paymentMethods، ولو مش موجودة بيشتغل بالافتراضي.
   بتستخدم في: اختيار طريقة السداد في اليومية، وتفاصيل القيد، ومحرر الإعدادات.
   تعديل القايمة محتاج صلاحية canManagePaymentMethods (أو أدمن). */
(function () {
    var DEFAULTS = [
        { id: 'cash', label: 'كاش', account: '1010', detailLabel: '' },
        { id: 'bank', label: 'تحويل بنكي', account: '1020', detailLabel: 'اسم البنك' },
        { id: 'cheque', label: 'شيك مصرفي', account: '1020', detailLabel: 'رقم الشيك' },
        { id: 'wallet', label: 'محفظة إلكترونية', account: '1010', detailLabel: 'رقم المحفظة' }
    ];
    var METHODS = null;
    var CAN_EDIT = false;
    var scanner = null;

    function clean(list) {
        var out = [];
        (Array.isArray(list) ? list : []).forEach(function (m, i) {
            if (!m) return;
            var label = String(m.label || '').trim();
            if (!label) return;
            out.push({
                id: String(m.id || ('m' + i + '_' + Date.now())),
                label: label,
                account: String(m.account || '1010'),
                detailLabel: String(m.detailLabel || '').trim()
            });
        });
        return out.length ? out : DEFAULTS.slice();
    }

    function readMethods(data) {
        return data && Array.isArray(data.methods) && data.methods.length ? clean(data.methods) : DEFAULTS.slice();
    }

    function publish() {
        window.aqariPaymentMethods = METHODS;
        return METHODS;
    }

    function canEdit() {
        try {
            if (typeof window.financeCan === 'function') return !!window.financeCan('canManagePaymentMethods');
        } catch (e) {}
        return false;
    }

    async function loadMethods(force) {
        if (METHODS && !force) return publish();
        try {
            var cfg = await import('./firebase-config.js');
            var fs = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
            var snap = await fs.getDoc(fs.doc(cfg.db, 'settings', 'paymentMethods'));
            METHODS = readMethods(snap && snap.exists() ? snap.data() : null);
        } catch (e) {
            if (!METHODS) METHODS = DEFAULTS.slice();
        }
        return publish();
    }

    function methodFor(label) {
        var l = String(label || '').trim();
        for (var i = 0; i < METHODS.length; i++) if (METHODS[i].label === l) return METHODS[i];
        return null;
    }

    /* ===== الحقل الإضافي (اسم البنك / رقم الشيك) ===== */
    function detailWrap(hostId) {
        var w = document.getElementById(hostId + '_wrap');
        if (w) return w;
        var sel = document.getElementById(hostId);
        if (!sel || !sel.parentNode) return null;
        w = document.createElement('div');
        w.id = hostId + '_wrap';
        w.style.cssText = 'margin-top:6px;display:none';
        var lab = document.createElement('div');
        lab.id = hostId + '_lab';
        lab.style.cssText = 'font-size:11px;color:#6b6f76;margin-bottom:3px';
        var inp = document.createElement('input');
        inp.id = hostId + '_bank';
        inp.type = 'text';
        inp.className = sel.className || '';
        inp.style.cssText = 'width:100%';
        w.appendChild(lab);
        w.appendChild(inp);
        sel.parentNode.insertBefore(w, sel.nextSibling);
        sel.addEventListener('change', function () { syncDetail(hostId); });
        inp.addEventListener('input', function () {
            var bank = document.getElementById('bankNameInput');
            var s = document.getElementById(hostId);
            if (bank && s && String(s.value).indexOf('تحويل') === 0) bank.value = inp.value;
        });
        return w;
    }

    function syncDetail(hostId) {
        var sel = document.getElementById(hostId);
        var w = detailWrap(hostId);
        if (!sel || !w) return;
        var m = methodFor(sel.value);
        var lab = document.getElementById(hostId + '_lab');
        var inp = document.getElementById(hostId + '_bank');
        var needs = !!(m && m.detailLabel);
        w.style.display = needs ? 'block' : 'none';
        if (lab) lab.textContent = needs ? (m.detailLabel + ' (اختياري)') : '';
        if (inp) inp.placeholder = needs ? (m.detailLabel + ' (اختياري)') : '';
    }

    function fillOptions(sel, keepValue) {
        var current = keepValue ? String(sel.value || '') : '';
        sel.innerHTML = '';
        METHODS.forEach(function (m) {
            var o = document.createElement('option');
            o.value = m.label;
            o.textContent = m.label;
            sel.appendChild(o);
        });
        var match = METHODS.some(function (m) { return m.label === current; });
        if (current && !match) {
            var extra = document.createElement('option');
            extra.value = current;
            extra.textContent = current;
            sel.appendChild(extra);
        }
        if (current) sel.value = current;
        else if (METHODS[0]) sel.value = METHODS[0].label;
    }

    /* select جاهز في الصفحة: نستبدل اختياراته بقايمة الشركة */
    function decorateSelect(sel) {
        if (!sel || sel.dataset.aqariPay === '1') return;
        sel.dataset.aqariPay = '1';
        fillOptions(sel, true);
        detailWrap(sel.id);
        syncDetail(sel.id);
    }

    /* حقل نصي (زي شاشة تعديل سطر الخزينة): نحوله لاختيار + الحقل الإضافي */
    function decorateInput(inp) {
        if (!inp || inp.dataset.aqariPay === '1') return;
        inp.dataset.aqariPay = '1';
        var sel = document.createElement('select');
        sel.id = inp.id;
        sel.className = inp.className || '';
        sel.style.cssText = inp.style.cssText || '';
        if (inp.name) sel.name = inp.name;
        var old = String(inp.value || '');
        var bank0 = String((inp.dataset && inp.dataset.bank) || '');
        inp.parentNode.replaceChild(sel, inp);
        fillOptions(sel, false);
        if (old) {
            var has = METHODS.some(function (m) { return m.label === old; });
            if (has) sel.value = old;
            else {
                var extra = document.createElement('option');
                extra.value = old;
                extra.textContent = old;
                sel.appendChild(extra);
                sel.value = old;
            }
        }
        detailWrap(sel.id);
        syncDetail(sel.id);
        if (bank0) { var bi0 = document.getElementById(sel.id + '_bank'); if (bi0 && !bi0.value) bi0.value = bank0; }
    }

    /* ===== محرر الإعدادات ===== */
    function editorRow(m, idx) {
        var acc = m.account === '1020' ? '1020' : '1010';
        return '<tr data-pm-row="' + idx + '" data-pm-acc="' + acc + '">' +
            '<td><input data-pm-f="label" value="' + esc(m.label) + '" style="width:100%"></td>' +
            '<td><input data-pm-f="detailLabel" value="' + esc(m.detailLabel) + '" placeholder="اختياري" style="width:100%"></td>' +
            '<td style="text-align:center"><button type="button" class="btn l s" data-pm-del="' + idx + '" title="حذف الطريقة">حذف</button></td>' +
            '</tr>';
    }

    function esc(v) {
        return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function renderEditor(box) {
        if (!box || box.dataset.aqariPayEditor === '1') return;
        box.dataset.aqariPayEditor = '1';
        var rows = METHODS.map(editorRow).join('');
        box.innerHTML =
            '<div style="border:1px solid #d3cfc6;border-radius:10px;padding:12px 14px;background:#f1efe9;margin-top:14px">' +
            '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">' +
            '<b style="font-size:13px">طرق السداد</b>' +
            '<span title="القايمة دي بتظهر في اختيار طريقة السداد في اليومية وفي تفاصيل القيد. الحقل الإضافي اختياري (زي اسم البنك أو رقم الشيك). تعديلها محتاج صلاحية إدارة طرق السداد." style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border:1px solid #b9b3a6;border-radius:50%;font-size:10px;color:#6b6f76;cursor:help">i</span>' +
            '</div>' +
            '<div style="font-size:11.5px;color:#6b6f76;margin-bottom:8px">القايمة دي بتظهر في اختيار طريقة السداد في اليومية وتفاصيل القيد. الحقل الإضافي اختياري (زي اسم البنك أو رقم الشيك).</div>' +
            '<table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr>' +
            '<th style="text-align:right;padding:4px 6px;color:#6b6f76;font-weight:600">الطريقة</th>' +
            '<th style="text-align:right;padding:4px 6px;color:#6b6f76;font-weight:600">حقل إضافي</th>' +
            '<th></th></tr></thead><tbody id="pmRows">' + rows + '</tbody></table>' +
            '<div style="margin-top:10px;display:flex;gap:8px;align-items:center">' +
            '<button type="button" class="btn l s" id="pmAdd">+ إضافة طريقة</button>' +
            '<button type="button" class="btn g s" id="pmSave">حفظ القايمة</button>' +
            '<span id="pmMsg" style="font-size:11.5px;color:#6b6f76"></span>' +
            '</div></div>';

        box.querySelector('#pmAdd').addEventListener('click', function () {
            var idx = box.querySelectorAll('#pmRows tr').length;
            var tb = box.querySelector('#pmRows');
            tb.insertAdjacentHTML('beforeend', editorRow({ label: '', account: '1010', detailLabel: '' }, idx));
        });
        box.addEventListener('click', function (ev) {
            var del = ev.target.closest ? ev.target.closest('[data-pm-del]') : null;
            if (del) { var tr = del.closest('tr'); if (tr) tr.remove(); }
        });
        box.querySelector('#pmSave').addEventListener('click', function () { saveFromEditor(box); });
    }

    function collectFromEditor(box) {
        var rows = [].slice.call(box.querySelectorAll('#pmRows tr'));
        var out = [];
        rows.forEach(function (tr, i) {
            var label = String((tr.querySelector('[data-pm-f="label"]') || {}).value || '').trim();
            if (!label) return;
            out.push({
                id: 'pm_' + i + '_' + label.replace(/\s+/g, '_').slice(0, 20),
                label: label,
                account: String(tr.getAttribute('data-pm-acc') || '1010'),
                detailLabel: String((tr.querySelector('[data-pm-f="detailLabel"]') || {}).value || '').trim()
            });
        });
        return out;
    }

    async function saveFromEditor(box) {
        var msg = box.querySelector('#pmMsg');
        var list = collectFromEditor(box);
        if (!list.length) { if (msg) msg.textContent = 'لازم طريقة واحدة على الأقل.'; return; }
        if (!canEdit()) { if (msg) msg.textContent = 'مش عندك صلاحية تعديل القايمة.'; return; }
        if (msg) msg.textContent = 'جاري الحفظ...';
        try {
            var cfg = await import('./firebase-config.js');
            var fs = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
            await fs.setDoc(fs.doc(cfg.db, 'settings', 'paymentMethods'), { methods: list, updatedAt: Date.now() }, { merge: true });
            METHODS = clean(list);
            publish();
            if (msg) msg.textContent = 'اتحفظت.';
            box.dataset.aqariPayEditor = '0';
            renderEditor(box);
            rescan();
        } catch (e) {
            if (msg) msg.textContent = 'تعذر الحفظ: ' + (e && e.message ? e.message : e);
        }
    }

    /* ===== التشغيل ===== */
    function rescan() {
        if (!METHODS) return;
        var ca = document.getElementById('bk_ca_m');
        if (ca && ca.tagName === 'SELECT') decorateSelect(ca);
        var ce = document.getElementById('bk_ce_m');
        if (ce) {
            if (ce.tagName === 'SELECT') { if (ce.dataset.aqariPay !== '1') decorateSelect(ce); }
            else decorateInput(ce);
        }
        var box = document.getElementById('payMethodsBox');
        if (box) {
            CAN_EDIT = canEdit();
            if (CAN_EDIT) renderEditor(box);
            else if (box.dataset.aqariPayNotice !== '1') {
                box.dataset.aqariPayNotice = '1';
                box.innerHTML = '<div style="font-size:11.5px;color:#6b6f76;margin-top:10px">طرق السداد بتتظبط من صاحب صلاحية إدارة طرق السداد.</div>';
            }
        }
    }

    function boot() {
        if (scanner) return;
        scanner = new MutationObserver(function () {
            if (boot._t) return;
            boot._t = setTimeout(function () { boot._t = null; rescan(); }, 120);
        });
        scanner.observe(document.body, { childList: true, subtree: true });
        rescan();
    }

    window.aqariPaymentMethods = DEFAULTS.slice();
    window.aqariPayMethodFor = methodFor;
    window.aqariPayReload = function () { return loadMethods(true).then(function () { rescan(); return METHODS; }); };

    function start() {
        loadMethods(false).then(function () {
            boot();
            rescan();
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();

