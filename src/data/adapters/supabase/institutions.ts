import { GatewayError } from '../../ports/errors';
import type { InstitutionGateway } from '../../ports/institutions';
import type { ActionResult } from './server/farmer-actions';
import type { InstitutionMethod } from './server/institution-runner';

const actions = () => import('./server/institution-actions');

function unwrap<T>(result: ActionResult<T>): T {
  if (result.ok) return result.value;
  throw new GatewayError(result.error.code, result.error.message, result.error.detail);
}

/** Institutional buyers on the live service, run on the server. */
export function createLiveInstitutions(): InstitutionGateway {
  const remote =
    (method: InstitutionMethod) =>
    async (...args: unknown[]) =>
      unwrap(await (await actions()).institutionAction(method, args)) as never;
  return {
    listPublicInstitutions: remote('listPublicInstitutions'),
    registerInstitution: remote('registerInstitution'),
    getOwnInstitution: remote('getOwnInstitution'),
    updateOwnInstitution: remote('updateOwnInstitution'),
    addInstitutionNeed: remote('addInstitutionNeed'),
    removeInstitutionNeed: remote('removeInstitutionNeed'),
    async submitBulkRequest(input, signals) {
      return unwrap(await (await actions()).bulkRequestAction(input, signals));
    },
  };
}
