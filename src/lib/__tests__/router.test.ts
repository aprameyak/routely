import { describe, expect, it } from "vitest";
import { activeMultiplier, routePayment, type CardWithRewards } from "../router";
import type { Rule } from "@prisma/client";
function card(partial: Partial<CardWithRewards> & {
    id: string;
    nickname: string;
}): CardWithRewards {
    return {
        userId: "u1",
        brand: "visa",
        last4: "1111",
        tokenCipher: "x",
        tokenIv: "y",
        tokenTag: "z",
        expiryMonth: 12,
        expiryYear: 2030,
        color: "#000",
        isActive: true,
        isDefault: false,
        creditLimit: 10000,
        currentBalance: 0,
        networkHint: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        rewards: [{ category: "other", multiplier: 1, id: "r", cardId: partial.id, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null }],
        ...partial,
    } as CardWithRewards;
}
function rule(partial: Partial<Rule> & {
    id: string;
    action: string;
}): Rule {
    return {
        userId: "u1",
        name: "rule",
        description: null,
        enabled: true,
        priority: 100,
        conditions: "{}",
        forceCardId: null,
        preferCardId: null,
        excludeCardId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...partial,
    } as Rule;
}
describe("routePayment", () => {
    const sapphire = card({
        id: "sapphire",
        nickname: "Sapphire",
        isDefault: true,
        rewards: [
            { id: "1", cardId: "sapphire", category: "travel", multiplier: 5, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
            { id: "2", cardId: "sapphire", category: "other", multiplier: 1, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
        ],
    });
    const amex = card({
        id: "amex",
        nickname: "Amex Gold",
        brand: "amex",
        last4: "1005",
        rewards: [
            { id: "3", cardId: "amex", category: "dining", multiplier: 4, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
            { id: "4", cardId: "amex", category: "grocery", multiplier: 4, capCents: 10000, isRotating: false, validFrom: null, validTo: null, note: null },
            { id: "5", cardId: "amex", category: "other", multiplier: 1, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
        ],
    });
    const flex = card({
        id: "flex",
        nickname: "Freedom Flex",
        rewards: [
            { id: "6", cardId: "flex", category: "gas", multiplier: 5, capCents: null, isRotating: true, validFrom: null, validTo: null, note: null },
            { id: "7", cardId: "flex", category: "other", multiplier: 1, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
        ],
    });
    const cash = card({
        id: "cash",
        nickname: "Double Cash",
        rewards: [
            { id: "8", cardId: "cash", category: "other", multiplier: 2, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
        ],
    });
    const cards = [sapphire, amex, flex, cash];
    it("maximizes travel rewards on Sapphire", () => {
        const d = routePayment(cards, [], {
            amountCents: 20000,
            merchant: "United",
            category: "travel",
            isOnline: true,
        });
        expect(d.selectedCard?.id).toBe("sapphire");
        expect(d.multiplierUsed).toBe(5);
        expect(d.detail.strategy).toBe("maximize_rewards");
    });
    it("forces Amex on dining when rule matches", () => {
        const d = routePayment(cards, [
            rule({
                id: "force-dining",
                name: "Always Amex dining",
                action: "force",
                priority: 200,
                conditions: JSON.stringify({ categories: ["dining"] }),
                forceCardId: "amex",
            }),
        ], { amountCents: 5000, merchant: "Restaurant", category: "dining", isOnline: false });
        expect(d.selectedCard?.id).toBe("amex");
        expect(d.detail.strategy).toBe("force_rule");
        expect(d.multiplierUsed).toBe(4);
    });
    describe("day-of-week rules", () => {
        const weekend = rule({
            id: "force-weekend",
            action: "force",
            conditions: JSON.stringify({ daysOfWeek: [0, 6] }),
            forceCardId: "amex",
        });
        const tx = { amountCents: 5000, merchant: "Store", category: "other", isOnline: false };

        it.each([
            ["Friday", 5, "cash", "maximize_rewards", []],
            ["Saturday", 6, "amex", "force_rule", ["force-weekend"]],
            ["Sunday", 7, "amex", "force_rule", ["force-weekend"]],
            ["Monday", 8, "cash", "maximize_rewards", []],
        ] as const)("uses the expected card on %s", (_, date, cardId, strategy, appliedRuleIds) => {
            const d = routePayment(cards, [weekend], {
                ...tx,
                at: new Date(2024, 3, date, 12),
            });
            expect(d.selectedCard?.id).toBe(cardId);
            expect(d.detail.strategy).toBe(strategy);
            expect(d.detail.appliedRuleIds).toEqual(appliedRuleIds);
        });

        it("uses the highest-priority matching day rule when conditions overlap", () => {
            const sunday = rule({
                id: "force-sunday",
                action: "force",
                priority: 200,
                conditions: JSON.stringify({ daysOfWeek: [0] }),
                forceCardId: "flex",
            });
            const monday = rule({
                id: "force-monday",
                action: "force",
                priority: 300,
                conditions: JSON.stringify({ daysOfWeek: [1] }),
                forceCardId: "sapphire",
            });

            const d = routePayment(cards, [weekend, monday, sunday], {
                ...tx,
                at: new Date(2024, 3, 7, 12),
            });
            expect(d.selectedCard?.id).toBe("flex");
            expect(d.detail.strategy).toBe("force_rule");
            expect(d.detail.appliedRuleIds).toEqual(["force-sunday"]);
        });
    });
    it("excludes Sapphire on large online carts", () => {
        const d = routePayment(cards, [
            rule({
                id: "ex",
                name: "Skip Sapphire online",
                action: "exclude",
                priority: 120,
                conditions: JSON.stringify({ categories: ["online"], minAmount: 500, onlineOnly: true }),
                excludeCardId: "sapphire",
            }),
        ], { amountCents: 60000, merchant: "Amazon", category: "online", isOnline: true });
        expect(d.selectedCard?.id).toBe("cash");
        expect(d.detail.scores.find((s) => s.cardId === "sapphire")?.excluded).toBe(true);
    });
    it("picks Flex for gas at 5x", () => {
        const d = routePayment(cards, [], {
            amountCents: 4000,
            merchant: "Shell",
            category: "gas",
            isOnline: false,
        });
        expect(d.selectedCard?.id).toBe("flex");
        expect(d.multiplierUsed).toBe(5);
    });
    it("falls back to base rate when grocery cap exhausted", () => {
        const d = routePayment(cards, [], {
            amountCents: 5000,
            merchant: "Whole Foods",
            category: "grocery",
            isOnline: false,
            monthlySpendByCardCategory: { "amex:grocery": 10000 },
        });
        expect(d.selectedCard?.id).toBe("cash");
        expect(d.multiplierUsed).toBe(2);
    });
    it("declines when all cards exceed credit limit", () => {
        const limited = cards.map((c) => ({ ...c, creditLimit: 10, currentBalance: 9 }));
        const d = routePayment(limited, [], {
            amountCents: 50000,
            merchant: "Big Purchase",
            category: "other",
            isOnline: true,
        });
        expect(d.selectedCard).toBeNull();
        expect(d.detail.strategy).toBe("declined");
    });
    it("ignores inactive cards", () => {
        const d = routePayment([{ ...flex, isActive: false }, cash], [], { amountCents: 4000, merchant: "Shell", category: "gas", isOnline: false });
        expect(d.selectedCard?.id).toBe("cash");
    });
    it("treats expiryMonth as calendar month end (1-12)", () => {
        const expired = card({
            id: "old",
            nickname: "Expired",
            expiryMonth: 3,
            expiryYear: 2024,
            rewards: [
                { id: "x", cardId: "old", category: "other", multiplier: 10, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
            ],
        });
        const d = routePayment([expired, cash], [], {
            amountCents: 1000,
            merchant: "Store",
            category: "other",
            isOnline: true,
            at: new Date(2024, 3, 1),
        });
        expect(d.selectedCard?.id).toBe("cash");
    });
    it("keeps card valid through last day of expiry month", () => {
        const march = card({
            id: "march",
            nickname: "March Card",
            expiryMonth: 3,
            expiryYear: 2024,
            rewards: [
                { id: "x", cardId: "march", category: "other", multiplier: 10, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
            ],
        });
        const d = routePayment([march], [], {
            amountCents: 1000,
            merchant: "Store",
            category: "other",
            isOnline: true,
            at: new Date(2024, 2, 31, 12, 0, 0),
        });
        expect(d.selectedCard?.id).toBe("march");
    });
});
describe("activeMultiplier", () => {
    it("uses the rotating rate within its inclusive window and the base rate outside it", () => {
        const c = card({ id: "flex", nickname: "Flex" });
        const base = {
            ...c.rewards[0],
            multiplier: 2,
            validFrom: new Date("2024-02-01T00:00:00Z"),
            validTo: new Date("2024-03-31T23:59:59Z"),
        };
        c.rewards = [base, {
            ...base,
            id: "bonus",
            category: "travel",
            multiplier: 5,
            isRotating: true,
            validFrom: new Date("2024-02-29T00:00:00Z"),
            validTo: new Date("2024-02-29T23:59:59.999Z"),
        }];
        const rate = (at: string) => activeMultiplier(c, "travel", new Date(at)).multiplier;

        expect(rate("2024-02-28T23:59:59.999Z")).toBe(2);
        expect(rate("2024-02-28T19:00:00-05:00")).toBe(5);
        expect(rate("2024-02-29T23:59:59.999Z")).toBe(5);
        expect(rate("2024-03-01T00:00:00Z")).toBe(2);
        expect(rate("2024-04-01T00:00:00Z")).toBe(1);
    });

    it("reports rotating note", () => {
        const c = card({
            id: "flex",
            nickname: "Flex",
            rewards: [
                {
                    id: "1",
                    cardId: "flex",
                    category: "gas",
                    multiplier: 5,
                    capCents: null,
                    isRotating: true,
                    validFrom: null,
                    validTo: null,
                    note: null,
                },
            ],
        });
        const r = activeMultiplier(c, "gas", new Date());
        expect(r.multiplier).toBe(5);
        expect(r.note).toMatch(/Rotating/);
    });
});
describe("reward cap headroom", () => {
    const capped = card({
        id: "capped",
        nickname: "Capped Grocery",
        rewards: [
            { id: "c1", cardId: "capped", category: "grocery", multiplier: 4, capCents: 10000, isRotating: false, validFrom: null, validTo: null, note: null },
            { id: "c2", cardId: "capped", category: "other", multiplier: 1, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
        ],
    });
    const flat = card({
        id: "flat",
        nickname: "Flat 2x",
        rewards: [
            { id: "f1", cardId: "flat", category: "other", multiplier: 2, capCents: null, isRotating: false, validFrom: null, validTo: null, note: null },
        ],
    });
    const ctx = { merchant: "Whole Foods", category: "grocery", isOnline: false };
    it("applies the full bonus when the charge fits within headroom", () => {
        const d = routePayment([capped, flat], [], { ...ctx, amountCents: 5000, monthlySpendByCardCategory: { "capped:grocery": 2000 } });
        expect(d.selectedCard?.id).toBe("capped");
        expect(d.multiplierUsed).toBe(4);
        expect(d.rewardsEarned).toBeCloseTo(200);
    });
    it("blends bonus and base rate when the charge exceeds headroom", () => {
        const r = activeMultiplier(capped, "grocery", new Date(), { "capped:grocery": 9000 }, 50000);
        expect(r.multiplier * 500).toBeCloseTo(10 * 4 + 490 * 1);
        const d = routePayment([capped], [], { ...ctx, amountCents: 50000, monthlySpendByCardCategory: { "capped:grocery": 9000 } });
        expect(d.rewardsEarned).toBeCloseTo(530);
    });
    it("uses only the base rate when there is no headroom", () => {
        for (const spent of [10000, 59000]) {
            const d = routePayment([capped], [], { ...ctx, amountCents: 50000, monthlySpendByCardCategory: { "capped:grocery": spent } });
            expect(d.multiplierUsed).toBe(1);
            expect(d.rewardsEarned).toBeCloseTo(500);
        }
    });
    it("picks the flat card once cap math makes it worth more", () => {
        const d = routePayment([capped, flat], [], { ...ctx, amountCents: 50000, monthlySpendByCardCategory: { "capped:grocery": 9000 } });
        expect(d.selectedCard?.id).toBe("flat");
        expect(d.rewardsEarned).toBeCloseTo(1000);
        expect(d.detail.scores.find((s) => s.cardId === "capped")?.estimatedRewards).toBeCloseTo(530);
    });

    describe("deterministic tie-breaking", () => {
        const base = { amountCents: 10000, merchant: "Corner Shop", category: "other", isOnline: false } as const;

        it("prefers lower utilization when rewards tie below the penalty band", () => {
            const high = card({ id: "high", nickname: "High", creditLimit: 1000, currentBalance: 600 });
            const low = card({ id: "low", nickname: "Low", creditLimit: 1000, currentBalance: 500 });
            const d = routePayment([high, low], [], base);
            expect(d.selectedCard?.id).toBe("low");
        });

        it("prefers the lower balance when utilization is identical", () => {
            const heavy = card({ id: "heavy", nickname: "Heavy", creditLimit: 2000, currentBalance: 200 });
            const light = card({ id: "light", nickname: "Light", creditLimit: 1000, currentBalance: 100 });
            const d = routePayment([heavy, light], [], base);
            expect(d.selectedCard?.id).toBe("light");
        });

        it("prefers the default card when everything else ties", () => {
            const plain = card({ id: "plain", nickname: "Plain", creditLimit: 1000, currentBalance: 100 });
            const def = card({ id: "def", nickname: "Default", isDefault: true, creditLimit: 1000, currentBalance: 100 });
            const d = routePayment([plain, def], [], base);
            expect(d.selectedCard?.id).toBe("def");
        });

        it("falls back to nickname order for a fully tied, non-default pair", () => {
            const zed = card({ id: "zed", nickname: "Zed", creditLimit: 1000, currentBalance: 100 });
            const ace = card({ id: "ace", nickname: "Ace", creditLimit: 1000, currentBalance: 100 });
            const d = routePayment([zed, ace], [], base);
            expect(d.selectedCard?.id).toBe("ace");
        });

        it("is stable regardless of input order", () => {
            const zed = card({ id: "zed", nickname: "Zed", creditLimit: 1000, currentBalance: 100 });
            const ace = card({ id: "ace", nickname: "Ace", creditLimit: 1000, currentBalance: 100 });
            const a = routePayment([zed, ace], [], base);
            const b = routePayment([ace, zed], [], base);
            expect(a.selectedCard?.id).toBe("ace");
            expect(b.selectedCard?.id).toBe("ace");
        });
    });
});
