/*
 * Tours in the search bar of Home and Baku (served in by lib/design.ts withLiveMenu; the approved bar had three choices).
 * The form works on its own: it sends tour, day and people to /baku/tours, which opens that tour. This script only:
 * - lets the form go to the tour page (the design's own handler would say "the next page is designed after this one"),
 * - shows the chosen day in words, as the bar's other dates do, and starts it on the next Saturday,
 * - moves between the four choices with the arrow keys (the design counts three),
 * - opens Tours when the address says ?service=tours.
 */
(() => {
  'use strict';
  const form = document.querySelector('.form[data-f="tour"]');
  const tab = document.querySelector('.ctabs [data-t="tour"]');
  if (!form || !tab) return;
  const day = form.querySelector('input[name="day"]');
  const two = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const sat = new Date();
  sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7));
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  day.min = iso(tomorrow);
  if (!day.value) day.value = iso(sat);
  const words = () => {
    const d = day.value && new Date(`${day.value}T12:00`);
    day.previousElementSibling.textContent = d && !isNaN(d) ? d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '') : 'Any day';
  };
  words();
  day.addEventListener('change', words);
  day.addEventListener('click', () => {
    try {
      day.showPicker();
    } catch {
      /* older browsers open their own picker */
    }
  });

  // Before the design's submit handler: let the browser send the form to /baku/tours.
  document.addEventListener(
    'submit',
    (e) => {
      if (e.target === form) e.stopImmediatePropagation();
    },
    true,
  );

  // Four choices for the arrow keys.
  document.addEventListener(
    'keydown',
    (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      const bar = e.target instanceof Element && e.target.closest('.ctabs');
      if (!d || !bar) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const b = [...bar.querySelectorAll('button[role="tab"]')];
      const next = b[(b.indexOf(document.activeElement) + d + b.length) % b.length];
      next.focus();
      next.click();
    },
    true,
  );

  if (new URLSearchParams(location.search).get('service') === 'tours') setTimeout(() => tab.click(), 700);
})();
