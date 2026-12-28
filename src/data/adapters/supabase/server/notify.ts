import 'server-only';
import { copy } from '@/content/copy';
import { phoneDigits } from '@/domain/inquiry';
import { maskRecipient } from '../../demo/notifications';
import type { NotificationService, NotificationTemplate, OutboundNotification } from '../../../ports/notifications';

/**
 * Texts and emails on the live service. Each channel switches on by itself
 * when its provider's settings are present, and stays off otherwise: a
 * message for a channel that is off is not sent, and nothing else changes.
 *
 * Texts: Twilio. TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and either
 * TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM_NUMBER.
 * Email: Resend. RESEND_API_KEY and NOTIFY_EMAIL_FROM.
 *
 * Logs name the template and a masked recipient, never the number or address.
 */

export interface NotifyConfig {
  sms: { accountSid: string; authToken: string; messagingServiceSid: string | null; fromNumber: string | null } | null;
  email: { apiKey: string; from: string; replyTo: string | null } | null;
}

type Raw = Record<string, string | undefined>;
const value = (raw: Raw, name: string): string | null => {
  const v = (raw[name] ?? '').trim();
  return v === '' ? null : v;
};

export function readNotifyConfig(raw: Raw = process.env): NotifyConfig {
  const sid = value(raw, 'TWILIO_ACCOUNT_SID');
  const token = value(raw, 'TWILIO_AUTH_TOKEN');
  const service = value(raw, 'TWILIO_MESSAGING_SERVICE_SID');
  const from = value(raw, 'TWILIO_FROM_NUMBER');
  const key = value(raw, 'RESEND_API_KEY');
  const sender = value(raw, 'NOTIFY_EMAIL_FROM');
  return {
    sms: sid && token && (service || from) ? { accountSid: sid, authToken: token, messagingServiceSid: service, fromNumber: from } : null,
    email: key && sender ? { apiKey: key, from: sender, replyTo: value(raw, 'NOTIFY_EMAIL_REPLY_TO') } : null,
  };
}

/** +18705550142, or null when it is not a US number Musoko can text. */
export function toE164(phone: string): string | null {
  const digits = phoneDigits(phone);
  return digits ? `+1${digits}` : null;
}

const SUBJECTS: Record<NotificationTemplate, string> = copy.notify.subjects;

type Fetch = typeof fetch;
export type SendResult = { id: string; accepted: boolean };

async function sendSms(config: NonNullable<NotifyConfig['sms']>, to: string, body: string, fetcher: Fetch): Promise<SendResult> {
  const number = toE164(to);
  if (!number) return { id: 'not-sent', accepted: false };
  const form = new URLSearchParams({ To: number, Body: body });
  if (config.messagingServiceSid) form.set('MessagingServiceSid', config.messagingServiceSid);
  else form.set('From', config.fromNumber!);
  const response = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form,
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Twilio answered ${response.status}`);
  const answer = (await response.json()) as { sid?: string };
  return { id: answer.sid ?? 'twilio', accepted: true };
}

async function sendEmail(config: NonNullable<NotifyConfig['email']>, to: string, subject: string, body: string, fetcher: Fetch): Promise<SendResult> {
  const response = await fetcher('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.from, to: [to], subject, text: body, ...(config.replyTo ? { reply_to: config.replyTo } : {}) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Resend answered ${response.status}`);
  const answer = (await response.json()) as { id?: string };
  return { id: answer.id ?? 'resend', accepted: true };
}

/**
 * Sends through the provider for the message's channel. Never throws: a
 * message that cannot go is logged (masked) and reported as not accepted, and
 * whatever caused it stays saved.
 */
export function createLiveNotifications(config: NotifyConfig = readNotifyConfig(), fetcher: Fetch = fetch): NotificationService {
  return {
    async send(n: OutboundNotification) {
      const who = maskRecipient(n.channel, n.to);
      try {
        if (n.channel === 'sms') {
          if (!config.sms) return off(n, who);
          return await sendSms(config.sms, n.to, n.body, fetcher);
        }
        if (!config.email) return off(n, who);
        return await sendEmail(config.email, n.to, SUBJECTS[n.template], n.body, fetcher);
      } catch (error) {
        console.error(`[musoko] ${n.channel} ${n.template} to ${who} not sent: ${error instanceof Error ? error.message : 'unknown error'}`);
        return { id: 'failed', accepted: false };
      }
    },
  };
}

function off(n: OutboundNotification, who: string): SendResult {
  console.info(`[musoko] ${n.channel} ${n.template} to ${who} not sent: no ${n.channel === 'sms' ? 'text' : 'email'} provider is set up`);
  return { id: 'not-sent', accepted: false };
}

/**
 * Holds the messages the rules ask for while they run over a snapshot. They
 * go out with `flush` only after the change they announce is stored, so
 * nobody hears about an inquiry the database never kept.
 */
export function heldNotifications(): NotificationService & { held: OutboundNotification[]; flush(to?: NotificationService): Promise<SendResult[]> } {
  const held: OutboundNotification[] = [];
  return {
    held,
    async send(n) {
      held.push(n);
      return { id: 'held', accepted: true };
    },
    async flush(to = createLiveNotifications()) {
      const results: SendResult[] = [];
      for (const n of held.splice(0)) results.push(await to.send(n));
      return results;
    },
  };
}
