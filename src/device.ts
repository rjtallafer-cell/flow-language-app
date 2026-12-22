import { useSyncExternalStore } from 'react';

// "Phone" means a touch screen; "computer" means a mouse or trackpad (plan: Card view).
const QUERY = '(hover: hover) and (pointer: fine)';

function subscribe(cb: () => void) {
  const m = window.matchMedia(QUERY);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}

export function useIsComputer(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches);
}
