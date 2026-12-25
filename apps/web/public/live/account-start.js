/*
 * Runs before the approved account page starts (ADR 0006). The design opens with a sample traveller already signed in;
 * on the real site nobody is signed in until the server says so, and no sample person's details are shown.
 * live/account.js then fills in the real account.
 */
(() => {
  'use strict';
  let s = {};
  try {
    s = JSON.parse(sessionStorage.getItem('farvay-account') || '{}');
  } catch {
    s = {};
  }
  const clean = {
    in: false,
    name: '',
    email: '',
    phone: '',
    land: '',
    google: false,
    dev: [],
    trav: [],
    mems: [],
    off: [],
    off2: {},
    done: [],
    show: '',
    line: '',
    log: [],
  };
  // Settings the traveller chose on this device (notifications, cookies) stay; who they are comes from the server.
  try {
    sessionStorage.setItem('farvay-account', JSON.stringify({ ...s, ...clean }));
  } catch {
    /* private mode */
  }
  window.__farvayWant = location.hash;
})();
