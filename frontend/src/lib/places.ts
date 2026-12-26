// US states, Canadian provinces and the regions made of them, for "where it lives".

export type PlaceOption = { value: string; name: string }

const list = (text: string): PlaceOption[] =>
  text.split('|').map((entry) => ({ value: entry.slice(0, 2), name: entry.slice(3) }))

export const STATES = list(
  'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming',
)
export const PROVINCES = list(
  'AB Alberta|BC British Columbia|MB Manitoba|NB New Brunswick|NL Newfoundland and Labrador|NT Northwest Territories|NS Nova Scotia|NU Nunavut|ON Ontario|PE Prince Edward Island|QC Quebec|SK Saskatchewan|YT Yukon',
)

export const REGIONS: (PlaceOption & { states: string[] })[] = [
  ['east-coast', 'East Coast', 'ME NH MA RI CT NY NJ DE MD VA NC SC GA FL'],
  ['west-coast', 'West Coast', 'CA OR WA'],
  ['gulf-coast', 'Gulf Coast', 'TX LA MS AL FL'],
  ['northeast', 'Northeast', 'ME NH VT MA RI CT NY NJ PA'],
  ['southeast', 'Southeast', 'VA WV KY TN NC SC GA FL AL MS AR LA'],
  ['midwest', 'Midwest', 'OH MI IN IL WI MN IA MO'],
  ['plains', 'Great Plains', 'ND SD NE KS OK'],
  ['mountains', 'Rocky Mountains', 'MT ID WY CO UT'],
  ['southwest', 'Southwest', 'AZ NM NV UT'],
  ['canada', 'Canada', PROVINCES.map((p) => p.value).join(' ')],
].map(([value, name, states]) => ({ value, name, states: states.split(' ') }))

// The state codes a choice stands for. An unknown choice filters nothing.
export function statesOf(place: string | null): string[] {
  const region = REGIONS.find((r) => r.value === place)
  if (region) return region.states
  return [...STATES, ...PROVINCES].some((s) => s.value === place) ? [place as string] : []
}

export function placeName(place: string | null): string | null {
  return [...REGIONS, ...STATES, ...PROVINCES].find((p) => p.value === place)?.name ?? null
}

// "Found in 31 US states and 6 provinces: Alabama, Arkansas, ..."; null when nothing is known.
export function foundIn(codes: string[]): string | null {
  const states = STATES.filter((s) => codes.includes(s.value))
  const provinces = PROVINCES.filter((p) => codes.includes(p.value))
  const parts = [
    states.length && `${states.length} US ${states.length === 1 ? 'state' : 'states'}`,
    provinces.length &&
      `${provinces.length} Canadian ${provinces.length === 1 ? 'province' : 'provinces'}`,
  ].filter(Boolean)
  if (parts.length === 0) return null
  const names = [...states, ...provinces].map((p) => p.name).join(', ')
  return `Regularly seen in ${parts.join(' and ')}: ${names}.`
}
