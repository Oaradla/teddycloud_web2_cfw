import {
    ChevronDown,
    ChevronRight,
    FlaskConical,
    Gamepad2,
    Info,
    Radio,
    Settings2,
    SlidersHorizontal,
    TriangleAlert,
    X,
    Zap,
} from "lucide-react";
import { useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { tc } from "../../api/tc";
import { BatterySymbol } from "./BatterySymbol";
import { batteryLevel, batteryWarning, durationText } from "./battery";
import { cardWarning } from "./card";
import type { Box, CfwBox } from "../../api/types";
import { CFW_CAP } from "../../api/types";
import { ago, contentTitle, figureSubtitle, figureTitle, linkedContent } from "../../lib/format";
import { useAccess, useOwnerFilter } from "../../lib/access";
import { lang, t } from "../../lib/i18n";
import {
    keys,
    useAllTags,
    useBoxes,
    useBoxImage,
    useBoxState,
    useCfwBox,
    useSetting,
} from "../../lib/queries";
import { Empty, ErrorBox, Notice, Page, SearchField } from "../../ui/kit";
import { Popover } from "../../ui/Popover";
import { NewVersionNotice } from "../more/SystemPage";
import { FigurePic } from "../../ui/FigurePic";
import { TonieImage } from "../../ui/TonieImage";

export function BoxesPage() {
    const boxes = useBoxes();
    const cfwEnabled = useQuery({ queryKey: ["cfwEnabled"], queryFn: tc.cfwEnabled });
    const access = useAccess();
    const [params, setParams] = useSearchParams();
    const owners = params.getAll("owner");
    const ownerFilter = useOwnerFilter("boxes", owners);
    const [query, setQuery] = useState("");
    const [menu, setMenu] = useState(false);
    const menuBtn = useRef<HTMLButtonElement>(null);
    const toggleOwner = (user: string) => {
        const rest = owners.filter((u) => u !== user);
        setParams(
            { owner: rest.length < owners.length ? rest : [...owners, user] },
            { replace: true },
        );
    };
    const q = query.trim().toLowerCase();
    const list = (boxes.data ?? []).filter(
        (box) =>
            ownerFilter.keep(box.ID) &&
            (!q || `${box.boxName} ${box.ID}`.toLowerCase().includes(q)),
    );
    return (
        <Page title={t("common.boxes")}>
            {access.admin && <AdminNotices boxes={boxes.data ?? []} />}
            {boxes.isLoading && <BoxSkeleton />}
            {boxes.error && <ErrorBox error={boxes.error} retry={() => boxes.refetch()} />}
            {boxes.data && boxes.data.length === 0 && (
                <Empty
                    icon={<Radio size={30} />}
                    title={t("common.noBoxes")}
                    text={t("boxes.noBoxesText")}
                    action={
                        <a className="btn primary" href="#/setup">
                            {t("common.boxSetup")}
                        </a>
                    }
                />
            )}
            {Boolean(boxes.data?.length) && (
                <div className="sticky-tools">
                    <div className="toolbar">
                        <SearchField
                            value={query}
                            onChange={setQuery}
                            placeholder={t("boxes.searchBoxes")}
                        />
                        {ownerFilter.users.length > 0 && (
                            <button
                                ref={menuBtn}
                                className={`icon-btn filled filter-btn ${menu ? "active" : ""}`}
                                onClick={() => setMenu((v) => !v)}
                                aria-label={t("common.filterAndView")}
                            >
                                <SlidersHorizontal size={19} />
                                {owners.length > 0 && (
                                    <span className="count">{owners.length}</span>
                                )}
                            </button>
                        )}
                    </div>
                    {owners.length > 0 && (
                        <div className="active-filters">
                            {owners.map((u) => (
                                <button key={u} className="chip" onClick={() => toggleOwner(u)}>
                                    {u}
                                    <X size={14} />
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
            <Popover
                open={menu}
                onClose={() => setMenu(false)}
                anchor={menuBtn}
                title={t("common.filterAndView")}
                footer={
                    <>
                        <button
                            className="btn"
                            disabled={!owners.length}
                            onClick={() => setParams({}, { replace: true })}
                        >
                            {t("tonies.resetFilters")}
                        </button>
                        <button className="btn primary" onClick={() => setMenu(false)}>
                            {t("common.showN", { n: list.length })}
                        </button>
                    </>
                }
            >
                <div className="choice-group">
                    <div className="choice-label">{t("users.owners")}</div>
                    <div className="choice-options">
                        {ownerFilter.users.map((u) => (
                            <button
                                key={u}
                                type="button"
                                className={`chip ${owners.includes(u) ? "active" : ""}`}
                                aria-pressed={owners.includes(u)}
                                onClick={() => toggleOwner(u)}
                            >
                                {u}
                            </button>
                        ))}
                    </div>
                </div>
            </Popover>
            <div className="grid-boxes">
                {list.map((box) => (
                    <BoxCard key={box.ID} box={box} />
                ))}
            </div>
            {cfwEnabled.data === "true" && <CfwControls />}
        </Page>
    );
}

/** what an admin should know: a newer teddyCloud, new boxes still allowed, boxes without API access */
function AdminNotices({ boxes }: { boxes: Box[] }) {
    const allowNew = useSetting("core.allowNewBox");
    const apiAccess = useQueries({
        queries: boxes.map((b) => ({
            queryKey: [...keys.settings(b.ID), "toniebox.api_access"],
            queryFn: () => tc.getSetting("toniebox.api_access", b.ID),
        })),
    });
    const withoutApi = boxes
        .filter((_, i) => apiAccess[i]?.data === "false")
        .map((b) => b.boxName || b.ID);
    return (
        <>
            <NewVersionNotice />
            {allowNew.data === "true" && (
                <Notice>
                    <strong>{t("boxes.newBoxesAllowed")}</strong>
                    <br />
                    {t("boxes.newBoxesAllowedText")}
                    {withoutApi.length > 0 && (
                        <>
                            <br />
                            {t("boxes.boxesWithoutApi", { names: withoutApi.join(", ") })}
                        </>
                    )}
                </Notice>
            )}
        </>
    );
}

/** how a box with the custom firmware is used beyond the original: a quiet link below the boxes, closed */
function CfwControls() {
    const [open, setOpen] = useState(false);
    const items = [
        ["boxes.cfwControlsRestart", "boxes.cfwControlsRestartText"],
        ["boxes.cfwControlsBothEars", "boxes.cfwControlsBothEarsText"],
        ["boxes.cfwControlsAnyTag", "boxes.cfwControlsAnyTagText"],
        ["boxes.cfwControlsEvent", "boxes.cfwControlsEventText"],
        ["boxes.cfwControlsLocks", "boxes.cfwControlsLocksText"],
    ] as const;
    return (
        <div className="mt small muted">
            <button
                className="btn ghost small"
                style={{ color: "var(--fg-2)", paddingLeft: 0, gap: 6 }}
                onClick={() => setOpen(!open)}
                aria-expanded={open}
            >
                <Info size={14} />
                {t("boxes.cfwControls")}
                {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {open && (
                <div style={{ maxWidth: 720, lineHeight: 1.5 }}>
                    <p>{t("boxes.cfwControlsIntro")}</p>
                    {items.map(([title, text]) => (
                        <p key={title}>
                            <strong>{t(title)}</strong>
                            <br />
                            {t(text)}
                        </p>
                    ))}
                </div>
            )}
        </div>
    );
}

const BoxSkeleton = () => (
    <div className="grid-boxes">
        {[0, 1].map((i) => (
            <div key={i} className="skeleton" style={{ height: 190 }} />
        ))}
    </div>
);

export const batteryInfo = (cfw?: CfwBox) => {
    if (!cfw?.showBattery || !cfw.battery || !(cfw.capabilities & CFW_CAP.battery)) return null;
    const b = cfw.battery;
    if (b.implausible) return null;
    const volts = `${(b.mv / 1000).toLocaleString(lang(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} V`;
    // on the charger only a measuring socket tells the charge: the box measures the charger then
    const percent = batteryLevel(b);
    const charging = b.station ? b.charging : undefined;
    const warning = batteryWarning(b);
    // on the charger they are left over from before
    const low = !b.station && b.low;
    const critical = !b.station && b.critical;
    const icon = (
        <BatterySymbol percent={percent} station={b.station} low={low} critical={critical} />
    );
    const cls = critical
        ? "danger"
        : low || warning || (!b.station && percent !== undefined && percent < 15)
          ? "warn"
          : b.station
            ? "ok"
            : "";
    return {
        icon,
        cls,
        text: percent !== undefined ? `${percent} %` : b.station ? t("boxes.charging") : volts,
        volts,
        percent,
        remaining: !b.station && b.remainingMin ? durationText(b.remainingMin) : undefined,
        learned: Boolean(b.learned),
        station: b.station,
        /** by the measuring socket of the station */
        charging,
        chargeLeft:
            charging === "active" && b.chargeLeftMin ? durationText(b.chargeLeftMin) : undefined,
        warning,
        testing: b.test === "waiting" || b.test === "running",
        /** when the report is older than ten minutes (the box is off or asleep) */
        age: b.time && Date.now() - b.time * 1000 > 10 * 60_000 ? ago(b.time * 1000) : undefined,
    };
};

/** the battery in the badges of a box */
export function BatteryBadge({
    battery,
}: {
    battery: NonNullable<ReturnType<typeof batteryInfo>>;
}) {
    return (
        <span className={`badge ${battery.cls}`} title={battery.volts}>
            {battery.icon}
            {battery.testing && <FlaskConical size={13} aria-label={t("battery.start")} />}
            {battery.warning && <TriangleAlert size={13} />}
            {battery.station && battery.percent !== undefined && <Zap size={13} />}
            {battery.text}
        </span>
    );
}

/** a card whose transfers keep failing, in the badges of a box */
export const CardBadge = ({ cfw }: { cfw?: CfwBox }) =>
    cfw?.card && cardWarning(cfw.card) ? (
        <span className="badge warn" title={t("battery.cardWarning")}>
            <TriangleAlert size={13} />
            {t("battery.card")}
        </span>
    ) : null;

export const remoteAvailable = (cfw?: CfwBox) =>
    Boolean(
        cfw?.isCfw &&
        cfw.settings?.enabled &&
        cfw.settings.remoteControl &&
        cfw.capabilities & CFW_CAP.remote,
    );

function BoxCard({ box }: { box: Box }) {
    const access = useAccess();
    const state = useBoxState(box.ID);
    const cfw = useCfwBox(box.ID);
    const img = useBoxImage(box);
    const tags = useAllTags();
    const navigate = useNavigate();
    const s = state.data;
    const online = Boolean(s?.online || cfw?.online);
    const tag = s?.lastRuid ? tags.data?.find((x) => x.ruid === s.lastRuid) : undefined;
    const battery = batteryInfo(cfw);

    return (
        <div className="card">
            <Link to={`/box/${box.ID}`} className="box-card">
                <div className="box-card-head">
                    {img ? (
                        <img src={img} alt="" />
                    ) : (
                        <div style={{ width: 52, height: 52 }} className="tonie-pic-fallback">
                            <Radio size={24} />
                        </div>
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="box-card-name">{box.boxName || box.ID}</div>
                        <div className="box-card-meta">
                            <span className={`badge ${online ? "ok" : ""}`}>
                                <span className={`dot ${online ? "ok" : ""}`} />
                                {online ? t("boxes.online") : t("boxes.offline")}
                            </span>
                            {!online && s?.lastSeen ? <span>{ago(s.lastSeen)}</span> : null}
                            {battery && <BatteryBadge battery={battery} />}
                            <CardBadge cfw={cfw} />
                            {cfw?.isCfw && <span className="badge accent">CFW</span>}
                        </div>
                    </div>
                </div>
                {s?.lastRuid && (
                    <div className="now-on-box">
                        {tag ? (
                            <div style={{ width: 56, height: 56, flexShrink: 0 }}>
                                <FigurePic tag={tag} />
                            </div>
                        ) : (
                            <TonieImage size={56} />
                        )}
                        <div style={{ minWidth: 0 }}>
                            <div className="label">
                                {online ? t("boxes.onTheBox") : t("boxes.lastTonie")}
                            </div>
                            <div className="title">
                                {tag ? figureTitle(tag) : s.lastRuid.toUpperCase()}
                            </div>
                            <div className="sub">
                                {[
                                    tag
                                        ? linkedContent(tag)
                                            ? "→ " + contentTitle(linkedContent(tag)!)
                                            : figureSubtitle(tag)
                                        : "",
                                    s.lastRuidTime ? ago(s.lastRuidTime) : "",
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            </div>
                        </div>
                    </div>
                )}
            </Link>
            <div className="box-card-actions" style={{ padding: "0 16px 16px", marginTop: 0 }}>
                <button
                    className="btn small"
                    onClick={() => navigate(`/box/${box.ID}?focus=settings`)}
                >
                    <Settings2 size={16} />
                    {t("common.settings")}
                </button>
                {remoteAvailable(cfw) && online && access.can("box", box.ID, "box.cfw") && (
                    <button
                        className="btn small soft"
                        onClick={() => navigate(`/box/${box.ID}?focus=remote`)}
                    >
                        <Gamepad2 size={16} />
                        {t("boxes.remote")}
                    </button>
                )}
            </div>
        </div>
    );
}
