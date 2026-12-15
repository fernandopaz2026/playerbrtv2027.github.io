export function upgradeToHttps(url: string): string {
  if (typeof window === 'undefined') return url
  if (window.location.protocol !== 'https:') return url
  if (!/^http:\/\//i.test(url)) return url
  return url.replace(/^http:\/\//i, 'https://').replace(/^(https:\/\/[^/]+):80(?=\/|$)/i, '$1')
}
