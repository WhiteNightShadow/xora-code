import type { Effort, ModelSummary } from '@xora/protocol';

export const EFFORTS: readonly Effort[] = ['off', 'low', 'medium', 'high', 'max'];

/**
 * The thinking levels a model offers, in order: its own, plus "off" when its thinking can be switched off. None
 * for a model without thinking, or one the app knows nothing about.
 */
export function effortsOf(reasoning: ModelSummary['reasoning'] | undefined): Effort[] {
    if (!reasoning || reasoning.mode === 'none') return [];
    return EFFORTS.filter((effort) =>
        effort === 'off' ? reasoning.mode === 'toggle' : reasoning.efforts.includes(effort),
    );
}

/**
 * The level a new conversation starts with: what the user picked here, else the one set for new conversations,
 * else the model's own default; always one the model offers. Undefined when it offers none.
 */
export function startingEffort(
    reasoning: ModelSummary['reasoning'] | undefined,
    usual: Effort | undefined,
    picked: Effort | '',
): Effort | undefined {
    const efforts = effortsOf(reasoning);
    if (efforts.length === 0) return undefined;
    for (const candidate of [picked || undefined, usual, reasoning?.defaultEffort]) {
        if (candidate && efforts.includes(candidate)) return candidate;
    }
    return efforts[0];
}

/**
 * Resolves a stored thread effort onto what the active model actually offers, so switching models in an existing
 * conversation never leaves the effort picker blank (`—`) or stuck on an unsupported level.
 */
export function effectiveEffort(
    reasoning: ModelSummary['reasoning'] | undefined,
    value: Effort | undefined,
): Effort | undefined {
    const efforts = effortsOf(reasoning);
    if (efforts.length === 0) return undefined;
    if (value && efforts.includes(value)) return value;
    if (value === 'off') return efforts[0];
    if (value) {
        const ranked: Effort[] = ['low', 'medium', 'high', 'max'];
        const target = ranked.indexOf(value);
        const supported = efforts.filter((item): item is Effort => item !== 'off');
        let best: Effort | undefined;
        let bestDist = Number.POSITIVE_INFINITY;
        for (const candidate of supported) {
            const dist = Math.abs(ranked.indexOf(candidate) - target);
            if (dist < bestDist || (dist === bestDist && best && ranked.indexOf(candidate) > ranked.indexOf(best))) {
                best = candidate;
                bestDist = dist;
            }
        }
        if (best) return best;
    }
    return startingEffort(reasoning, undefined, '');
}
