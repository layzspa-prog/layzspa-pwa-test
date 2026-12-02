import { createECDH } from 'node:crypto';
import webPush from 'web-push';

const pushOrigin = 'https://fcm.googleapis.com';
const vapidSubject = 'https://layzspa-prog.github.io/layzspa-pwa-test/';
const testPayload = JSON.stringify({ type: 'layzspa-test-sound' });

function readKey(value, expectedBytes) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error('Invalid key');
  }
  const key = Buffer.from(value, 'base64url');
  if (key.length !== expectedBytes || key.toString('base64url') !== value) {
    throw new Error('Invalid key');
  }
  return key;
}

function readConfiguration(secret) {
  if (typeof secret !== 'string' || secret.length > 8192) {
    throw new Error('Invalid configuration');
  }
  const { subscription, vapid } = JSON.parse(secret);
  const endpoint = new URL(subscription.endpoint);
  if (endpoint.origin !== pushOrigin || endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      !/^\/fcm\/send\/[A-Za-z0-9_.:-]+$/.test(endpoint.pathname)) {
    throw new Error('Invalid endpoint');
  }

  readKey(subscription.keys.auth, 16);
  if (readKey(subscription.keys.p256dh, 65)[0] !== 4) {
    throw new Error('Invalid subscription key');
  }
  const publicKey = readKey(vapid.publicKey, 65);
  const privateKey = readKey(vapid.privateKey, 32);
  const vapidKeyPair = createECDH('prime256v1');
  vapidKeyPair.setPrivateKey(privateKey);
  if (!vapidKeyPair.getPublicKey().equals(publicKey)) {
    throw new Error('Mismatching VAPID keys');
  }

  return {
    subscription: {
      endpoint: endpoint.href,
      keys: { auth: subscription.keys.auth, p256dh: subscription.keys.p256dh },
    },
    vapidDetails: {
      subject: vapidSubject,
      publicKey: vapid.publicKey,
      privateKey: vapid.privateKey,
    },
  };
}

export async function sendTestPush(secret, send = fetch) {
  let configuration;
  try {
    configuration = readConfiguration(secret);
  } catch {
    return { result: 'configuration' };
  }

  try {
    const request = webPush.generateRequestDetails(configuration.subscription, testPayload, {
      vapidDetails: configuration.vapidDetails,
      TTL: 120,
      urgency: 'high',
      contentEncoding: 'aes128gcm',
    });
    const response = await send(configuration.subscription.endpoint, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    const status = response.status;
    await response.body?.cancel().catch(() => {});
    return { result: response.ok ? 'accepted' : 'rejected', status };
  } catch {
    return { result: 'transport' };
  }
}

if (import.meta.main) {
  const secret = process.env.LAYZSPA_TEST_PUSH;
  delete process.env.LAYZSPA_TEST_PUSH;
  const { result, status } = await sendTestPush(secret);
  if (result === 'accepted') {
    console.log(`Serwer Web Push przyjął jedno próbne powiadomienie (HTTP ${status}).`);
  } else {
    const failures = {
      configuration: 'Brak prawidłowej konfiguracji próbnego Web Push dla Chrome.',
      rejected: `Serwer Web Push odrzucił próbne powiadomienie (HTTP ${status}).`,
      transport: 'Próbne połączenie z serwerem Web Push nie powiodło się.',
    };
    console.error(failures[result]);
    process.exitCode = 1;
  }
}
