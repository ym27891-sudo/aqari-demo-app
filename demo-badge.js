/* demo-badge.js — لافتة النسخة التجريبية للصفحات المستقلة (بدون أي اتصال بقاعدة البيانات) */
(function () {
  function badge() {
    if (document.getElementById('aqari-demo-badge')) return;
    try { if (localStorage.getItem('aqari_demo_badge_closed') === '1') return; } catch (e) {}
    var st = document.createElement('style');
    st.textContent = "#aqari-demo-badge{position:fixed;bottom:14px;inset-inline-start:14px;z-index:2147483000;direction:rtl;font-family:'Cairo',system-ui,sans-serif;background:#f1efe9;border:1px solid #d3cfc6;border-inline-start:3px solid #4f6f8f;border-radius:10px;padding:7px 10px;max-width:250px;box-shadow:0 4px 14px rgba(0,0,0,.08);color:#3b3a36;line-height:1.5}#aqari-demo-badge .t{font-weight:800;font-size:11.5px;color:#4f6f8f;margin-bottom:2px}#aqari-demo-badge .s{font-size:10px;color:#6b6862}#aqari-demo-badge .l{font-size:9.5px;margin-top:6px;padding-top:6px;border-top:1px solid #d3cfc6;font-family:ui-monospace,monospace;color:#3b3a36;direction:ltr;text-align:left}#aqari-demo-badge .x{position:absolute;top:4px;inset-inline-end:6px;border:0;background:transparent;color:#8d897f;font-size:14px;cursor:pointer;padding:4px}#aqari-demo-badge.mini{max-width:none;padding:6px 12px;border-radius:999px}#aqari-demo-badge.mini .s,#aqari-demo-badge.mini .l{display:none}#aqari-demo-badge.mini .t{margin:0;font-size:11.5px}";
    document.head.appendChild(st);
    var d = document.createElement('div');
    d.id = 'aqari-demo-badge';
    d.innerHTML = '<button class="x" title="إغلاق اللافتة (مش هترجع تاني على الجهاز ده)" aria-label="إغلاق اللافتة">×</button><div class="t">نسخة تجريبية — بيانات وهمية</div><div class="s">كل الأسماء والأرقام والعقارات هنا وهمية للعرض فقط، وأي تعديل عليها لا يمس النظام الحقيقي.</div><div class="l">demo@aqari.app · AqariDemo2026</div>';
    d.querySelector('.x').addEventListener('click', function () { try { localStorage.setItem('aqari_demo_badge_closed', '1'); } catch (e) {} d.remove(); });
    document.body.appendChild(d);
  }
  if (document.body) badge(); else document.addEventListener('DOMContentLoaded', badge);
  try { document.title = document.title + ' — نسخة تجريبية'; } catch (e) {}
})();

/* شريط التجربة (العد التنازلي وزر التجديد) اتشال من الديمو عمداً: شركة بتقيّم النسخة ما تشوفش عد تنازلي للانتهاء. */
