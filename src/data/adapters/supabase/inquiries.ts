import { GatewayError } from '../../ports/errors';
import type { InquiryGateway } from '../../ports/inquiries';
import type { ActionResult } from './server/farmer-actions';
import type { SignedInInquiryMethod } from './server/inquiry-runner';

// Loaded on first use, as for the farmer actions.
const actions = () => import('./server/inquiry-actions');

function unwrap<T>(result: ActionResult<T>): T {
  if (result.ok) return result.value;
  throw new GatewayError(result.error.code, result.error.message, result.error.detail);
}

/**
 * Inquiries on the live service, run on the server. The buyer side takes no
 * session; the farmer and administrator side drops the screen's actor and lets
 * the server work out who is calling.
 */
export function createLiveInquiries(): InquiryGateway {
  const remote =
    (method: SignedInInquiryMethod) =>
    async (_actor: unknown, ...args: unknown[]) =>
      unwrap(await (await actions()).inquiryAction(method, args)) as never;
  return {
    async submitInquiry(request, signals) {
      return unwrap(await (await actions()).submitInquiryAction(request, signals));
    },
    async getBuyerInquiry(token) {
      return unwrap(await (await actions()).buyerInquiryAction(token));
    },
    listInquiriesForActor: remote('listInquiriesForActor'),
    replyToInquiry: remote('replyToInquiry'),
    recordInquiryOutcome: remote('recordInquiryOutcome'),
    fileInquiry: remote('fileInquiry'),
  };
}
