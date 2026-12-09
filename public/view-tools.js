export const deckCodes = ['SCD', 'CD', 'WSP', 'MD'];

// Keep floor discovery independent of the 14 branches used for support search.
export function indexDecks(tree) {
  const decks = new Map(deckCodes.map((code) => [code, []]));
  if (!tree) return decks;
  const pending = [tree.getRootId()];
  while (pending.length) {
    const id = pending.pop();
    const name = String(tree.getNodeName(id) ?? '').split('/').at(-1).trim().toUpperCase();
    const code = /^(?:DDA-(?:(?:ELE|INS|TEL)-)?)?(SCD|CD|WSP|MD)$/.exec(name)?.[1];
    if (id !== tree.getRootId() && code) {
      decks.get(code).push(id);
      continue;
    }
    tree.enumNodeChildren(id, (child) => { pending.push(child); });
  }
  return decks;
}

export function sectionPlane(T, bounds, axis, fraction, reverse) {
  if (axis === '' || bounds.isEmpty()) return [];
  const coordinate = bounds.min[axis] + (bounds.max[axis] - bounds.min[axis]) * fraction;
  const sign = reverse ? -1 : 1;
  return [new T.Vector4(axis === 'x' ? sign : 0, axis === 'y' ? sign : 0,
    axis === 'z' ? sign : 0, -sign * coordinate)];
}
