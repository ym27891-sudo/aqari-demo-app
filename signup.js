/* signup.js — تسجيل بالإيميل وتجربة مجانية ١٤ يوم (نسخة تجريبية).
   الشاشة على صفحة الدخول بس: بتعمل شركة وهمية في مجموعة companies بمشروع الديمو،
   وبعدها بتفتح النسخة التجريبية. مفيش أي حساب حقيقي بيتعمل ومفيش بيانات حقيقية. */
(function () {
  if (window.aqariSignupOpen) return;
  var INK = '#3b3a36', MUT = '#6b6862', BRD = '#d3cfc6', BG = '#f7f5ef', ACC = '#4f6f8f';
  var CSS = 'aqari-signup-css';
  var TRIAL_DAYS = 14;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; });
  }

  function slugify(s) {
    return String(s || '').trim().toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || ('company-' + Date.now().toString(36));
  }

  function css() {
    if (document.getElementById(CSS)) return;
    var st = document.createElement('style');
    st.id = CSS;
    st.textContent =
      '#aqSignWrap{position:fixed;inset:0;z-index:2147483000;background:rgba(35,32,28,.45);display:flex;align-items:center;justify-content:center;direction:rtl;font-family:Cairo,system-ui,sans-serif;padding:16px}' +
      '#aqSignWrap .su-card{width:min(560px,96vw);max-height:92vh;overflow:auto;background:' + BG + ';border:1px solid ' + BRD + ';border-radius:16px;box-shadow:0 20px 50px rgba(0,0,0,.22)}' +
      '#aqSignWrap .su-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:16px 18px;border-bottom:1px solid #e2ddd2;background:#fbf9f4}' +
      '#aqSignWrap h3{margin:0;font-size:16px;color:' + INK + '}' +
      '#aqSignWrap .su-sub{font-size:11.5px;color:' + MUT + ';margin-top:4px;font-weight:600;line-height:1.7}' +
      '#aqSignWrap .su-x{border:0;background:#ece7db;border-radius:8px;width:30px;height:30px;font-size:16px;cursor:pointer;color:' + MUT + '}' +
      '#aqSignWrap .su-body{padding:16px 18px}' +
      '#aqSignWrap .row{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px}' +
      '#aqSignWrap .f{flex:1;min-width:180px}' +
      '#aqSignWrap label{display:block;font-size:11.5px;font-weight:800;color:' + MUT + ';margin-bottom:4px}' +
      '#aqSignWrap input{width:100%;box-sizing:border-box;border:1px solid ' + BRD + ';border-radius:10px;padding:9px 11px;font-family:inherit;font-size:13px;color:' + INK + ';background:#fff}' +
      '#aqSignWrap .hint{font-size:11px;color:' + MUT + ';font-weight:600;margin-top:4px}' +
      '#aqSignWrap .msg{font-size:12px;font-weight:800;color:#8a5a1f;min-height:18px;margin:6px 0}' +
      '#aqSignWrap .su-go{width:100%;border:0;border-radius:11px;background:' + ACC + ';color:#fff;font-family:inherit;font-weight:800;font-size:13.5px;padding:11px;cursor:pointer}' +
      '#aqSignWrap .su-go:hover{background:#44617c}' +
      '#aqSignWrap .su-note{font-size:11px;color:' + MUT + ';font-weight:600;margin-top:10px;line-height:1.7;border-top:1px solid #e2ddd2;padding-top:10px}' +
      '#aqSignWrap .ok{display:none}' +
      '#aqSignWrap .ok.on{display:block}' +
      '#aqSignWrap .ok .big{font-size:15px;font-weight:800;color:#40634a;margin-bottom:6px}' +
      '#aqSignWrap .ok .line{font-size:12.5px;color:' + INK + ';margin:4px 0}' +
      '#aqSignWrap .ok .mono{font-family:ui-monospace,monospace;direction:ltr;text-align:left;background:#fff;border:1px solid ' + BRD + ';border-radius:9px;padding:7px 10px;font-size:12px;margin:8px 0}' +
      '#aqSignWrap .ok .su-go{margin-top:8px}' +
      '#aqSignupBtn{display:block;width:100%;margin-top:8px;border:1px dashed #b9b3a6;background:#f7f5ef;border-radius:11px;padding:9px;font-family:Cairo,system-ui,sans-serif;font-size:12.5px;font-weight:800;color:#4a463f;cursor:pointer}' +
      '#aqSignupBtn:hover{background:#f1efe9;border-color:#9d9a90}' ;
    document.head.appendChild(st);
  }

  async function fs() {
    var cfg = await import('./firebase-config.js');
    var m = await import('https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js');
    return { db: cfg.db, collection: m.collection, addDoc: m.addDoc };
  }

  function open() {
    css();
    if (document.getElementById('aqSignWrap')) return;
    var wrap = document.createElement('div');
    wrap.id = 'aqSignWrap';
    wrap.innerHTML =
      '<div class="su-card">' +
        '<div class="su-top"><div><h3>ابدأ تجربة مجانية ١٤ يوم</h3>' +
          '<div class="su-sub">نسخة كاملة لشركتك، من غير بطاقة. الشاشة دي على النسخة التجريبية وكل البيانات وهمية.</div></div>' +
          '<button class="su-x" aria-label="إغلاق" title="إغلاق شاشة التسجيل">×</button></div>' +
        '<div class="su-body">' +
          '<div class="form">' +
            '<div class="row"><div class="f"><label>اسم الشركة</label><input id="suCompany" placeholder="شركة تجريبية للعقارات" title="اسم الشركة اللي هتظهر في النسخة"></div>' +
              '<div class="f"><label>اسمك</label><input id="suName" placeholder="اسمك" title="اسم مالك الحساب"></div></div>' +
            '<div class="row"><div class="f"><label>الإيميل</label><input id="suEmail" dir="ltr" placeholder="you@example.com" title="إيميل الدخول"></div>' +
              '<div class="f"><label>الموبايل</label><input id="suPhone" dir="ltr" placeholder="01xxxxxxxxx" title="رقم الموبايل للتواصل"></div></div>' +
            '<div class="row"><div class="f"><label>كلمة السر</label><input id="suPass" type="password" dir="ltr" placeholder="٨ حروف على الأقل" title="كلمة سر النسخة"></div></div>' +
            '<div class="msg" id="suMsg"></div>' +
            '<button class="su-go" id="suGo" title="إنشاء النسخة التجريبية وفتحها">ابدأ التجربة المجانية</button>' +
            '<div class="su-note">التجربة ١٤ يوم وبتنتهي لوحدها، والعد التنازلي بيظهر فوق في كل الشاشات مع زر تجديد. في النسخة التجريبية الحساب مش بيتعمل على السيرفر: بنجهّز شركة وهمية بنفس بيانات الشاشة وندخلك على النسخة.</div>' +
          '</div>' +
          '<div class="ok" id="suOk">' +
            '<div class="big">نسختك جاهزة</div>' +
            '<div class="line" id="suOkName"></div>' +
            '<div class="line" id="suOkTrial"></div>' +
            '<div class="mono" id="suOkUrl"></div>' +
            '<div class="line">العد التنازلي للاشتراك ظاهر فوق في كل الشاشات، وأول ما يفضل ٧ أيام بيتحول للون التنبيه.</div>' +
            '<button class="su-go" id="suEnter" title="الدخول على النسخة التجريبية الجديدة">دخول النسخة الآن</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    wrap.querySelector('.su-x').onclick = function () { wrap.remove(); };
    wrap.querySelector('#suGo').onclick = function () { submit(wrap); };
  }

  async function submit(wrap) {
    var company = (wrap.querySelector('#suCompany').value || '').trim();
    var name = (wrap.querySelector('#suName').value || '').trim();
    var email = (wrap.querySelector('#suEmail').value || '').trim();
    var phone = (wrap.querySelector('#suPhone').value || '').trim();
    var pass = wrap.querySelector('#suPass').value || '';
    var msg = wrap.querySelector('#suMsg');
    if (company.length < 3) { msg.textContent = 'اكتب اسم الشركة (٣ حروف على الأقل).'; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'الإيميل مش صحيح.'; return; }
    if (!/^[0-9+\-\s]{8,}$/.test(phone)) { msg.textContent = 'رقم الموبايل مش صحيح.'; return; }
    if (pass.length < 8) { msg.textContent = 'كلمة السر لازم ٨ حروف على الأقل.'; return; }
    msg.textContent = 'جاري تجهيز النسخة…';
    var slug = slugify(company);
    var ends = Date.now() + TRIAL_DAYS * 86400000;
    try {
      /* النسخة التجريبية: مفيش حساب بيتعمل على السيرفر. بنجهز شركة وهمية على الجهاز
         (شاشة الشركات بتقراها وتدمجها مع شركات الديمو) وندخل على النسخة. */
      var id = 'co-signup-' + Date.now().toString(36);
      var rec = {
        id: id, name: company, slug: slug, plan: 'trial', status: 'active',
        trialEndsAt: ends, ownerName: name, ownerEmail: email, ownerPhone: phone,
        usersCount: 1, createdAt: Date.now(), source: 'signup', isDemo: true, local: true
      };
      try {
        var list = JSON.parse(localStorage.getItem('aqari_local_companies') || '[]');
        if (!(list instanceof Array)) list = [];
        list = list.filter(function (x) { return x && x.slug !== slug; });
        list.push(rec);
        localStorage.setItem('aqari_local_companies', JSON.stringify(list));
      } catch (e) {}
      try { localStorage.setItem('aqari_active_company', id); localStorage.setItem('aqari_active_company_name', company); } catch (e) {}
      msg.textContent = '';
      wrap.querySelector('.form').style.display = 'none';
      wrap.querySelector('#suOkName').textContent = 'الشركة: ' + company + ' — المالك: ' + name;
      wrap.querySelector('#suOkTrial').textContent = 'التجربة المجانية: ١٤ يوم (بتنتهي ' + new Date(ends).toLocaleDateString('ar-EG') + ')';
      wrap.querySelector('#suOkUrl').textContent = slug + '.aqari.app';
      wrap.querySelector('#suOk').classList.add('on');
      wrap.querySelector('#suEnter').onclick = function () { enter(); };
      if (typeof window.aqariPaintCompanyChip === 'function') window.aqariPaintCompanyChip();
    } catch (e) {
      msg.textContent = 'مقدرتش أجهز النسخة. جرب تاني.';
    }
  }

  function enter() {
    var wrap = document.getElementById('aqSignWrap');
    if (wrap) wrap.remove();
    var e = document.getElementById('loginEmail'), p = document.getElementById('loginPass');
    if (!e || !p) { window.location.reload(); return; }
    var setv = function (el, v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    setv(e, 'demo@aqari.app'); setv(p, 'AqariDemo2026');
    var sub = e.form && e.form.querySelector('button[type=submit]');
    if (sub) sub.click(); else window.location.reload();
  }

  function mount() {
    var email = document.getElementById('loginEmail');
    if (!email || !email.form || document.getElementById('aqSignupBtn')) return;
    var sub = email.form.querySelector('button[type=submit]');
    if (!sub) return;
    css();
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'aqSignupBtn';
    b.title = 'تسجيل بالإيميل وتجربة مجانية ١٤ يوم لشركتك (نسخة تجريبية)';
    b.textContent = 'لسه مش مشترك؟ ابدأ تجربة مجانية ١٤ يوم';
    b.onclick = open;
    sub.parentNode.insertBefore(b, sub.nextSibling);
  }

  window.aqariSignupOpen = open;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(mount, 900); setTimeout(mount, 2600); });
  else { setTimeout(mount, 900); setTimeout(mount, 2600); }
})();
