// Which images may be shown. The policy is the one constant below.

// Public domain, CC BY and CC BY-SA: commercial use allowed, credit only.
// To change the policy, edit this list and nothing else.
export const ALLOWED_LICENSES = ['cc0', 'pd', 'pdm', 'public-domain', 'cc-by', 'cc-by-sa']

// Licenses that are only allowed together with a credit line.
const NEEDS_CREDIT = ['cc-by', 'cc-by-sa']

// "CC BY-SA 4.0" -> "cc-by-sa", "CC0 1.0" -> "cc0": lowercase, trimmed,
// spaces and underscores become hyphens, a trailing version number is dropped.
export function normalizeLicense(license: string): string {
  return license
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-\d+(\.\d+)*$/, '')
}

export function isAllowedLicense(license: string | null): boolean {
  if (!license) return false
  return ALLOWED_LICENSES.includes(normalizeLicense(license))
}

// The full check for showing an image: allowed license, and a credit when the license asks for one.
export function canShowImage(license: string | null, credit: string | null): boolean {
  if (!license || !isAllowedLicense(license)) return false
  if (NEEDS_CREDIT.includes(normalizeLicense(license))) return Boolean(credit && credit.trim())
  return true
}

// A readable name for the credit line, e.g. "CC0 (public domain)" or "CC BY".
export function licenseLabel(license: string): string {
  switch (normalizeLicense(license)) {
    case 'cc0':
      return 'CC0 (public domain)'
    case 'pd':
    case 'pdm':
    case 'public-domain':
      return 'Public domain'
    case 'cc-by':
      return 'CC BY'
    case 'cc-by-sa':
      return 'CC BY-SA'
    default:
      return license.trim()
  }
}

// A link to the Creative Commons page, only for CC BY and CC BY-SA with a version ("CC BY-SA 4.0").
export function licenseUrl(license: string): string | null {
  const kind = normalizeLicense(license)
  const version = license.trim().match(/(\d+(?:\.\d+)?)$/)
  if (!version) return null
  if (kind === 'cc-by') return `https://creativecommons.org/licenses/by/${version[1]}/`
  if (kind === 'cc-by-sa') return `https://creativecommons.org/licenses/by-sa/${version[1]}/`
  return null
}
