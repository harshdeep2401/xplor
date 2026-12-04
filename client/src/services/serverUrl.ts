// Files the server stores or ships (/uploads/..., /static/...) are served from
// the API's origin (e.g. http://localhost:5001/uploads/…?exp=…&sig=…), while
// VITE_API_URL carries the /api prefix. Absolute URLs (R2 signed links,
// external links) pass through. When the server also serves the app (one
// origin, VITE_API_URL=/api), the base is this page's own address.
export function resolveServerUrl(
  url: string,
  apiUrl: string = import.meta.env.VITE_API_URL,
): string {
  if (/^(https?:|blob:|data:)/i.test(url)) return url
  return new URL(url, new URL(apiUrl, window.location.origin)).toString()
}
