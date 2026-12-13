import Client from './client';
import { API_URL } from '../lib/config';
import { interlude } from '../lib/interlude';
import { keysHeader } from '../lib/keys';

// client.ts is generated from the Go backend. Regenerate it with
// `npm run gen:client` after changing an endpoint.
//
// Every call carries the learner's Interlude access token, which the backend
// checks with Interlude, and their own AI keys if they added any.
export const api = new Client(API_URL, {
  auth: async () => {
    const token = await interlude.auth.getAccessToken();
    if (!token) return undefined;
    return { Authorization: `Bearer ${token}`, AIKeys: (await keysHeader()) ?? '' };
  },
});

export { isAPIError } from './client';
export type { study } from './client';
