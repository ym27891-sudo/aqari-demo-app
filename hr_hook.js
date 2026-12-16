/* الموارد البشرية: ربط الشاشة الجديدة (hr.html) بالنظام من غير تعديل الملفات الكبيرة.
   1) خانة صلاحية "canManageHR" في شاشة الرتب (مع تلميح).
   2) زرار «الموارد البشرية» في الشريط العلوي: للأدمن ولمن رتبته معاها الصلاحية بس.
   حذف الملف ده وسطره من index.html يشيل الربط كله. مفيش أي ملف تاني بيعتمد عليه. */
(function () {
    var KEY = 'canManageHR', CHK = 'chk_hr_manage';
    function patchPerms() {
        if (window.ROLE_PERMISSION_MAP && !window.ROLE_PERMISSION_MAP[CHK]) window.ROLE_PERMISSION_MAP[CHK] = KEY;
        var g = window.getDefaultPermissions;
        if (typeof g === 'function' && !g.__hr) {
            var w = function () { var p = g.apply(this, arguments); if (p && p[KEY] === undefined) p[KEY] = false; return p; };
            w.__hr = true; window.getDefaultPermissions = w;
        }
    }
    function addCheckbox() {
        if (document.getElementById(CHK)) return true;
        var base = document.getElementById('chk_hr_records');
        if (!base) return false;
        var lab = base.closest('label'); if (!lab) return false;
        var l = document.createElement('label');
        l.className = lab.className;
        l.title = 'الموارد البشرية: دخول شاشة الموارد البشرية بالكامل (الموظفين، الحضور والانصراف، الإجازات، ملخص المرتبات) وإدارة بياناتها واستيراد ملف جهاز البصمة';
        l.innerHTML = '<input type="checkbox" id="' + CHK + '" class="role-chk"> دخول وإدارة شاشة الموارد البشرية (الموظفين والحضور والإجازات)';
        lab.after(l);
        return true;
    }
    function addButton() {
        var b = document.getElementById('hrMainBtn');
        if (b) return b;
        var fin = document.getElementById('financeMainBtn');
        if (!fin) return null;
        b = document.createElement('button');
        b.id = 'hrMainBtn';
        b.className = 'hidden erp-nav-btn';
        b.title = 'الموارد البشرية: ملف الموظفين والحضور والانصراف والإجازات';
        b.textContent = 'الموارد البشرية';
        b.onclick = function () { window.location.href = 'hr.html'; };
        fin.after(b);
        return b;
    }
    function allowed() {
        var role = String(window.currentUserRole || '').trim();
        if (!role) return false;
        if (role === 'admin') return true;
        var store = Array.isArray(window.rolesStore) ? window.rolesStore : [];
        var r = store.find(function (x) { return x.name === role; });
        return !!(r && r.perms && r.perms[KEY]);
    }
    function refresh() {
        patchPerms(); addCheckbox();
        var b = addButton(); if (!b) return;
        var ok = allowed();
        b.classList.toggle('hidden', !ok);
        b.classList.toggle('flex', ok);
    }
    var n = 0, t = setInterval(function () { n++; refresh(); if (n > 120) clearInterval(t); }, 1000);
    refresh();
})();
