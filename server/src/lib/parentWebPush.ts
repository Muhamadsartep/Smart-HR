import { createRequire } from 'module';
import prisma from '../prisma.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof import('web-push');

let vapidPublicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
let vapidPrivateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:admin@gmc-kalar.com').trim();
let vapidInitialized = false;

function initVapid(): void {
  if (vapidInitialized) return;
  vapidInitialized = true;

  if (!vapidPublicKey || !vapidPrivateKey) {
    const generated = webpush.generateVAPIDKeys();
    vapidPublicKey = generated.publicKey;
    vapidPrivateKey = generated.privateKey;
    console.warn(
      '⚠️ VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY not set in .env — generated temporary keys for this process.\n' +
        '   To persist parent push subscriptions across restarts, add these to server/.env:\n' +
        `   VAPID_PUBLIC_KEY=${vapidPublicKey}\n` +
        `   VAPID_PRIVATE_KEY=${vapidPrivateKey}`,
    );
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
}

export function getVapidPublicKey(): string {
  initVapid();
  return vapidPublicKey;
}

/**
 * Normalize Iraqi phone numbers into canonical 11-digit `07XXXXXXXXX` form.
 * Handles spaces, dashes, parens, `+9647...`, `009647...`, `9647...`, and `07...`.
 */
export function normalizeIraqPhone(raw: string | null | undefined): string {
  if (!raw) return '';
  let cleaned = String(raw).replace(/[\s\-().]/g, '');
  if (cleaned.startsWith('+9640')) cleaned = '0' + cleaned.slice(5);
  else if (cleaned.startsWith('009640')) cleaned = '0' + cleaned.slice(6);
  else if (cleaned.startsWith('9640')) cleaned = '0' + cleaned.slice(4);
  else if (cleaned.startsWith('+964')) cleaned = '0' + cleaned.slice(4);
  else if (cleaned.startsWith('00964')) cleaned = '0' + cleaned.slice(5);
  else if (cleaned.startsWith('964') && cleaned.length >= 12) cleaned = '0' + cleaned.slice(3);

  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('7')) {
    return '0' + digits;
  }
  return digits;
}

export interface ParentPushPayload {
  title: string;
  body: string;
  url?: string;
}

/**
 * Fire-and-forget Web Push sender for parents matched by normalized guardianPhone.
 * Automatically deletes expired (404 / 410) subscriptions. Never throws or blocks caller.
 */
export function notifyParentWebPushByPhone(
  guardianPhone: string | null | undefined,
  payload: ParentPushPayload,
): void {
  const normalizedPhone = normalizeIraqPhone(guardianPhone);
  if (!normalizedPhone) return;

  void (async () => {
    try {
      initVapid();
      const subs = await prisma.parentPushSubscription.findMany({
        where: { guardianPhone: normalizedPhone },
      });
      if (subs.length === 0) return;

      const bodyStr = JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url || '/parent',
      });

      const expiredIds: string[] = [];
      await Promise.all(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              bodyStr,
              { TTL: 3600 },
            );
          } catch (err: any) {
            const status = err?.statusCode;
            if (status === 404 || status === 410) {
              expiredIds.push(sub.id);
            } else {
              console.warn('parentWebPush send error:', err?.message || err);
            }
          }
        }),
      );

      if (expiredIds.length > 0) {
        await prisma.parentPushSubscription.deleteMany({
          where: { id: { in: expiredIds } },
        });
      }
    } catch (err) {
      console.warn('notifyParentWebPushByPhone error:', err);
    }
  })();
}
