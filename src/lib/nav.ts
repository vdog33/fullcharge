// Small navigation helpers so Back always lands where people expect.

type NavLike = { getState: () => unknown; dispatch: (a: never) => void };
type St = { routes: { name: string }[]; index: number };

/** If a screen called `name` is already in the stack, go back to it (instead of stacking a second copy). */
export function popTo(nav: NavLike, name: string): boolean {
  const st = nav.getState() as St | undefined;
  if (!st?.routes) return false;
  let at = -1;
  for (let i = st.index; i >= 0; i--) if (st.routes[i].name === name) { at = i; break; }
  if (at < 0) return false;
  const n = st.index - at;
  if (n > 0) nav.dispatch({ type: 'POP', payload: { count: n } } as never);
  return true;
}

// VIN scanner → back to the Search screen it came from (no second Search on the stack).
let pendingVin: string | null = null;
export const setPendingVin = (v: string) => { pendingVin = v; };
export const takePendingVin = () => { const v = pendingVin; pendingVin = null; return v; };
