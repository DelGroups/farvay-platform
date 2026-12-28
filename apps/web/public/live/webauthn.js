/*
 * Device check (passkey) in the browser for the admin panel (ADR 0010): face, fingerprint or screen lock.
 * Talks to the Better Auth passkey endpoints; the browser's own WebAuthn does the cryptography.
 */
(() => {
  'use strict';
  const b64u = {
    toBuf: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)).buffer,
    fromBuf: (b) =>
      btoa(String.fromCharCode(...new Uint8Array(b)))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, ''),
  };
  async function call(method, url, body) {
    const r = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      const e = new Error((data && (data.message || (data.error && data.error.message))) || `Error ${r.status}`);
      e.status = r.status;
      e.code = data && (data.code || (data.error && data.error.code));
      throw e;
    }
    return data;
  }
  const cred = (c) => ({ ...c, id: b64u.toBuf(c.id) });

  /** Adds this device for the signed-in team member. */
  async function addDevice(name) {
    const o = await call('GET', '/api/auth/passkey/generate-register-options');
    const pk = await navigator.credentials.create({
      publicKey: {
        ...o,
        challenge: b64u.toBuf(o.challenge),
        user: { ...o.user, id: b64u.toBuf(o.user.id) },
        excludeCredentials: (o.excludeCredentials || []).map(cred),
      },
    });
    const r = pk.response;
    return call('POST', '/api/auth/passkey/verify-registration', {
      name: name || 'This device',
      response: {
        id: pk.id,
        rawId: b64u.fromBuf(pk.rawId),
        type: pk.type,
        clientExtensionResults: pk.getClientExtensionResults(),
        authenticatorAttachment: pk.authenticatorAttachment || undefined,
        response: {
          clientDataJSON: b64u.fromBuf(r.clientDataJSON),
          attestationObject: b64u.fromBuf(r.attestationObject),
          transports: r.getTransports ? r.getTransports() : [],
        },
      },
    });
  }

  /** Confirms on a device already added: opens the panel, or renews the check before a sensitive action. */
  async function confirmDevice() {
    const o = await call('GET', '/api/auth/passkey/generate-authenticate-options');
    const pk = await navigator.credentials.get({
      publicKey: { ...o, challenge: b64u.toBuf(o.challenge), allowCredentials: (o.allowCredentials || []).map(cred) },
    });
    const r = pk.response;
    return call('POST', '/api/auth/passkey/verify-authentication', {
      response: {
        id: pk.id,
        rawId: b64u.fromBuf(pk.rawId),
        type: pk.type,
        clientExtensionResults: pk.getClientExtensionResults(),
        authenticatorAttachment: pk.authenticatorAttachment || undefined,
        response: {
          clientDataJSON: b64u.fromBuf(r.clientDataJSON),
          authenticatorData: b64u.fromBuf(r.authenticatorData),
          signature: b64u.fromBuf(r.signature),
          userHandle: r.userHandle ? b64u.fromBuf(r.userHandle) : undefined,
        },
      },
    });
  }

  window.farvayDevice = { addDevice, confirmDevice, call };
})();
