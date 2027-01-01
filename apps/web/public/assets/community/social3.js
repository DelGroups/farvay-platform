/* Lobby shell: the header is clear over the photo and white below it; the three parts share one set of tabs. */
(function () {
  'use strict';
  var D = document, HERO = { community: 1, discover: 1, sharing: 1 };
  function view() { var v = (location.hash || '#community').slice(1); return D.getElementById(v) ? v : 'community'; }
  function bar() {
    var hero = D.getElementById('hero'), on = !!HERO[view()];
    D.body.classList.toggle('over', on && window.scrollY < hero.offsetHeight - 120);
  }
  function tabs() {
    var v = view();
    Array.prototype.forEach.call(D.querySelectorAll('[data-cn]'), function (a) { if (a.dataset.cn === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    bar();
  }
  window.addEventListener('scroll', bar, { passive: true });
  window.addEventListener('hashchange', tabs);
  tabs();
})();
