/**
 * App links that open the Android app (architecture §6.2), used by the widgets:
 *   selfnotes://notes/{id}                  → /notes/{id}
 *   selfnotes://notes/new?type=list|text    → /notes/new?type=…
 *   selfnotes://notes/new?type=text&title=…&text=…  → the same, with them (NOTE-29: shared text)
 *   https://<server>/s/<token>              → /s/<token>?server=https://<server> (NOTE-30: App Links)
 * Parsed by hand: older WebViews do not parse hosts of non-http URLs.
 */
const LINK = /^selfnotes:\/\/notes\/([^/?#]+)\/?(?:\?([^#]*))?(?:#.*)?$/i;
/** NOTE-30: a share link of a server, opened in the app through Android App Links. */
const SHARE_LINK = /^https:\/\/([a-z0-9.-]+(?::\d+)?)\/s\/([A-Za-z0-9_-]{20,100})\/?(?:[?#].*)?$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The in-app path for an app link, or null when the link is not one of ours. */
export function deepLinkPath(url: string): string | null {
  const share = SHARE_LINK.exec(url.trim());
  if (share) return `/s/${share[2]}?server=${encodeURIComponent(`https://${share[1]!.toLowerCase()}`)}`;
  const match = LINK.exec(url.trim());
  if (!match) return null;
  const [, target = '', query = ''] = match;
  if (target === 'new') {
    const params = new URLSearchParams(query);
    const out = new URLSearchParams({ type: params.get('type') === 'list' ? 'list' : 'text' });
    for (const name of ['title', 'text'] as const) {
      const value = params.get(name);
      if (value) out.set(name, value);
    }
    return `/notes/new?${out}`;
  }
  return UUID.test(target) ? `/notes/${target.toLowerCase()}` : null;
}
