// The filters of Browse, by their names in the address.

export const FILTERS = ['where', 'habitat', 'family', 'color', 'size', 'seen'] as const
export type FilterName = (typeof FILTERS)[number]
