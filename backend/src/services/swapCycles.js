/**
 * MODULE 8, swap chains: the graph logic, with no database calls.
 * A "move" is one wish of one open swap request: { id, from, to, createdAt }, where from/to are study group
 * (template) ids and id is the request. A request with several desired groups gives several moves.
 * A chain is a loop of moves, so every group loses one student and gains one.
 */
export const MAX_CHAIN = 4;

const age = (chain) => chain.map((m) => new Date(m.createdAt).getTime()).sort((a, b) => a - b);

/** Shorter first; then the one with the older requests (oldest compared first). */
export function compareChains(a, b) {
  if (a.length !== b.length) return a.length - b.length;
  const x = age(a);
  const y = age(b);
  for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/** Every loop of 2 to MAX_CHAIN moves, each found once, best first. */
export function findCycles(moves) {
  const outgoing = new Map();
  for (const m of moves) {
    if (!outgoing.has(m.from)) outgoing.set(m.from, []);
    outgoing.get(m.from).push(m);
  }

  const cycles = [];
  const walk = (start, path, seen) => {
    for (const next of outgoing.get(path[path.length - 1].to) ?? []) {
      if (next.from === start) continue;
      // a loop is only built from its smallest group id, so it is not listed once per starting point
      if (next.from < start || seen.has(next.from)) continue;
      const longer = [...path, next];
      if (next.to === start) cycles.push(longer);
      else if (longer.length < MAX_CHAIN) walk(start, longer, new Set(seen).add(next.from));
    }
  };
  for (const [start, list] of outgoing) {
    for (const first of list) if (first.to > start) walk(start, [first], new Set([start]));
  }
  return cycles.sort(compareChains);
}

/** Keeps the best loops so that no request is in two of them. `cycles` must already be sorted. */
export function pickDisjoint(cycles) {
  const used = new Set();
  return cycles.filter((chain) => {
    if (chain.some((m) => used.has(m.id))) return false;
    chain.forEach((m) => used.add(m.id));
    return true;
  });
}
