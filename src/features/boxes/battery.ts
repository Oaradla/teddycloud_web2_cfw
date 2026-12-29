import type { CfwBattery } from "../../api/types";

/** "2 h 10 min" */
export const durationText = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
};

/** a full run this much shorter than the longest one (percent of it) speaks for a worn battery */
const WORN_BELOW = 70;

/** worn: the last full run in percent of the longest; early: percent the last discharge was shorter
 *  than expected. Servers without the battery test report neither */
export const batteryWarning = (
    b: Pick<CfwBattery, "health" | "early">,
): { kind: "worn" | "early"; percent: number } | undefined => {
    if (b.health && b.health < WORN_BELOW) return { kind: "worn", percent: b.health };
    if (b.early) return { kind: "early", percent: b.early };
    return undefined;
};

/** the charge to show. On the charger the box measures the charger, so only what the measuring
 *  socket tells counts there; undefined: unknown */
export const batteryLevel = (
    b: Partial<Pick<CfwBattery, "station" | "percent" | "charging" | "chargePercent">>,
): number | undefined => {
    if (!b.station) return b.percent;
    if (b.charging === "full") return 100;
    return b.charging ? b.chargePercent : undefined;
};

/** green, yellow, orange, red; the warnings of the box itself win over its percentage */
export const batteryColor = (percent: number, low?: boolean, critical?: boolean): string => {
    if (critical || percent <= 10) return "#f5222d";
    if (low || percent <= 25) return "#fa8c16";
    if (percent <= 50) return "#fadb14";
    return "#52c41a";
};
