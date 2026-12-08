import { describe, expect, it } from "vitest";
import { resolveMerchant, searchMerchants } from "../merchants";
describe("resolveMerchant", () => {
    it("maps Amazon to online shopping not grocery", () => {
        const r = resolveMerchant("Amazon");
        expect(r.merchant).toBe("Amazon");
        expect(r.category).toBe("online");
        expect(r.matched).toBe(true);
    });
    it("maps Whole Foods to grocery", () => {
        const r = resolveMerchant("whole foods");
        expect(r.merchant).toBe("Whole Foods");
        expect(r.category).toBe("grocery");
    });
    it("maps Shell to gas", () => {
        expect(resolveMerchant("shell").category).toBe("gas");
    });
    it("keeps unknown merchants unmatched", () => {
        const r = resolveMerchant("Obscure Local Cafe");
        expect(r.matched).toBe(false);
        expect(r.merchant).toBe("Obscure Local Cafe");
    });
    it("falls back to other for unknown merchants without an mcc", () => {
        const r = resolveMerchant("Random Corner Shop");
        expect(r.matched).toBe(false);
        expect(r.category).toBe("other");
        expect(r.isOnline).toBe(true);
        expect(r.mcc).toBeUndefined();
    });
    it("matches mixed-case merchant names", () => {
        expect(resolveMerchant("AMAZON").merchant).toBe("Amazon");
        expect(resolveMerchant("WhOlE fOoDs").merchant).toBe("Whole Foods");
    });
    it("trims whitespace around the query", () => {
        const r = resolveMerchant("   target   ");
        expect(r.merchant).toBe("Target");
        expect(r.matched).toBe(true);
    });
    it("returns unmatched for empty strings", () => {
        const r = resolveMerchant("");
        expect(r.matched).toBe(false);
        expect(r.category).toBe("other");
    });
    it("returns unmatched for whitespace-only strings", () => {
        const r = resolveMerchant("   ");
        expect(r.matched).toBe(false);
        expect(r.category).toBe("other");
    });
    it("returns unmatched for special character inputs", () => {
        const r = resolveMerchant("###@@@");
        expect(r.matched).toBe(false);
        expect(r.category).toBe("other");
    });
});
describe("searchMerchants", () => {
    it("ranks exact Amazon above Amazon Fresh", () => {
        const hits = searchMerchants("amazon");
        expect(hits[0]?.name).toBe("Amazon");
    });
});
