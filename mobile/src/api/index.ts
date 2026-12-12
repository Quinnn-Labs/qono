import Client from './client';
import { API_URL } from '../lib/config';
import { interlude } from '../lib/interlude';

// client.ts is generated from the Go backend. Regenerate it with
// `npm run gen:client` after changing an endpoint.
//
// Every call carries the learner's Interlude access token; the backend asks
// Interlude whose it is. The SDK renews the token when it is close to expiry.
export const api = new Client(API_URL, {
  auth: async () => (await interlude.auth.getAccessToken()) ?? undefined,
});

export { isAPIError } from './client';
export type { study } from './client';
