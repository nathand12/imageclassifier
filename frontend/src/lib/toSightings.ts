// SightingRow[] (API) -> Sightings keyed by bird id.

import type { SightingRow } from '../types/api'
import type { Sightings } from '../types/view'
import { getBirdTheme } from './colors'
import { toCreditedPhoto } from './toBirdView'

export function toSightings(rows: SightingRow[]): Sightings {
  const result: Sightings = {}
  for (const row of rows) {
    result[row.species_id] = {
      count: row.count,
      manualCount: row.manual_count,
      name: row.name,
      pop: getBirdTheme(row.colors, row.species_id).pop,
      firstSeen: row.first_seen,
      lastSeen: row.last_seen,
      photo: toCreditedPhoto(row.photo),
    }
  }
  return result
}
