import type { DataGateway } from '../../ports/gateway';
import { GatewayError } from '../../ports/errors';
import type { FarmerGateway } from '../../ports/farmer';
import type { ActionResult } from './server/farmer-actions';

// Loaded on first use, so code that only builds the services (and unit tests)
// never pulls in the server side.
const actions = () => import('./server/farmer-actions');
const farmerAction: typeof import('./server/farmer-actions').farmerAction = async (...a) => (await actions()).farmerAction(...a);
const registerFarmerAction: typeof import('./server/farmer-actions').registerFarmerAction = async (...a) =>
  (await actions()).registerFarmerAction(...a);
import type { FarmerMethod } from './server/farmer-runner';

function unwrap<T>(result: ActionResult<T>): T {
  if (result.ok) return result.value;
  throw new GatewayError(result.error.code, result.error.message, result.error.detail);
}

/**
 * The farmer's own methods, run on the server (server actions) with the same
 * rules as the demo. The actor the screen passes is not sent: the server works
 * out who is calling from the session.
 */
export function createLiveFarmer(): FarmerGateway & Pick<DataGateway, 'farmerConfirmAvailability'> {
  const remote =
    <M extends FarmerMethod>(method: M) =>
    async (_actor: unknown, ...args: unknown[]) =>
      unwrap(await farmerAction(method, args)) as never;

  return {
    async registerFarmer(input) {
      return unwrap(await registerFarmerAction(input)) as never;
    },
    getOwnFarm: remote('getOwnFarm'),
    updateOwnProfile: remote('updateOwnProfile'),
    updateOwnPrivacy: remote('updateOwnPrivacy'),
    setOwnClaims: remote('setOwnClaims'),
    setOwnPickupOptions: remote('setOwnPickupOptions'),
    setOwnPublication: remote('setOwnPublication'),
    approveOwnProfile: remote('approveOwnProfile'),
    confirmOwnReview: remote('confirmOwnReview'),
    listOwnListings: remote('listOwnListings'),
    createListing: remote('createListing'),
    updateListing: remote('updateListing'),
    removeListing: remote('removeListing'),
    farmerSetAvailability: remote('farmerSetAvailability'),
    getFarmerNumbers: remote('getFarmerNumbers'),
    getFarmerPlanning: remote('getFarmerPlanning'),
    // "Still available" from a card is the same rule as from the dashboard.
    async farmerConfirmAvailability(_actor, productId) {
      const listing = unwrap(await farmerAction('farmerSetAvailability', [productId, { kind: 'still_available' }])) as {
        availability: Awaited<ReturnType<DataGateway['farmerConfirmAvailability']>>;
      };
      return listing.availability;
    },
  };
}
