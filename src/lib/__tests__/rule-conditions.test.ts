import { describe, expect, it } from "vitest";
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
});
