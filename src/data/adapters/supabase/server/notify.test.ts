import { afterEach, describe, expect, it, vi } from 'vitest';
import { asId, type InquiryId } from '@/domain/types';
import type { OutboundNotification } from '../../../ports/notifications';

vi.mock('server-only', () => ({}));

import { createLiveNotifications, heldNotifications, readNotifyConfig, toE164 } from './notify';

const text: OutboundNotification = { channel: 'sms', to: '870-555-0142', template: 'inquiry_received', body: 'New inquiry.', relatedInquiryId: asId<InquiryId>('inq-1') };
const mail: OutboundNotification = { channel: 'email', to: 'buyer@example.org', template: 'inquiry_reply', body: 'The farm replied.', relatedInquiryId: asId<InquiryId>('inq-1') };
const env = {
  TWILIO_ACCOUNT_SID: 'AC_test', TWILIO_AUTH_TOKEN: 'secret-token', TWILIO_MESSAGING_SERVICE_SID: 'MG_test',
  RESEND_API_KEY: 're_test', NOTIFY_EMAIL_FROM: 'Musoko <hello@example.org>',
};
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.restoreAllMocks());

describe('which channels are on', () => {
  it('turns each channel on only when all its settings are present', () => {
    expect(readNotifyConfig({})).toEqual({ sms: null, email: null });
    expect(readNotifyConfig({ TWILIO_ACCOUNT_SID: 'AC', TWILIO_AUTH_TOKEN: 't' }).sms).toBeNull();
    expect(readNotifyConfig({ TWILIO_ACCOUNT_SID: 'AC', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+18705550100' }).sms).toMatchObject({ fromNumber: '+18705550100' });
    expect(readNotifyConfig({ RESEND_API_KEY: 're', NOTIFY_EMAIL_FROM: '  ' }).email).toBeNull();
    expect(readNotifyConfig(env)).toMatchObject({ sms: { messagingServiceSid: 'MG_test' }, email: { from: 'Musoko <hello@example.org>' } });
  });

  it('texts only US numbers, in the form the provider wants', () => {
    expect(toE164('870-555-0142')).toBe('+18705550142');
    expect(toE164('1 (870) 555 0142')).toBe('+18705550142');
    expect(toE164('555-0142')).toBeNull();
  });
});

describe('sending', () => {
  it('sends nothing, and says so, when no provider is set up', async () => {
    const fetcher = vi.fn();
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const service = createLiveNotifications(readNotifyConfig({}), fetcher as never);
    expect(await service.send(text)).toEqual({ id: 'not-sent', accepted: false });
    expect(await service.send(mail)).toEqual({ id: 'not-sent', accepted: false });
    expect(fetcher).not.toHaveBeenCalled();
    // The log never carries the number or the address.
    const logged = log.mock.calls.flat().join(' ');
    expect(logged).not.toContain('555-0142');
    expect(logged).not.toContain('buyer@example.org');
  });

  it('texts through Twilio and emails through Resend', async () => {
    const fetcher = vi.fn(async (url: string) => ok(url.includes('twilio') ? { sid: 'SM1' } : { id: 'em1' }));
    const service = createLiveNotifications(readNotifyConfig(env), fetcher as never);
    expect(await service.send(text)).toEqual({ id: 'SM1', accepted: true });
    expect(await service.send(mail)).toEqual({ id: 'em1', accepted: true });

    const [smsUrl, smsInit] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(smsUrl).toBe('https://api.twilio.com/2010-04-01/Accounts/AC_test/Messages.json');
    const form = new URLSearchParams(String(smsInit.body));
    expect(Object.fromEntries(form)).toEqual({ To: '+18705550142', Body: 'New inquiry.', MessagingServiceSid: 'MG_test' });
    expect((smsInit.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from('AC_test:secret-token').toString('base64')}`);

    const [mailUrl, mailInit] = fetcher.mock.calls[1] as unknown as [string, RequestInit];
    expect(mailUrl).toBe('https://api.resend.com/emails');
    expect(JSON.parse(String(mailInit.body))).toEqual({
      from: 'Musoko <hello@example.org>', to: ['buyer@example.org'], subject: 'The farm replied to your inquiry', text: 'The farm replied.',
    });
  });

  it('never throws when a provider fails, and logs no secret or recipient', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fetcher = vi.fn(async () => new Response('nope', { status: 401 }));
    const service = createLiveNotifications(readNotifyConfig(env), fetcher as never);
    expect(await service.send(text)).toEqual({ id: 'failed', accepted: false });
    const down = createLiveNotifications(readNotifyConfig(env), (async () => { throw new Error('network down'); }) as never);
    expect(await down.send(mail)).toEqual({ id: 'failed', accepted: false });
    const logged = error.mock.calls.flat().join(' ');
    for (const secret of ['secret-token', 're_test', '555-0142', 'buyer@example.org']) expect(logged).not.toContain(secret);
  });

  it('does not text a number that is not a US one', async () => {
    const fetcher = vi.fn();
    const service = createLiveNotifications(readNotifyConfig(env), fetcher as never);
    expect(await service.send({ ...text, to: '12345' })).toEqual({ id: 'not-sent', accepted: false });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('held messages', () => {
  it('wait until flushed, go once, in order', async () => {
    const held = heldNotifications();
    const sent: string[] = [];
    await held.send(text);
    await held.send(mail);
    expect(sent).toEqual([]);
    const to = { send: async (n: OutboundNotification) => (sent.push(n.template), { id: n.template, accepted: true }) };
    expect(await held.flush(to)).toHaveLength(2);
    expect(sent).toEqual(['inquiry_received', 'inquiry_reply']);
    expect(await held.flush(to)).toHaveLength(0);
  });
});
