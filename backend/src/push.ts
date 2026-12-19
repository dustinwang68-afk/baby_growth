import webpush from "web-push";

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;

// web-push requires a "subject" identifying who to contact about this
// application's push traffic — the VAPID spec requires it to be a
// mailto: or https: URI, not a bare address, but a bare email address
// (e.g. "you@example.com" typed straight into VAPID_SUBJECT without
// realizing it needs the "mailto:" prefix) is an easy mistake to make
// and web-push's own validation rejects it with no HTTP status code —
// which otherwise fails every single send silently (the subject is
// never shown to end users, so there's no visible symptom at all
// pointing at this). Normalize it here so that mistake can't happen.
function normalizeVapidSubject(value: string): string {
  const trimmed = value.trim();
  if (/^(mailto:|https?:)/i.test(trimmed)) return trimmed;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return `mailto:${trimmed}`;
  return trimmed;
}
const VAPID_SUBJECT = normalizeVapidSubject(process.env.VAPID_SUBJECT || "mailto:admin@example.com");

let configured = false;
function ensureConfigured() {
  if (configured) return;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    throw new Error(
      "未配置 VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY，推送通知功能不可用。请在环境变量中配置这两个值。"
    );
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  configured = true;
}

/** The public key the frontend needs to call pushManager.subscribe(). */
export function getVapidPublicKey(): string {
  if (!VAPID_PUBLIC_KEY) {
    throw new Error("未配置 VAPID_PUBLIC_KEY，推送通知功能不可用。");
  }
  return VAPID_PUBLIC_KEY;
}

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Sends one push message. Throws whatever web-push throws on failure —
 * callers should check `err.statusCode` for 404/410 (the browser
 * subscription no longer exists) to know when to delete the stored row.
 */
export async function sendPush(sub: PushSubscriptionRecord, payload: Record<string, unknown>): Promise<void> {
  ensureConfigured();
  await webpush.sendNotification(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    JSON.stringify(payload)
  );
}
