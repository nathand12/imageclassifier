// A generated picture for /api/photos/{id}/file and /thumb in mock mode.
// No real photo files exist in the mock API.

export function placeholderSvg(label: string, width: number, height: number): string {
  const safe = label.replace(/[<>&"]/g, '')
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" fill="#d5dde2"/>` +
    `<text x="50%" y="48%" text-anchor="middle" font-family="sans-serif" font-size="${Math.round(width / 14)}" fill="#37474f">test photo</text>` +
    `<text x="50%" y="58%" text-anchor="middle" font-family="sans-serif" font-size="${Math.round(width / 28)}" fill="#37474f">${safe}</text>` +
    `</svg>`
  )
}
