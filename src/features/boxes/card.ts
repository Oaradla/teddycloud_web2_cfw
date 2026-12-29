import type { CfwCard } from "../../api/types";

/** this many failed transfers, the last within this many days, speak for a failing card */
const WARN_ERRORS = 5;
const WARN_DAYS = 30;

/** 0-100, undefined while the box does not know the free space */
export const cardUsedPercent = (card: CfwCard): number | undefined =>
    card.freeMb === undefined || !card.totalMb
        ? undefined
        : Math.round(100 - (100 * Math.min(card.freeMb, card.totalMb)) / card.totalMb);

export const cardWarning = (card: CfwCard, now = Date.now() / 1000): boolean =>
    card.readErrors + card.writeErrors >= WARN_ERRORS &&
    now - card.errorTime < WARN_DAYS * 24 * 3600;

/** MB as GB with one decimal place */
export const gigabytes = (mb: number, locale?: string): string =>
    `${(mb / 1024).toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} GB`;
