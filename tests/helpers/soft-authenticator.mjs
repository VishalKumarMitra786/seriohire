// A software WebAuthn authenticator built on node:crypto (ES256, "none" attestation, resident key). Test helper only.
import crypto from 'node:crypto';
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const b64u = (b) => Buffer.from(b).toString('base64url');
const head = (major, n) => (n < 24 ? Buffer.from([major << 5 | n]) : n < 256 ? Buffer.from([major << 5 | 24, n]) : Buffer.from([major << 5 | 25, n >> 8, n & 255]));
const bstr = (b) => Buffer.concat([head(2, b.length), b]);
const tstr = (s) => Buffer.concat([head(3, s.length), Buffer.from(s)]);
export const FLAGS = { UP: 1, UV: 4, BE: 8, BS: 16, AT: 64 };

export function makeAuthenticator({ uvDefault = true } = {}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const credId = crypto.randomBytes(32); let counter = 0, userHandle = null;
  const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), Buffer.from(jwk.x, 'base64url'), Buffer.from([0x22, 0x58, 0x20]), Buffer.from(jwk.y, 'base64url')]);
  const authData = (rpId, flags, ctr, attested) => {
    const c = Buffer.alloc(4); c.writeUInt32BE(ctr);
    const base = Buffer.concat([sha(rpId), Buffer.from([flags]), c]);
    if (!attested) return base;
    const len = Buffer.alloc(2); len.writeUInt16BE(credId.length);
    return Buffer.concat([base, Buffer.alloc(16), len, credId, cose]);
  };
  const client = (type, o, origin) => Buffer.from(JSON.stringify({ type, challenge: o.challenge, origin, crossOrigin: false }));
  return {
    id: b64u(credId),
    setCounter: (n) => { counter = n; },
    // opts: { origin, rpId, flags } override what a hostile or buggy client would send.
    create(options, opts = {}) {
      const rpId = opts.rpId || options.rp.id, origin = opts.origin || 'https://' + options.rp.id;
      userHandle = options.user.id;
      const ad = authData(rpId, opts.flags ?? (FLAGS.UP | (uvDefault ? FLAGS.UV : 0) | FLAGS.AT | FLAGS.BE | FLAGS.BS), counter, true);
      const att = Buffer.concat([Buffer.from([0xa3]), tstr('fmt'), tstr('none'), tstr('attStmt'), Buffer.from([0xa0]), tstr('authData'), bstr(ad)]);
      return { id: b64u(credId), rawId: b64u(credId), type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: b64u(client('webauthn.create', options, origin)), attestationObject: b64u(att), transports: ['internal'] } };
    },
    get(options, opts = {}) {
      const rpId = opts.rpId || options.rpId, origin = opts.origin || 'https://' + options.rpId;
      counter = opts.counter ?? counter + 1;
      const ad = authData(rpId, opts.flags ?? (FLAGS.UP | (uvDefault ? FLAGS.UV : 0) | FLAGS.BE | FLAGS.BS), counter, false);
      const cd = client('webauthn.get', options, origin);
      const sig = crypto.sign('sha256', Buffer.concat([ad, sha(cd)]), privateKey);
      return { id: b64u(credId), rawId: b64u(credId), type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(opts.badSig ? Buffer.alloc(sig.length, 1) : sig), userHandle: opts.userHandle ?? userHandle } };
    },
  };
}
