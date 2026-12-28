/*
 * Runs before the approved admin panel starts (ADR 0010). The design opens on a sample team; on the site only the
 * sign-in steps show until the server says who is signed in and that their device was checked. live/admin.js then
 * opens the page that was asked for.
 */
(() => {
  'use strict';
  const open = ['', '#signin', '#code', '#device', '#recover'];
  window.__farvayWant = location.hash;
  if (!open.includes(location.hash.split('--')[0])) history.replaceState(null, '', '#signin');
  try {
    sessionStorage.removeItem('farvay-admin');
  } catch {
    /* private mode */
  }
})();
