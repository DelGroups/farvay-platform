/*
 * Runs before the approved partner panel starts (ADR 0009). The design opens on sample companies; on the site nothing
 * but the sign-in and joining pages shows until the server says who the partner is. live/partner.js then opens the
 * page that was asked for.
 */
(() => {
  'use strict';
  const open = ['', '#signin', '#code', '#start', '#earn'];
  window.__farvayWant = location.hash;
  if (!open.includes(location.hash.split('--')[0])) history.replaceState(null, '', '#signin');
  try {
    sessionStorage.removeItem('farvay-partner');
  } catch {
    /* private mode */
  }
})();
