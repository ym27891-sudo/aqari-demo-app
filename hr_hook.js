/* الموارد البشرية: ربط شاشة hr.html وشاشة «إجازاتي» (leave.html) بالنظام من غير تعديل الملفات الكبيرة.
   1) خانة صلاحية "canManageHR" لشاشة الموارد البشرية، وخانة "canRequestLeave" لطلب الإجازة من الملف الشخصي.
   2) زر «الموارد البشرية» للأدمن ولمن رتبته معاها الصلاحية بس.
   3) زر «إجازاتي» لكل الموظفين (بيتقفل لو الصلاحية اتشالت من شاشة الرتب).
   حذف الملف ده وسطره من index.html يشيل الربط كله. مفيش أي ملف تاني بيعتمد عليه. */
(function () {
    var KEY = 'canManageHR', CHK = 'chk_hr_manage';
    var KEY2 = 'canRequestLeave', CHK2 = 'chk_leave_req';
    function patchPerms() {
        if (window.ROLE_PERMISSION_MAP) {
            if (!window.ROLE_PERMISSION_MAP[CHK]) window.ROLE_PERMISSION_MAP[CHK] = KEY;
            if (!window.ROLE_PERMISSION_MAP[CHK2]) window.ROLE_PERMISSION_MAP[CHK2] = KEY2;
        }
        var g = window.getDefaultPermissions;
        if (typeof g === 'function' && !g.__hr) {
            var w = function () {
                var p = g.apply(this, arguments);
                if (p && p[KEY] === undefined) p[KEY] = false;
                if (p && p[KEY2] === undefined) p[KEY2] = true;
                return p;
            };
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
        var l2 = document.createElement('label');
        l2.className = lab.className;
        l2.title = 'إجازاتي: الموظف يطلب إجازة من ملفه الشخصي، والتيم ليدر يعتمد طلبات فريقه، وبعدها الموارد البشرية تعتمد وتخصم من الرصيد';
        l2.innerHTML = '<input type="checkbox" id="' + CHK2 + '" class="role-chk"> طلب إجازة من الملف الشخصي (إجازاتي) واعتماد طلبات فريقه';
        l.after(l2);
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
    function addLeaveButton() {
        var b = document.getElementById('leaveMainBtn');
        if (b) return b;
        var anchor = document.getElementById('hrMainBtn') || document.getElementById('financeMainBtn');
        if (!anchor) return null;
        b = document.createElement('button');
        b.id = 'leaveMainBtn';
        b.className = 'hidden erp-nav-btn';
        b.title = 'إجازاتي: اطلب إجازة من ملفك، وشوف رصيدك، واعتمد طلبات فريقك';
        b.textContent = 'إجازاتي';
        b.onclick = function () { window.location.href = 'leave.html'; };
        anchor.after(b);
        return b;
    }
    function rolePerms() {
        var role = String(window.currentUserRole || '').trim();
        if (!role) return null;
        if (role === 'admin') return { admin: true };
        var store = Array.isArray(window.rolesStore) ? window.rolesStore : [];
        var r = store.find(function (x) { return x.name === role; });
        if (r) return r.perms || {};
        /* نسخ أقدم (زي نسخة الموظفين والديمو) مالهاش شاشة رتب ولا store في الصفحة:
           بنحكم بالرتبة نفسها، وأي حساب مستخدم غير معلّق بيشوف «إجازاتي». */
        if (!store.length && !['pending', 'customer', 'client', 'blocked'].includes(role.toLowerCase())) return { legacy: true };
        return null;
    }
    function refresh() {
        patchPerms(); addCheckbox();
        var perms = rolePerms();
        var b = addButton(); if (b) { var ok = !!(perms && (perms.admin || perms[KEY])); b.classList.toggle('hidden', !ok); b.classList.toggle('flex', ok); }
        var lv = addLeaveButton(); if (lv) { var ok2 = !!(perms && (perms.admin || perms.legacy || perms[KEY2] !== false)); lv.classList.toggle('hidden', !ok2); lv.classList.toggle('flex', ok2); }
    }
    var n = 0, t = setInterval(function () { n++; try { refresh(); } catch (e) {} if (n > 120) clearInterval(t); }, 1000);
    refresh();
})();
