import 'server-only';
import { isAuthenticated } from '../auth';
import { feedbackOpenNow } from './questions';

/**
 * Can this visitor use the feedback form? On the live site, from the start of the launch; before that,
 * only organizers signed in to the dashboard (to try it). Preview and local copies are always open.
 */
export async function feedbackAvailable() {
  if (feedbackOpenNow() || process.env.VERCEL_ENV !== 'production') return true;
  return isAuthenticated();
}
