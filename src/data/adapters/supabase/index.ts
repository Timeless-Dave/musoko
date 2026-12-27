import type { Services } from '../../ports';
import type { DataGateway } from '../../ports/gateway';
import { GatewayError } from '../../ports/errors';
import { createLiveAccounts } from './account';
import { createLiveAuth } from './auth';
import { createLiveCatalogue } from './catalogue';
import { createLiveFarmer } from './farmer';

/**
 * Supabase. Built so far: sign-in, sign-up, onboarding, the person's own
 * account, reports and inbox, every public catalogue read, and the farmer's
 * own farm and listings (run on the server, see ./server). Everything else
 * rejects with `not_implemented` and a plain sentence until its step is built.
 *
 * Only the publishable key is used here; row-level security decides what each
 * person can read or write. This file is importable from the client bundle and
 * must never read a secret.
 */
const notYet = (): Promise<never> =>
  Promise.reject(new GatewayError('not_implemented', 'This part of Musoko is not on the live service yet.'));

export function createLiveServices(): Services {
  const clock = { now: () => new Date() };
  const gateway: DataGateway = {
    ...createLiveCatalogue(clock.now),
    ...createLiveAccounts(),
    ...createLiveFarmer(),
      listPublicInstitutions: notYet,
      registerInstitution: notYet,
      getOwnInstitution: notYet,
      updateOwnInstitution: notYet,
      addInstitutionNeed: notYet,
      removeInstitutionNeed: notYet,
      submitBulkRequest: notYet,
      recordSearch: notYet,
      recordPreviewOpen: notYet,
      submitInquiry: notYet,
      getBuyerInquiry: notYet,
      listInquiriesForActor: notYet,
      replyToInquiry: notYet,
      recordInquiryOutcome: notYet,
      fileInquiry: notYet,
      listFarmsForAdmin: notYet,
      getFarmForAdmin: notYet,
      createFarmForFarmer: notYet,
      updateFarmAsAdmin: notYet,
      recordFarmConsent: notYet,
      recordFarmReview: notYet,
      approveFarmRegistration: notYet,
      declineFarmRegistration: notYet,
      listClaimsForAdmin: notYet,
      verifyClaim: notYet,
      removeClaimVerification: notYet,
      listModerationItems: notYet,
      setModeration: notYet,
      getPilotMetrics: notYet,
      listNoResultSearches: notYet,
      getRetentionView: notYet,
      updateRetentionSettings: notYet,
      runRetention: notYet,
  };
  return {
    mode: 'live',
    gateway,
    auth: createLiveAuth(),
    notifications: { send: notYet },
    map: {
      styleUrl: 'https://tiles.openfreemap.org/styles/positron',
      attribution: 'OpenFreeMap, data from OpenStreetMap contributors',
      defaultCentre: { lat: 34.55, lng: -91.2 },
      defaultZoom: 8,
    },
    images: { save: notYet, remove: notYet },
    clock,
    demo: null,
  };
}
