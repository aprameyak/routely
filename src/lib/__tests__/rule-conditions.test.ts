import { describe, expect, it } from "vitest";
import { conditionsMatch } from "../router";
import { ruleSchema } from "../validators";

const rule = (conditions: object) => ({ name: "Rule", action: "force", forceCardId: "card", conditions });

describe("rule conditions", () => {
    it("accepts a single channel", () => {
        expect(ruleSchema.safeParse(rule({ onlineOnly: true })).success).toBe(true);
        expect(ruleSchema.safeParse(rule({ inStoreOnly: true })).success).toBe(true);
    });

    it("rejects online only together with in store only", () => {
        expect(ruleSchema.safeParse(rule({ onlineOnly: true, inStoreOnly: true })).success).toBe(false);
    });

    it("matches Thursday through the last millisecond of leap day in local time", () => {
        const conditions = { daysOfWeek: [4] };
        const ctx = { amountCents: 100, merchant: "Cafe", category: "other", isOnline: false };
        expect(conditionsMatch(conditions, { ...ctx, at: new Date(2024, 1, 29, 23, 59, 59, 999) })).toBe(true);
        expect(conditionsMatch(conditions, { ...ctx, at: new Date(2024, 2, 1) })).toBe(false);
    });
});
