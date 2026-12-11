import webpush from "web-push";

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY;
// web-push requires a "subject" identifying who to contact about this
// application's push traffic — any mailto: or https: URL is accepted by
// the spec, it's never shown to end users.
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || "mailto:admin@example.com";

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
