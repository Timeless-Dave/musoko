import type { AdminGateway } from '../../ports/admin';
import { GatewayError } from '../../ports/errors';
import type { AdminMethod } from './server/admin-runner';

// Loaded on first use, as for the farmer actions.
const adminAction: typeof import('./server/admin-actions').adminAction = async (...a) =>
  (await import('./server/admin-actions')).adminAction(...a);

/**
 * The administrator's farm-profile methods, run on the server with the demo's
 * rules. The actor the screen passes is not sent: the server works out who is
 * calling, and refuses anyone who is not an administrator on record.
 */
export function createLiveAdmin(): AdminGateway {
  const remote =
    (method: AdminMethod) =>
    async (_actor: unknown, ...args: unknown[]) => {
      const result = await adminAction(method, args);
      if (result.ok) return result.value as never;
      throw new GatewayError(result.error.code, result.error.message, result.error.detail);
    };
  return {
    listFarmsForAdmin: remote('listFarmsForAdmin'),
    getFarmForAdmin: remote('getFarmForAdmin'),
    createFarmForFarmer: remote('createFarmForFarmer'),
    updateFarmAsAdmin: remote('updateFarmAsAdmin'),
    recordFarmConsent: remote('recordFarmConsent'),
    recordFarmReview: remote('recordFarmReview'),
    approveFarmRegistration: remote('approveFarmRegistration'),
    declineFarmRegistration: remote('declineFarmRegistration'),
    listClaimsForAdmin: remote('listClaimsForAdmin'),
    verifyClaim: remote('verifyClaim'),
    removeClaimVerification: remote('removeClaimVerification'),
    listModerationItems: remote('listModerationItems'),
    setModeration: remote('setModeration'),
    getPilotMetrics: remote('getPilotMetrics'),
    listNoResultSearches: remote('listNoResultSearches'),
    getRetentionView: remote('getRetentionView'),
    updateRetentionSettings: remote('updateRetentionSettings'),
    runRetention: remote('runRetention'),
  };
}
