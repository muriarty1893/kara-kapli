import { signal } from '@preact/signals';

export interface Route {
  path: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, '');
  const [p, q = ''] = raw.split('?');
  return { path: p.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

export const route = signal<Route>(parse());

/** How many in-app screens are behind the current one, so Back never leaves the app. */
let depth = 0;

function update(scrollTop: boolean) {
  route.value = parse();
  if (scrollTop) window.scrollTo(0, 0);
}

const href = (to: string) => location.pathname + location.search + (to.startsWith('#') ? to : '#' + to);

/** Navigate forward; the phone's back button returns here. */
export function go(to: string) {
  history.pushState(null, '', href(to));
  depth++;
  update(true);
}

/** Replace the current screen, e.g. after saving a form so Back does not reopen it. */
export function replace(to: string) {
  history.replaceState(null, '', href(to));
  update(true);
}

/** Back within the app, or to `fallback` when this screen was opened directly. */
export function back(fallback = '/') {
  if (depth > 0) history.back();
  else replace(fallback);
}

window.addEventListener('popstate', () => {
  depth = Math.max(0, depth - 1);
  update(false);
});
window.addEventListener('hashchange', () => update(true));
