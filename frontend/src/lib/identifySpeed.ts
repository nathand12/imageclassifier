// How many photos of a folder are sent at once. The model service measures what the computer can
// take (processor and free memory); the user's setting can only lower that.

import { fetchPhotosAtOnce } from '../api/photos'
import { getPreferences, type IdentifySpeed } from './preferences'

// Until the service has answered.
const TO_START = 2

// A browser opens six connections to a server at most. One stays free, so pages still load.
const MOST_UPLOADS = 5

let measured = TO_START

export function photosAtOnce(speed: IdentifySpeed, computer: number): number {
  const most = Math.max(1, Math.min(MOST_UPLOADS, computer))
  if (speed === 'light') return 1
  return speed === 'balanced' ? Math.ceil(most / 2) : most
}

export const uploadLimit = () => photosAtOnce(getPreferences().identifySpeed, measured)

// Asks again, because the free memory changes. Without an answer the last number stays.
export async function measureUploadLimit(): Promise<void> {
  try {
    measured = await fetchPhotosAtOnce()
  } catch {
    // The model may still be loading.
  }
}
