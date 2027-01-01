/*
 * Runs before the approved partner panel starts (ADR 0009). The design opens on sample companies; on the site nothing
 * but the sign-in and joining pages shows until the server says who the partner is. live/partner.js then opens the
 * page that was asked for.
 *
 * It also listens first for the sign-in forms (ADR 0037): the page's own preview opens the panel straight from the
 * password form, the Google button and the new-password form. These listeners run before the page's and hand the step
 * to live/partner.js, which opens the panel only after the server says yes.
 */
(() => {
  'use strict';
  const open = ['', '#signin', '#code', '#join', '#sent', '#noaccess', '#forgot', '#newpass', '#lost'];
  window.__farvayWant = location.hash;
  const at = location.hash.split('--')[0];
  // Signed out, the joining story starts at "Join as a company".
  if (at === '#start' || at === '#earn') history.replaceState(null, '', '#join');
  else if (!open.includes(at)) history.replaceState(null, '', '#signin');
  try {
    sessionStorage.removeItem('farvay-partner');
  } catch {
    /* private mode */
  }
  const hand = (e, what) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (typeof window.__partnerSign === 'function') window.__partnerSign(what, e.target);
  };
  addEventListener(
    'submit',
    (e) => {
      const id = e.target && e.target.id;
      if (id === 'f-pass' || id === 'f-new') hand(e, id === 'f-pass' ? 'password' : 'newpassword');
    },
    true,
  );
  addEventListener(
    'click',
    (e) => {
      const g = e.target instanceof Element && e.target.closest('[data-pw-google]');
      if (g) hand(e, 'google');
    },
    true,
  );
})();
