/**
 * The one seeded generator the painted world runs on.
 *
 * Numerical Recipes' linear congruential generator, exactly as the star field
 * and the cloud puffs have always drawn it. Both fields are seeded rather than
 * random so a resize costs nothing and a screenshot taken twice looks the same
 * twice — which only holds while every caller draws from the same recurrence,
 * hence one copy here instead of one per module.
 *
 * The recurrence is a pinned constant, not an implementation detail: change a
 * multiplier and every seeded field in the app moves.
 */

/** A generator over 0..1 for `seed`, advancing one value per call. */
export function lcg(seed: number): () => number {
  let state = seed;
  return (): number => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}
