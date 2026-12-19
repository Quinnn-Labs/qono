// What the learner may still ask of the server's AI today, through the saved
// copy, so screens that show it still open offline.
import { api } from '../api';
import { through } from './offline';

export function getAllowance() {
  return through('allowance', () => api.study.GetAllowance());
}
