import { describe, expect, it } from "vitest";

import { cardUsedPercent, cardWarning, gigabytes } from "./card";

const NOW = 1_800_000_000;
const card = (values = {}) => ({
    totalMb: 7600,
    freeMb: 1900,
    readErrors: 0,
    writeErrors: 0,
    since: NOW - 1000,
    errorTime: 0,
    time: NOW,
    ...values,
});

describe("the SD card of a box", () => {
    it("shows how full it is, once the box knows", () => {
        expect(cardUsedPercent(card())).toBe(75);
        expect(cardUsedPercent(card({ freeMb: 0 }))).toBe(100);
        expect(cardUsedPercent(card({ freeMb: undefined }))).toBeUndefined();
    });
    it("warns of several recent errors, not of a single or an old one", () => {
        expect(cardWarning(card(), NOW)).toBe(false);
        expect(cardWarning(card({ readErrors: 1, errorTime: NOW }), NOW)).toBe(false);
        expect(cardWarning(card({ readErrors: 3, writeErrors: 2, errorTime: NOW }), NOW)).toBe(
            true,
        );
        expect(cardWarning(card({ readErrors: 9, errorTime: NOW - 40 * 86400 }), NOW)).toBe(false);
    });
    it("writes gigabytes", () => {
        expect(gigabytes(7600, "en")).toBe("7.4 GB");
    });
});
