import { describe, expect, it } from "vitest";

import { batteryColor, batteryLevel, batteryWarning, durationText } from "./battery";

describe("the battery of a box", () => {
    it("warns of a run much shorter than the longest, before an early warning of the box", () => {
        expect(batteryWarning({ health: 55, early: 30 })).toEqual({ kind: "worn", percent: 55 });
        expect(batteryWarning({ health: 90, early: 30 })).toEqual({ kind: "early", percent: 30 });
    });
    it("does not warn of a good battery, one measured once, or without the values", () => {
        expect(batteryWarning({ health: 70, early: 0 })).toBeUndefined();
        expect(batteryWarning({ health: 0, early: 0 })).toBeUndefined();
        expect(batteryWarning({})).toBeUndefined();
    });
    it("writes hours and minutes", () => {
        expect(durationText(569)).toBe("9 h 29 min");
        expect(durationText(42)).toBe("42 min");
    });
    it("draws the measured level, on the charger only what the socket tells", () => {
        expect(batteryLevel({ percent: 63 })).toBe(63);
        expect(batteryLevel({ station: true, percent: 63 })).toBeUndefined();
        expect(batteryLevel({ station: true, charging: "active", chargePercent: 40 })).toBe(40);
        expect(batteryLevel({ station: true, charging: "full" })).toBe(100);
    });
    it("turns from green over yellow and orange to red, a warning of the box wins", () => {
        const colors = [80, 50, 25, 10].map((percent) => batteryColor(percent));
        expect(new Set(colors).size).toBe(4);
        expect(batteryColor(80, true)).toBe(colors[2]);
        expect(batteryColor(80, true, true)).toBe(colors[3]);
    });
});
