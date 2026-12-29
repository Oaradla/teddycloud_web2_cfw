import { useQuery } from "@tanstack/react-query";
import {
    FolderOpen,
    Headphones,
    ListMusic,
    Lock,
    Pause,
    Play,
    RefreshCw,
    SkipBack,
    SkipForward,
    Square,
    Volume1,
    Volume2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { tc } from "../../api/tc";
import type { CfwStatus } from "../../api/types";
import {
    ago,
    baseName,
    contentTitle,
    figureSubtitle,
    figureTitle,
    linkedContent,
    tagInfo,
    stripExt,
    tagTitle,
} from "../../lib/format";
import { cfwMessage, cfwThrow } from "../boxupdate/cfwMessages";
import { t } from "../../lib/i18n";
import { keys, useAllTags } from "../../lib/queries";
import { Sheet } from "../../ui/Sheet";
import { Row, SearchField, Slider, useUi } from "../../ui/kit";
import { FigurePic } from "../../ui/FigurePic";
import { TonieImage } from "../../ui/TonieImage";
import { LibraryPicker } from "../library/LibraryPicker";

export const useCfwStatus = (boxId: string, enabled = true) =>
    useQuery({
        queryKey: keys.cfwStatus(boxId),
        queryFn: () => tc.cfwStatus(boxId),
        refetchInterval: 2500,
        enabled,
    });

/** a figure on the box: the remote control does not take it off */
export const figureOnBox = (st: NonNullable<CfwStatus["status"]>) =>
    st.state === "idleWithFigure" || (st.state !== "idle" && !st.remotePlay);

export type PlaceTarget = { ruid: string } | { file: string };

/** plays a tonie or a library file on the box; what the remote control plays is stopped first,
 *  a figure on the box is not taken off */
export async function placeOnBox(boxId: string, what: PlaceTarget) {
    const state = async () => (await tc.cfwStatus(boxId)).status;
    const now = await state();
    if (now && figureOnBox(now)) throw new Error(t("boxes.figureOnBox"));
    if (now && now.state !== "idle") {
        await tc.cfwRemote(boxId, "stop").catch(cfwThrow);
        for (let i = 0; (await state())?.state !== "idle"; i++) {
            if (i === 16) throw new Error(t("boxes.commandFailed"));
            await new Promise((done) => window.setTimeout(done, 500));
        }
    }
    await tc.cfwRemote(boxId, "play", what).catch(cfwThrow);
}

/** remote control of a box with the custom firmware */
export function RemoteControl({ boxId }: { boxId: string }) {
    const ui = useUi();
    const status = useCfwStatus(boxId);
    const tags = useAllTags();
    const [vol, setVol] = useState<number | null>(null);
    const [pick, setPick] = useState(false);
    const [pickFile, setPickFile] = useState(false);
    const [filter, setFilter] = useState("");
    const refreshTimer = useRef(0);

    useEffect(() => {
        // a status request makes the box report its state on this connection
        tc.cfwRemote(boxId, "status").catch(() => undefined);
        return () => window.clearTimeout(refreshTimer.current);
    }, [boxId]);

    const send = async (command: string, extra: Record<string, unknown> = {}) => {
        if ("vibrate" in navigator) navigator.vibrate?.(10);
        try {
            const r = await tc.cfwRemote(boxId, command, extra);
            if (r && r.ok === false)
                ui.toast("error", t("boxes.commandFailed"), cfwMessage(r.message));
        } catch (e) {
            ui.toast("error", t("boxes.commandFailed"), cfwMessage(String((e as Error).message)));
        }
        window.clearTimeout(refreshTimer.current);
        refreshTimer.current = window.setTimeout(() => status.refetch(), 1200);
    };

    const place = async (what: PlaceTarget) => {
        await ui.run(() => placeOnBox(boxId, what));
        status.refetch();
    };

    const st = status.data?.status;
    const connected = status.data?.remote === true;
    const playing = st?.state === "playing";
    const tag = st?.ruid
        ? tags.data?.find((x) => x.ruid.toLowerCase() === st.ruid.toLowerCase())
        : undefined;
    // a tonie the list does not know yet, such as the hidden one of a stream: load the list again
    const unknown = Boolean(st?.ruid && tags.data && !tag);
    useEffect(() => {
        if (unknown && !tags.isFetching && Date.now() - tags.dataUpdatedAt > 3000) tags.refetch();
    });
    const limit = st?.limit || 15;
    const volume = vol ?? st?.volume ?? 0;
    const last = status.data?.lastResult;
    // unknown numbers stay numbers (t returns the key)
    const lastText = (key: string, n: number) => {
        const text = t(`boxes.${key}_${n}` as never);
        return text === `boxes.${key}_${n}` ? String(n) : text;
    };
    const stateText = st
        ? t(`boxes.state_${st.state}` as never)
        : connected
          ? "…"
          : t("boxes.remoteWaiting");

    const choices = (tags.data ?? [])
        .filter((x) => x.type !== "system" && (x.valid || x.source))
        .filter((x) => {
            const f = filter.trim().toLowerCase();
            if (!f) return true;
            const i = tagInfo(x);
            return `${i.series} ${i.episode} ${x.ruid}`.toLowerCase().includes(f);
        });

    return (
        <div className="card remote">
            <div className="row-gap" style={{ marginBottom: 8 }}>
                <TonieImage src={tag ? tagInfo(tag).picture : undefined} size={48} />
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 650 }}>
                        {st?.file
                            ? stripExt(baseName(st.file))
                            : tag
                              ? tagTitle(tag)
                              : st?.ruid
                                ? st.ruid.toUpperCase()
                                : t("boxes.noTonie")}
                    </div>
                    <div className="small muted">
                        {stateText}
                        {st?.remotePlay ? ` · ${t("boxes.remotePlay")}` : ""}
                        {st && st.chapter > 0
                            ? ` · ${t("common.chapterN", { n: st.chapter })}`
                            : ""}
                        {st?.headphones ? " · " : ""}
                        {st?.headphones && <Headphones size={13} style={{ verticalAlign: -2 }} />}
                    </div>
                </div>
                {st && (st.locks.slap || st.locks.tilt || st.locks.volume) && (
                    <span className="badge" title={t("boxes.locks")}>
                        <Lock size={12} />
                    </span>
                )}
            </div>
            <div className="remote-controls">
                <button
                    className="icon-btn"
                    onClick={() => send("prev")}
                    aria-label={t("boxes.previous")}
                >
                    <SkipBack size={22} fill="currentColor" />
                </button>
                <button
                    className="icon-btn"
                    onClick={() => send("stop")}
                    aria-label={t("boxes.stop")}
                >
                    <Square size={18} fill="currentColor" />
                </button>
                <button
                    className="icon-btn main"
                    onClick={() => send(playing ? "pause" : "continue")}
                    aria-label={playing ? t("common.pause") : t("common.play")}
                >
                    {playing ? (
                        <Pause size={28} fill="currentColor" />
                    ) : (
                        <Play size={28} fill="currentColor" style={{ marginLeft: 3 }} />
                    )}
                </button>
                <button
                    className="icon-btn"
                    onClick={() => setPick(true)}
                    aria-label={t("boxes.playTonie")}
                >
                    <ListMusic size={20} />
                </button>
                <button
                    className="icon-btn"
                    onClick={() => send("next")}
                    aria-label={t("common.next")}
                >
                    <SkipForward size={22} fill="currentColor" />
                </button>
            </div>
            <div className="vol-row">
                <Volume1 size={20} />
                <Slider
                    value={volume}
                    min={0}
                    max={limit}
                    onChange={setVol}
                    onCommit={(v) => {
                        send("volume", { volume: v });
                        window.setTimeout(() => setVol(null), 2500);
                    }}
                />
                <Volume2 size={20} />
            </div>
            {st && (
                <div className="small muted" style={{ marginTop: 4, textAlign: "center" }}>
                    {t("boxes.remoteVolume", {
                        step: volume,
                        limit,
                        output: t(st.headphones ? "boxes.headphones" : "boxes.speaker"),
                    })}
                </div>
            )}
            {!connected && (
                <div className="small muted" style={{ marginTop: 8 }}>
                    {t("boxes.remoteHint")}
                </div>
            )}
            <div className="remote-extra">
                <button
                    className="btn soft small"
                    disabled={!connected}
                    onClick={() => send("status")}
                >
                    <RefreshCw size={15} />
                    {t("boxes.remoteRefresh")}
                </button>
            </div>
            <div className="small muted" style={{ marginTop: 8 }}>
                {[
                    st?.time ? t("boxes.remoteAsOf", { when: ago(st.time * 1000) }) : "",
                    status.data?.queued ? t("boxes.remoteQueued", { n: status.data.queued }) : "",
                    last
                        ? t("boxes.remoteLast", {
                              command: lastText("command", last.command),
                              result: lastText("result", last.result),
                              when: ago(last.time * 1000),
                          })
                        : "",
                ]
                    .filter(Boolean)
                    .join(" · ")}
            </div>

            <Sheet open={pick} onClose={() => setPick(false)} title={t("boxes.playTonie")} full>
                <div style={{ marginBottom: 12 }}>
                    <SearchField value={filter} onChange={setFilter} />
                </div>
                <div className="list">
                    <Row
                        leading={<FolderOpen size={22} />}
                        title={t("boxes.playFromLibrary")}
                        onClick={() => {
                            setPick(false);
                            setPickFile(true);
                        }}
                    />
                    {choices.map((x) => (
                        <Row
                            key={x.ruid}
                            leading={
                                <div style={{ width: 44, height: 44, flexShrink: 0 }}>
                                    <FigurePic tag={x} />
                                </div>
                            }
                            title={figureTitle(x)}
                            sub={
                                linkedContent(x)
                                    ? `→ ${contentTitle(linkedContent(x)!)}`
                                    : figureSubtitle(x)
                            }
                            onClick={() => {
                                setPick(false);
                                place({ ruid: x.ruid });
                            }}
                            chevron={false}
                        />
                    ))}
                </div>
            </Sheet>
            <LibraryPicker
                open={pickFile}
                onClose={() => setPickFile(false)}
                title={t("boxes.playFromLibrary")}
                onPick={(source) => place({ file: source.replace(/^lib:\/\//, "") })}
            />
        </div>
    );
}
