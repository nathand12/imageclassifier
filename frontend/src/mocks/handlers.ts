// Every mock endpoint of API.md, in one list. Each file in handlers/ covers one area.

import { authHandlers } from './handlers/auth'
import { birdHandlers } from './handlers/birds'
import { photoHandlers } from './handlers/photos'
import { sightingHandlers } from './handlers/sightings'

export const handlers = [...authHandlers, ...birdHandlers, ...photoHandlers, ...sightingHandlers]
