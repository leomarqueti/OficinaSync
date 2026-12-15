import {
  createECDH,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  createCipheriv,
  sign,
} from 'crypto';

/**
 * Web Push sem biblioteca externa: criptografia do conteúdo (RFC 8291, aes128gcm / RFC 8188)
 * e identificação do servidor (VAPID, RFC 8292). Só usa o `crypto` do Node.
 * Testado contra o exemplo oficial do Apêndice A da RFC 8291 (web-push.spec.ts).
 */

export type VapidKeys = { publicKey: string; privateKey: string };

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export const b64url = {
  encode: (buf: Buffer) => buf.toString('base64url'),
  decode: (text: string) => Buffer.from(text, 'base64url'),
};

/** Par de chaves P-256 novo, no formato que o navegador espera (base64url, pública "crua" de 65 bytes). */
export function generateVapidKeys(): VapidKeys {
  const { privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([
    Buffer.from([0x04]),
    b64url.decode(jwk.x as string),
    b64url.decode(jwk.y as string),
  ]);
  return { publicKey: b64url.encode(pub), privateKey: jwk.d as string };
}

function privateKeyObject(keys: VapidKeys) {
  const pub = b64url.decode(keys.publicKey);
  return createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: keys.privateKey,
      x: b64url.encode(pub.subarray(1, 33)),
      y: b64url.encode(pub.subarray(33, 65)),
    },
    format: 'jwk',
  });
}

export function publicKeyObject(rawPublicKey: string) {
  const pub = b64url.decode(rawPublicKey);
  return createPublicKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: b64url.encode(pub.subarray(1, 33)),
      y: b64url.encode(pub.subarray(33, 65)),
    },
    format: 'jwk',
  });
}

/** Cabeçalho Authorization do VAPID: um JWT ES256 assinado, válido por 12h, para a origem do serviço de push. */
export function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const aud = new URL(endpoint).origin;
  const header = b64url.encode(
    Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  );
  const claims = b64url.encode(
    Buffer.from(
      JSON.stringify({ aud, exp: nowSeconds + 12 * 3600, sub: subject }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: privateKeyObject(keys),
    dsaEncoding: 'ieee-p1363',
  });
  return `vapid t=${unsigned}.${b64url.encode(signature)}, k=${keys.publicKey}`;
}

/**
 * Criptografa `payload` para a inscrição do navegador (um registro só, rs = 4096).
 * `asPrivate`/`salt` só são passados nos testes (exemplo da RFC); em produção são aleatórios a cada envio.
 */
export function encryptPayload(
  payload: Buffer,
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  testing?: { asPrivate: Buffer; salt: Buffer },
): Buffer {
  const uaPublic = b64url.decode(target.p256dh);
  const authSecret = b64url.decode(target.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('Chave do navegador inválida.');
  }
  if (authSecret.length < 16) throw new Error('Segredo do navegador inválido.');

  const ecdh = createECDH('prime256v1');
  if (testing) ecdh.setPrivateKey(testing.asPrivate);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);
  const salt = testing?.salt ?? randomBytes(16);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0'),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(
    hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32),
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

  // último (e único) registro: conteúdo + delimitador 0x02
  const record = Buffer.concat([payload, Buffer.from([0x02])]);
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([
    cipher.update(record),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([
    salt,
    rs,
    Buffer.from([asPublic.length]),
    asPublic,
    encrypted,
  ]);
}

/**
 * Só aceitamos inscrições dos serviços de push conhecidos (Google/Chrome, Mozilla, Apple, Microsoft):
 * o servidor faz POST nesse endereço, então qualquer outro poderia apontar pra dentro da rede da VPS.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^push\.services\.mozilla\.com$/,
  /^(.+\.)?push\.apple\.com$/,
  /^(.+\.)?notify\.windows\.com$/,
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username ||
    url.password
  )
    return false;
  return PUSH_HOSTS.some((re) => re.test(url.hostname));
}
