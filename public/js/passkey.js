// R25 passkey helpers for the browser (ADR 0003): base64url, navigator.credentials, plain-language errors. No network, no third party.
// The server sends and expects the WebAuthn JSON shapes (strings in base64url); this file converts to and from the browser's buffers.
export const toBuf = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)).buffer; };
export const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// Passkey UI shows only when: listed in SIGNIN_METHODS, and (talking to Firebase) the page is on the origin the server accepts.
// Creating or using one also needs the browser to have WebAuthn.
export const passkeyEnabled = ({ methods, mode, origin, here = globalThis.location?.origin }) => methods.includes('passkey') && (mode !== 'firebase' || (!!origin && origin === here));
export const webauthnSupported = () => !!globalThis.PublicKeyCredential && !!globalThis.navigator?.credentials;
export const passkeyAvailable = (o) => passkeyEnabled(o) && webauthnSupported();
export const conditionalAvailable = async () => { try { return !!(await globalThis.PublicKeyCredential?.isConditionalMediationAvailable?.()); } catch { return false; } };

export async function createPasskey(options) {
  const o = { ...options, challenge: toBuf(options.challenge), user: { ...options.user, id: toBuf(options.user.id) },
    excludeCredentials: (options.excludeCredentials || []).map((c) => ({ ...c, id: toBuf(c.id) })) };
  const c = await navigator.credentials.create({ publicKey: o });
  if (!c) throw new DOMException('No credential', 'NotAllowedError');
  const r = c.response;
  return { id: c.id, rawId: toB64(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined, clientExtensionResults: c.getClientExtensionResults(),
    response: { clientDataJSON: toB64(r.clientDataJSON), attestationObject: toB64(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] } };
}

// mediation 'conditional' + signal is the autofill suggestion; the default is the modal prompt from the Use passkey button.
export async function getPasskey(options, { mediation, signal } = {}) {
  const o = { ...options, challenge: toBuf(options.challenge), allowCredentials: (options.allowCredentials || []).map((c) => ({ ...c, id: toBuf(c.id) })) };
  const c = await navigator.credentials.get({ publicKey: o, ...(mediation ? { mediation } : {}), ...(signal ? { signal } : {}) });
  if (!c) throw new DOMException('No credential', 'NotAllowedError');
  const r = c.response;
  return { id: c.id, rawId: toB64(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment || undefined, clientExtensionResults: c.getClientExtensionResults(),
    response: { clientDataJSON: toB64(r.clientDataJSON), authenticatorData: toB64(r.authenticatorData), signature: toB64(r.signature), userHandle: r.userHandle ? toB64(r.userHandle) : undefined } };
}

// Browser refusals are all "cancelled" to the person (cancel, timeout and "no passkey here" look the same to us).
export const kindOf = (e) => (e?.name === 'AbortError' ? 'aborted' : e?.name === 'InvalidStateError' ? 'exists' : e?.name === 'NotSupportedError' ? 'unsupported' : e?.name === 'NotAllowedError' ? 'cancelled' : 'error');
