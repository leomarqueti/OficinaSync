import { createDecipheriv, createECDH, hkdfSync, verify } from 'crypto';
import {
  b64url,
  encryptPayload,
  generateVapidKeys,
  isAllowedPushEndpoint,
  publicKeyObject,
  vapidAuthorization,
} from './web-push';

// RFC 8291, Apêndice A (exemplo oficial do "Message Encryption for Web Push")
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  result:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

/** Lado do navegador, escrito à parte: decifra o que o servidor mandou. */
function decrypt(body: Buffer, uaPrivate: Buffer, authSecret: Buffer): string {
  const salt = body.subarray(0, 16);
  const idLen = body[20];
  const asPublic = body.subarray(21, 21 + idLen);
  const ciphertext = body.subarray(21 + idLen);

  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(uaPrivate);
  const uaPublic = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(asPublic);
  const ikm = Buffer.from(
    hkdfSync(
      'sha256',
      secret,
      authSecret,
      Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]),
      32,
    ),
  );
  const cek = Buffer.from(
    hkdfSync(
      'sha256',
      ikm,
      salt,
      Buffer.from('Content-Encoding: aes128gcm\0'),
      16,
    ),
  );
  const nonce = Buffer.from(
    hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
  );

  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([
    decipher.update(ciphertext.subarray(0, ciphertext.length - 16)),
    decipher.final(),
  ]);
  expect(plain[plain.length - 1]).toBe(0x02);
  return plain.subarray(0, plain.length - 1).toString('utf8');
}

describe('web push (sem biblioteca externa)', () => {
  it('bate byte a byte com o exemplo oficial da RFC 8291', () => {
    const body = encryptPayload(
      Buffer.from(RFC.plaintext),
      { p256dh: RFC.uaPublic, auth: RFC.authSecret },
      {
        asPrivate: b64url.decode(RFC.asPrivate),
        salt: b64url.decode(RFC.salt),
      },
    );
    expect(b64url.encode(body)).toBe(RFC.result);
  });

  it('o navegador consegue abrir a mensagem (ida e volta com chaves novas)', () => {
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const auth = Buffer.from('0123456789abcdef');
    const text = JSON.stringify({
      title: 'Oficina toda — João',
      body: 'Ação: sobe o Gol no elevador 2 🚗',
    });

    const body = encryptPayload(Buffer.from(text), {
      p256dh: b64url.encode(ua.getPublicKey()),
      auth: b64url.encode(auth),
    });
    expect(decrypt(body, ua.getPrivateKey(), auth)).toBe(text);
  });

  it('recusa chave de navegador inválida', () => {
    expect(() =>
      encryptPayload(Buffer.from('x'), {
        p256dh: 'AAAA',
        auth: RFC.authSecret,
      }),
    ).toThrow();
  });

  it('VAPID: JWT ES256 válido, com a origem do serviço e prazo de 12h', () => {
    const keys = generateVapidKeys();
    expect(b64url.decode(keys.publicKey)).toHaveLength(65);

    const header = vapidAuthorization(
      'https://fcm.googleapis.com/fcm/send/abc123',
      keys,
      'https://oficinasync.com.br',
      1_000_000,
    );
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();
    const [, h, c, s, k] = match!;
    expect(k).toBe(keys.publicKey);
    expect(JSON.parse(b64url.decode(c).toString())).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: 1_000_000 + 12 * 3600,
      sub: 'https://oficinasync.com.br',
    });
    const ok = verify(
      'sha256',
      Buffer.from(`${h}.${c}`),
      {
        key: publicKeyObject(keys.publicKey),
        dsaEncoding: 'ieee-p1363',
      },
      b64url.decode(s),
    );
    expect(ok).toBe(true);
  });

  it('só aceita endereços dos serviços de push conhecidos', () => {
    expect(
      isAllowedPushEndpoint('https://fcm.googleapis.com/fcm/send/xyz'),
    ).toBe(true);
    expect(
      isAllowedPushEndpoint(
        'https://updates.push.services.mozilla.com/wpush/v2/abc',
      ),
    ).toBe(true);
    expect(isAllowedPushEndpoint('https://web.push.apple.com/QGt')).toBe(true);
    expect(
      isAllowedPushEndpoint(
        'https://wns2-par02p.notify.windows.com/w/?token=1',
      ),
    ).toBe(true);

    expect(
      isAllowedPushEndpoint('http://fcm.googleapis.com/fcm/send/xyz'),
    ).toBe(false);
    expect(isAllowedPushEndpoint('https://minio:9000/bucket')).toBe(false);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com.evil.com/x')).toBe(
      false,
    );
    expect(isAllowedPushEndpoint('https://evilpush.apple.com.br/x')).toBe(
      false,
    );
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com:8443/x')).toBe(
      false,
    );
    expect(isAllowedPushEndpoint('nada')).toBe(false);
  });
});
