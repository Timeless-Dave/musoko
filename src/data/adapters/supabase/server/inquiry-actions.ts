'use server';

import type { BuyerInquiryView, InquiryRequestInput } from '@/domain/inquiry';
import { GatewayError } from '../../../ports/errors';
import type { InquiryReceipt } from '../../../ports/inquiries';
import type { ActionResult } from './farmer-actions';
import { runBuyerInquiry, runSignedInInquiryMethod, runSubmitInquiry, type SignedInInquiryMethod } from './inquiry-runner';

async function attempt<T>(run: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    if (error instanceof GatewayError) return { ok: false, error: { code: error.code, message: error.message, detail: error.detail } };
    console.error('[musoko] inquiry action failed', error instanceof Error ? error.message : 'unknown');
    return { ok: false, error: { code: 'not_configured', message: 'Something went wrong on Musoko’s side. Try again.', detail: {} } };
  }
}

/** Anyone may send an inquiry; the abuse checks and the hourly limit run on the server. */
export async function submitInquiryAction(request: InquiryRequestInput, signals: unknown): Promise<ActionResult<InquiryReceipt>> {
  return attempt(() => runSubmitInquiry(request, signals));
}

/** The buyer's status page. The token is the only key. */
export async function buyerInquiryAction(token: unknown): Promise<ActionResult<BuyerInquiryView | null>> {
  return attempt(() => runBuyerInquiry(token));
}

export async function inquiryAction(method: SignedInInquiryMethod, args: unknown[]): Promise<ActionResult<unknown>> {
  return attempt(() => runSignedInInquiryMethod(method, args));
}
