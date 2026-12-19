import webPush from 'web-push';

export type Subscription = { endpoint: string; p256dh: string; auth: string };
export type PushOutcome = 'accepted' | 'temporary' | 'gone' | 'rejected';

export function pushEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    const providers: Record<string, RegExp> = {
      'fcm.googleapis.com': /^\/fcm\/send\/.+/,
      'updates.push.services.mozilla.com': /^\/wpush\/v[12]\/.+/,
      'web.push.apple.com': /^\/[^/].+/,
    };
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      url.href === endpoint &&
      Object.hasOwn(providers, url.hostname) &&
      providers[url.hostname].test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function vapidConfig(values: NodeJS.ProcessEnv = process.env) {
  const publicKey = values.PUSH_VAPID_PUBLIC_KEY;
  const privateKey = values.PUSH_VAPID_PRIVATE_KEY;
  const subject = values.PUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  if (
    !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject) ||
    !/^[\w-]{87}$/.test(publicKey) ||
    !/^[\w-]{43}$/.test(privateKey)
  )
    throw new Error('Invalid Web Push configuration.');
  return { publicKey, privateKey, subject };
}

export async function sendAcademicPush(
  device: Subscription,
  payload: { reminderId: string } | { test: true },
  ttl: number,
): Promise<PushOutcome> {
  if (!pushEndpoint(device.endpoint)) return 'rejected';
  const config = vapidConfig();
  if (!config) return 'temporary';
  try {
    await webPush.sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(payload),
      {
        vapidDetails: config,
        TTL: ttl,
        timeout: 8000,
        urgency: 'normal',
        ...('reminderId' in payload ? { topic: payload.reminderId.slice(0, 32) } : {}),
      },
    );
    return 'accepted';
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return 'gone';
    if (status === undefined || status === 429 || status >= 500) return 'temporary';
    return 'rejected';
  }
}
