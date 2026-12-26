// Forward only source parameters already supplied by the visitor. No persistence,
// generated campaign labels, or changes to the site's consent/tracking behavior.
export function withVisitorSource(destination, search) {
  const url = new URL(destination, window.location.origin);
  const incoming = new URLSearchParams(search);
  const keys = [...new Set(incoming.keys())].filter((key) =>
    /^utm_/i.test(key) || ['gclid', 'gbraid', 'wbraid', 'fbclid'].includes(key)
  );
  for (const key of keys) {
    url.searchParams.delete(key);
    for (const value of incoming.getAll(key)) url.searchParams.append(key, value);
  }
  return destination.startsWith('/') ? url.pathname + url.search + url.hash : url.href;
}
