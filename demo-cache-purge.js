/* يمسح كاش البيانات القديم مرة واحدة لكل نسخة جديدة، عشان الأرقام الجديدة تظهر على أي جهاز فتح الديمو قبل كده */
(function () {
  try {
    var REV = '20261228a';
    if (localStorage.getItem('aq_demo_cache_rev') === REV) return;
    // ملاحظة: مفاتيح الديمو متسمّاة بالبادئة aqari_demo1e387:: فالبحث لازم يكون includes مش startsWith
    Object.keys(localStorage).forEach(function (k) {
      if (k.indexOf('aqari_fcache_') !== -1 ||
          k.indexOf('aqari_sold_booked_cache_') !== -1 ||
          k.indexOf('aqari_radar_persistent') !== -1 ||
          k.indexOf('aqari_ops_data_cache') !== -1 ||
          k.indexOf('aqari_last_delta') !== -1 ||
          k.indexOf('aqari_fcache_index') !== -1) localStorage.removeItem(k);
    });
    // قائمة الوحدات القديمة كانت بتعيش في sessionStorage وتفضل بعد الريفريش
    try {
      Object.keys(sessionStorage).forEach(function (k) {
        if (k.indexOf('realstate_properties_cache') !== -1 || k.indexOf('aqari_') !== -1) sessionStorage.removeItem(k);
      });
    } catch (e) {}
    localStorage.setItem('aq_demo_cache_rev', REV);
  } catch (e) {}
})();
