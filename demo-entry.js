// demo-entry.js: شاشة الدخول فاضلة زي ما هي. الإيميل والباسورد متعبيين بحساب المدير التجريبي،
// وفيه ٣ أزرار دخول بضغطة واحدة (مدير / محاسب / مبيعات). للديمو بس، والحسابات وهمية.
(function () {
    var PASS = 'AqariDemo2026';
    var ROLES = [['demo@aqari.app', 'ادخل كمدير'], ['hazem.demo@aqari.app', 'ادخل كمحاسب'], ['ahmed.demo@aqari.app', 'ادخل كمبيعات']];
    function setv(el, v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    function prefill() {
        var e = document.getElementById('loginEmail'), p = document.getElementById('loginPass');
        if (!e || !p || document.getElementById('demoEnterRow')) return;
        var sub = e.form && e.form.querySelector('button[type=submit]');
        if (!sub) return;
        setv(e, ROLES[0][0]); setv(p, PASS);
        var row = document.createElement('div'); row.id = 'demoEnterRow';
        row.style.cssText = 'display:flex;gap:6px;margin-bottom:8px;direction:rtl';
        ROLES.forEach(function (r, i) {
            var b = document.createElement('button'); b.type = 'button'; b.textContent = r[1]; b.title = 'يملا بيانات الحساب التجريبي ويدخل مباشرة';
            b.style.cssText = 'flex:1;padding:9px 6px;border-radius:10px;font-weight:700;font-size:12px;cursor:pointer;border:1px solid #4f6f8f;' + (i === 0 ? 'background:#4f6f8f;color:#fff' : 'background:#f1efe9;color:#3b3a36');
            b.onclick = function () { setv(e, r[0]); setv(p, PASS); sub.click(); };
            row.appendChild(b);
        });
        sub.parentNode.insertBefore(row, sub);
    }
    new MutationObserver(prefill).observe(document.documentElement, { childList: true, subtree: true });
    prefill();
})();
