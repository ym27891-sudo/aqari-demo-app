/* demo-payments.js — طرق السداد القابلة للتخصيص (نسخة تجريبية) */
(function () {
  var DEFAULT_METHODS = [
    { id: 'cash', label: 'كاش (نقدي)', account: '1010', detailLabel: '' },
    { id: 'bank', label: 'تحويل بنكي', account: '1020', detailLabel: 'اسم البنك' },
    { id: 'cheque', label: 'شيك', account: '1020', detailLabel: 'رقم الشيك' },
    { id: 'wallet', label: 'محفظة إلكترونية', account: '1010', detailLabel: 'رقم المحفظة' }
  ];
  var METHODS = null;

  function readMethods(data) {
    if (data && Array.isArray(data.methods) && data.methods.length) return data.methods;
    return DEFAULT_METHODS;
  }

  async function loadMethods() {
    if (METHODS) return METHODS;
    try {
      var cfg = await import('./firebase-config.js');
      var fs = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
      var snap = await fs.getDoc(fs.doc(cfg.db, 'settings', 'paymentMethods'));
      METHODS = readMethods(snap.exists() ? snap.data() : null);
    } catch (e) {
      METHODS = DEFAULT_METHODS;
    }
    window.aqariPaymentMethods = METHODS;
    return METHODS;
  }

  function detailInput(select) {
    var id = select.id + '_detail';
    var existing = document.getElementById(id);
    if (existing) return existing;
    var wrap = document.createElement('div');
    wrap.id = id + '_wrap';
    wrap.style.cssText = 'margin-top:6px;display:none';
    var label = document.createElement('label');
    label.id = id + '_label';
    label.style.cssText = 'display:block;font-size:10px;color:#94a3b8;margin-bottom:2px';
    var input = document.createElement('input');
    input.id = id;
    input.type = 'text';
    input.className = select.className;
    input.style.cssText = 'width:100%;text-align:right';
    wrap.appendChild(label);
    wrap.appendChild(input);
    select.parentNode.insertBefore(wrap, select.nextSibling);
    return input;
  }

  function syncDetail(select, methods) {
    var chosen = methods.filter(function (m) { return m.label === select.value; })[0];
    var input = detailInput(select);
    var wrap = document.getElementById(input.id + '_wrap');
    var label = document.getElementById(input.id + '_label');
    var needs = !!(chosen && chosen.detailLabel);
    wrap.style.display = needs ? 'block' : 'none';
    if (needs) {
      label.textContent = chosen.detailLabel + ' (اختياري)';
      input.placeholder = chosen.detailLabel + ' (اختياري)';
    }
    var bank = document.getElementById('bankNameInput');
    var bankWrap = document.getElementById('bankNameWrapper');
    if (bank) bank.value = (select.value.indexOf('تحويل') === 0) ? input.value : '';
    if (bankWrap) bankWrap.style.display = 'none';
    return input;
  }

  function decorate(select, methods) {
    if (!select || select.dataset.aqariPay === '1') return;
    select.dataset.aqariPay = '1';
    var current = select.value;
    select.innerHTML = '';
    methods.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.label;
      o.textContent = m.label;
      select.appendChild(o);
    });
    if (current && methods.some(function (m) { return m.label === current; })) select.value = current;
    select.addEventListener('change', function () { syncDetail(select, methods); });
    var input = syncDetail(select, methods);
    input.addEventListener('input', function () {
      var bank = document.getElementById('bankNameInput');
      if (bank && select.value.indexOf('تحويل') === 0) bank.value = input.value;
    });
  }

  async function run() {
    var methods = await loadMethods();
    ['downPaymentMethod', 'res_booking_method'].forEach(function (id) {
      decorate(document.getElementById(id), methods);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(run, 400); });
  else setTimeout(run, 400);
  setTimeout(run, 2500);
})();
