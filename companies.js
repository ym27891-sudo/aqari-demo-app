/* companies.js — شيب "الشركة الحالية" في أعلى القائمة الجانبية (نسخة تجريبية، بيانات وهمية).
   شاشة الشركات اتشالت من الديمو (بقت في حساب الصيانة)، فالشيب هنا للعرض بس: بيعرض اسم الشركة النشطة. */
(function () {
  if (window.aqariPaintCompanyChip) return;
  var CSS = 'aqari-companies-css';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  function css() {
    if (document.getElementById(CSS)) return;
    var st = document.createElement('style'); st.id = CSS;
    st.textContent = '#aqCoChip{display:inline-flex;align-items:center;gap:6px;background:#f7f5ef;border:1px solid #d3cfc6;border-radius:999px;padding:4px 10px;font-family:Cairo,system-ui,sans-serif;direction:rtl;font-size:11.5px;font-weight:700;color:#3b3a36;line-height:1.6;white-space:nowrap;text-transform:none;font-style:normal}' +
      '#aqCoChip .ic{width:7px;height:7px;border-radius:50%;background:#4f6f8f;flex:0 0 auto}';
    document.head.appendChild(st);
  }

  function paintChip() {
    try {
      css();
      var host = document.getElementById('aqCoChipHost') || document.getElementById('aqSideTop');
      if (!host) return;
      var name = '';
      try { name = localStorage.getItem('aqari_active_company_name') || ''; } catch (e) {}
      var chip = document.getElementById('aqCoChip');
      if (!chip) {
        chip = document.createElement('span');
        chip.id = 'aqCoChip';
        host.appendChild(chip);
      }
      chip.title = 'الشركة الحالية في النسخة التجريبية';
      chip.innerHTML = '<span class="ic"></span><span>' + esc(name || 'الشركة الحالية') + '</span>';
    } catch (e) {}
  }

  window.aqariPaintCompanyChip = paintChip;
  var tries = 0;
  function poll() { paintChip(); if (++tries < 20) setTimeout(poll, 1500); }
  window.addEventListener('aqari-perms-ready', function () { tries = 0; setTimeout(poll, 600); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(paintChip, 800); setTimeout(poll, 1400); });
  else { setTimeout(paintChip, 800); setTimeout(poll, 1400); }
})();
