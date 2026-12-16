import { InterludeError } from 'interlude-sdk';

import { isAPIError } from '../api';

/** A sentence a learner can act on, for any error the app might hit. */
export function message(err: unknown): string {
  if (err instanceof InterludeError) {
    switch (err.code) {
      case 'invalid_credentials':
        return 'That email and password don’t match.';
      case 'email_already_exists':
        return 'There’s already an account with that email. Sign in instead.';
      case 'user_disabled':
        return 'This account has been switched off.';
      case 'rate_limited':
        return 'Too many tries. Wait a minute, then try again.';
      case 'provider_unavailable':
        return 'That sign-in option isn’t switched on yet. Try the other one.';
      case 'network_error':
        return 'Can’t reach the internet. Check your connection.';
      case 'storage_user_full':
        return 'Your photo space is full. Delete an old photo deck first.';
      case 'storage_file_too_large_for_project':
        return 'That photo is too large.';
      case 'storage_content_type_not_allowed':
        return 'Qono can’t take that kind of file.';
      case 'table_not_found':
      case 'column_not_found':
        return 'Qono’s data isn’t set up on this server yet. Whoever runs it needs to run its setup step (go run ./cmd/setup).';
    }
    return err.message;
  }
  if (isAPIError(err)) {
    // The backend's messages are written for learners.
    if (err.status === 0 || err.message.startsWith('TypeError')) return 'Can’t reach Qono. Check your connection.';
    return capitalize(err.message);
  }
  if (err instanceof TypeError) return 'Can’t reach Qono. Check your connection.';
  return 'Something went wrong. Try again.';
}

function capitalize(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.') : s;
}
