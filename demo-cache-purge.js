/* يمسح كاش البيانات القديم مرة واحدة لكل نسخة جديدة، عشان الأرقام الجديدة تظهر على أي جهاز فتح الديمو قبل كده */
(function () {
  try {
    var REV = '20261208aq';
    if (localStorage.getItem('aq_demo_cache_rev') === REV) return;
    Object.keys(localStorage).forEach(function (k) {
      if (k.indexOf('aqari_fcache_') === 0 || k.indexOf('aqari_sold_booked_cache_') === 0 || k.indexOf('aqari_radar_persistent') === 0) localStorage.removeItem(k);
    });
    localStorage.setItem('aq_demo_cache_rev', REV);
  } catch (e) {}
})();
