import { describe, expect, it } from "vitest";
import { cardSchema } from "../validators";

function baseCard() {
    return {
        nickname: "Travel",
        brand: "visa" as const,
        last4: "4242",
        expiryMonth: 8,
        expiryYear: new Date().getFullYear() + 3,
        creditLimit: 5000,
        isDefault: false,
        rewards: [
            { category: "travel" as const, multiplier: 3 },
        ],
    };
}

describe("cardSchema reward date windows", () => {
    it("accepts a chronologically ordered date window", () => {
        const result = cardSchema.safeParse({
            ...baseCard(),
            rewards: [
                {
                    category: "travel",
                    multiplier: 3,
                    validFrom: "2026-06-01",
                    validTo: "2026-08-31",
                },
            ],
        });
        expect(result.success).toBe(true);
    });

    it("accepts a window with only a start date", () => {
        const result = cardSchema.safeParse({
            ...baseCard(),
            rewards: [
                { category: "dining", multiplier: 2, validFrom: "2026-06-01" },
            ],
        });
        expect(result.success).toBe(true);
    });

    it("accepts rewards without any dates", () => {
        const result = cardSchema.safeParse(baseCard());
        expect(result.success).toBe(true);
    });

    it("rejects an inverted date window with a descriptive message", () => {
        const result = cardSchema.safeParse({
            ...baseCard(),
            rewards: [
                {
                    category: "grocery",
                    multiplier: 5,
                    validFrom: "2026-09-01",
                    validTo: "2026-01-15",
                },
            ],
        });
        expect(result.success).toBe(false);
        if (!result.success) {
            const message = result.error.issues.map((i) => i.message).join(" | ");
            expect(message).toContain("end date is before its start date");
        }
    });

    it("rejects negative cap cents", () => {
        const result = cardSchema.safeParse({
            ...baseCard(),
            rewards: [
                { category: "travel", multiplier: 3, capCents: -100 },
            ],
        });
        expect(result.success).toBe(false);
    });

    it("passes valid cap and rotating flags through", () => {
        const result = cardSchema.safeParse({
            ...baseCard(),
            rewards: [
                {
                    category: "travel",
                    multiplier: 3,
                    capCents: 5000,
                    isRotating: true,
                    validFrom: "2026-07-01",
                    validTo: "2026-09-30",
                },
            ],
        });
        expect(result.success).toBe(true);
        if (result.success) {
            const reward = result.data.rewards?.[0];
            expect(reward?.capCents).toBe(5000);
            expect(reward?.isRotating).toBe(true);
            expect(reward?.validFrom?.toISOString().slice(0, 10)).toBe("2026-07-01");
            expect(reward?.validTo?.toISOString().slice(0, 10)).toBe("2026-09-30");
        }
    });
});
