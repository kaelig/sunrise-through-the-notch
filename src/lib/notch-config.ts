/**
 * Owner configuration for the selected notch (KTD13).
 *
 * `config/notch.json` names one enumerated candidate from data/candidates.json
 * and records whether the owner has validated the geometry on site (F3). With
 * no accounts and no admin surface (R11), a committed file plus a redeploy is
 * the only mechanism that exists — so it has to fail loudly. A build against a
 * candidate id that no longer exists would publish confident, wrong sunrise
 * times, which is worse than not building at all.
 */

import type { NotchCandidate } from "./horizon.ts";

/** Shape of config/notch.json. */
export interface NotchConfig {
  /** Id of the candidate in data/candidates.json, e.g. "notch-091". */
  candidateId: string;
  /** True once the owner has confirmed the geometry on site (F3). */
  validated: boolean;
}

/** The selected candidate's geometry plus its validation state. */
export interface SelectedNotch extends NotchCandidate {
  candidateId: string;
  validated: boolean;
}

/**
 * Validates a parsed config/notch.json payload. Throws on anything it cannot
 * fully understand — an unknown extra field is fine, a missing or mistyped
 * known field is not.
 */
export function parseNotchConfig(raw: unknown): NotchConfig {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(
      "invalid config/notch.json: expected an object with candidateId and validated",
    );
  }
  const record = raw as Record<string, unknown>;
  const { candidateId, validated } = record;
  if (typeof candidateId !== "string" || candidateId.length === 0) {
    throw new Error(
      "invalid config/notch.json: candidateId must be a non-empty string, " +
        `got ${JSON.stringify(candidateId)}`,
    );
  }
  if (typeof validated !== "boolean") {
    throw new Error(
      `invalid config/notch.json: validated must be a boolean, got ${JSON.stringify(validated)}`,
    );
  }
  return { candidateId, validated };
}

/**
 * Resolves the configured candidate id against the enumerated candidates.
 * Throws — naming every id it does know — rather than build an almanac against
 * a notch nobody selected.
 */
export function resolveNotch(
  config: NotchConfig,
  candidates: readonly NotchCandidate[],
): SelectedNotch {
  const candidate = candidates.find((entry) => entry.id === config.candidateId);
  if (!candidate) {
    const known =
      candidates.length === 0
        ? "(none — rerun `npm run horizon`)"
        : candidates.map((entry) => entry.id).join(", ");
    throw new Error(
      `config/notch.json selects unknown candidate "${config.candidateId}". ` +
        `Known candidate ids: ${known}`,
    );
  }
  return { ...candidate, candidateId: candidate.id, validated: config.validated };
}
