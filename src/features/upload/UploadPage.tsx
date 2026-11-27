import { useQueryClient } from "@tanstack/react-query";
import {
    ArrowDownWideNarrow,
    CheckCircle2,
    Disc3,
    FileAudio,
    Folder,
    FolderOpen,
    GripVertical,
    Trash2,
    UploadCloud,
} from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { tc } from "../../api/tc";
import { baseName, bytes, isAudio, joinPath, parentPath, stripExt } from "../../lib/format";
import { t } from "../../lib/i18n";
import { CoverPicker } from "../models/CoverPicker";
import { saveAlbumModel, uploadCover } from "../models/albumModel";
import { confirmReplace } from "./confirmReplace";
import { BrowserEncodeError, uploadAudio, uploadEntry } from "./uploadAudio";
import { useAccess } from "../../lib/access";
import { useInvalidateTags, useSetting } from "../../lib/queries";
import { Notice, Page, Row, Section, Segmented, useUi } from "../../ui/kit";
import { useDragSort } from "../../ui/useDragSort";
import { byTrackNumber, readTrackNumber } from "../../lib/trackNumber";
import { LibraryPicker } from "../library/LibraryPicker";
import { TagPicker } from "../tonies/TagPicker";

interface Item {
    id: number;
    file: File;
    title: string;
}

type Mode = "taf" | "split";
type Encoder = "browser" | "server";

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "_").trim();

export function UploadPage() {
    const [params] = useSearchParams();
    const [folder, setFolder] = useState(params.get("path") || "/");
    const [items, setItems] = useState<Item[]>([]);
    const [name, setName] = useState("");
    const [mode, setMode] = useState<Mode>("taf");
    const useFrontend = useSetting("encode.use_frontend");
    const bitrate = useSetting("encode.bitrate");
    const [encoderChoice, setEncoder] = useState<Encoder | null>(null);
    // what the server suggests (encode.use_frontend) until the user picks
    const encoder: Encoder = encoderChoice ?? (useFrontend.data === "false" ? "server" : "browser");
    const [over, setOver] = useState(false);
    const [busy, setBusy] = useState<{ step: string; progress: number } | null>(null);
    const [done, setDone] = useState<string | null>(null);
    const [pickFolder, setPickFolder] = useState(false);
    const [assign, setAssign] = useState(false);
    const [doneFolder, setDoneFolder] = useState<string | null>(null);
    const [cover, setCover] = useState<File | null>(null);
    const [series, setSeries] = useState("");
    const input = useRef<HTMLInputElement>(null);
    const nextId = useRef(1);
    const running = useRef(false);
    const ui = useUi();
    const qc = useQueryClient();
    const navigate = useNavigate();
    const invalidateTags = useInvalidateTags();
    const access = useAccess();
    const writable = access.can("folder", folder, "folder.write");

    const audioCount = items.filter((i) => isAudio(i.file.name)).length;
    const canTaf = items.length > 0 && audioCount === items.length;
    const plain = !canTaf;

    const add = (files: FileList | File[]) => {
        if (running.current) return; // a drop while an upload runs
        const list = [...files].sort((a, b) =>
            a.name.localeCompare(b.name, undefined, { numeric: true }),
        );
        setDone(null);
        setItems((cur) => {
            const next = [
                ...cur,
                ...list.map((file) => ({ id: nextId.current++, file, title: stripExt(file.name) })),
            ];
            if (!name && next.length)
                setName(
                    next.length === 1
                        ? stripExt(next[0].file.name)
                        : safeName(
                              next[0].file.webkitRelativePath.split("/")[0] ||
                                  stripExt(next[0].file.name),
                          ),
                );
            return next;
        });
    };

    const saveAlbum = async (
        tafPath: string,
        title: string,
        titles: string[],
        picture: File | null,
        tapPath?: string,
        known?: { audioId: number; sha1Hash: string },
    ) => {
        const dir = parentPath(tafPath);
        await qc.invalidateQueries({ queryKey: ["files", dir] });
        // the TAF of a playlist is not in the file list, its header comes with the upload
        const header =
            known ?? (await tc.files(dir)).find((f) => f.name === baseName(tafPath))?.tafHeader;
        if (!header) throw new Error(t("common.noAudioId"));
        let pic = "";
        if (picture) {
            try {
                pic = await uploadCover(picture);
            } catch {
                // the chapter names are saved anyway
                ui.toast("error", t("upload.coverNotSaved"), t("common.imageFolderReadOnly"));
            }
        }
        // the playlist too, by its own audio id: the album TAF is only built from it and may go
        const tap = tapPath ? await tc.readTap(tapPath).catch(() => null) : null;
        const ids = [String(header.audioId)];
        if (tap?.audio_id) ids.push(String(tap.audio_id));
        // with a series the name is its episode
        await saveAlbumModel({
            ids,
            hash: header.sha1Hash,
            series: series.trim() || title.trim(),
            episodes: series.trim() ? title.trim() : "",
            tracks: titles,
            pic,
        });
        qc.invalidateQueries({ queryKey: ["customModels"] });
        qc.invalidateQueries({ queryKey: ["aclMine"] });
        invalidateTags();
    };

    const sorter = useDragSort(items.length, (from, to) =>
        setItems((cur) => {
            const next = [...cur];
            next.splice(to, 0, ...next.splice(from, 1));
            return next;
        }),
    );

    /** the order the files' tags give (disc and track number) */
    const sortByTrackNumber = async () => {
        const list = items;
        const numbers = await Promise.all(
            list.map((i) => readTrackNumber(i.file).catch(() => null)),
        );
        if (!numbers.some(Boolean)) return ui.toast("info", t("upload.noTrackNumbers"));
        // only when nothing was added or removed meanwhile
        setItems((cur) => (cur === list ? byTrackNumber(list, numbers) : cur));
    };

    const start = async () => {
        // the state updates later: a ref stops a second click at once
        if (running.current) return;
        running.current = true;
        // show at once: preparing the first file takes a moment
        setBusy({ step: t("upload.starting"), progress: 0 });
        try {
            if (plain) {
                if (
                    !(await confirmReplace(
                        ui,
                        folder,
                        items.map((i) => i.file.name),
                    ))
                )
                    return;
                setBusy({ step: t("upload.uploading"), progress: 0 });
                await tc.uploadFiles(
                    items.map((i) => i.file),
                    folder,
                    (p) => setBusy({ step: t("upload.uploading"), progress: p }),
                );
                setDone(items.length === 1 ? joinPath(folder, items[0].file.name) : "");
                setDoneFolder(folder);
            } else {
                const titles = items.map((i) => i.title.trim() || stripExt(i.file.name));
                const job = {
                    files: items.map((i) => i.file),
                    titles,
                    name: name.trim() || "Upload",
                    folder,
                    split: mode === "split",
                    encoder,
                    bitrate: Number(bitrate.data) || 96,
                };
                const entry = uploadEntry(job);
                const folderEntry = !entry.endsWith(".taf");
                if (
                    !(await confirmReplace(
                        ui,
                        folder,
                        [entry],
                        folderEntry ? "upload.existsFolder" : undefined,
                    ))
                )
                    return;
                const step = (text: string, progress: number) => setBusy({ step: text, progress });
                let result;
                try {
                    result = await uploadAudio(job, step);
                } catch (e) {
                    if (!(e instanceof BrowserEncodeError)) throw e;
                    // the browser could not encode (old browser, no memory): let the server do it
                    ui.toast("info", t("upload.browserEncodeFailed"), String((e as Error).message));
                    result = await uploadAudio({ ...job, encoder: "server" }, step);
                }
                // picture and chapter names: an album cover model linked to the TAF
                if ((cover || series.trim() || items.length > 1) && access.canCreateModels) {
                    step(t("upload.savingCover"), 1);
                    try {
                        await saveAlbum(
                            result.taf,
                            job.name,
                            titles,
                            cover,
                            result.source.endsWith(".tap") ? result.source : undefined,
                            result.header,
                        );
                    } catch (e) {
                        ui.toast("error", t("upload.coverFailed"), String((e as Error).message));
                    }
                }
                setDone(result.source);
                setDoneFolder(result.folder);
            }
            setItems([]);
            setName("");
            setSeries("");
            setCover(null);
        } catch (e) {
            ui.toast("error", t("upload.uploadFailed"), String((e as Error).message));
        } finally {
            // also after a failure: files before the failed one are stored
            qc.invalidateQueries({ queryKey: ["files"] });
            setBusy(null);
            running.current = false;
        }
    };

    return (
        <Page title={t("common.upload")} back={params.get("path") ? true : undefined} narrow>
            {done !== null && (
                <div
                    className="card"
                    style={{ padding: 18, marginBottom: 20, textAlign: "center" }}
                >
                    <CheckCircle2 size={40} color="var(--ok)" style={{ margin: "0 auto 8px" }} />
                    <div style={{ fontWeight: 700, fontSize: 18 }}>{t("upload.uploadDone")}</div>
                    {done && (
                        <div
                            className="small muted mono"
                            style={{ marginTop: 4, wordBreak: "break-all" }}
                        >
                            {done}
                        </div>
                    )}
                    <div className="btn-row mt">
                        {done && /\.ta[fp]$/i.test(done) && (
                            <button className="btn primary" onClick={() => setAssign(true)}>
                                <Disc3 size={18} />
                                {t("common.assignToTonie")}
                            </button>
                        )}
                        <button
                            className="btn"
                            onClick={() =>
                                navigate(
                                    `/library?path=${encodeURIComponent(doneFolder ?? folder)}`,
                                )
                            }
                        >
                            <FolderOpen size={18} />
                            {t("upload.openFolder")}
                        </button>
                    </div>
                </div>
            )}

            <Section title={t("upload.targetFolder")}>
                <Row
                    leading={
                        <span className="file-icon folder">
                            <Folder size={20} />
                        </span>
                    }
                    title={folder === "/" ? t("common.library") : folder}
                    sub={writable ? t("upload.tapToChange") : t("upload.noWriteRight")}
                    onClick={() => setPickFolder(true)}
                    chevron
                />
            </Section>

            <div
                className={`drop-zone ${over ? "over" : ""}`}
                inert={!!busy}
                onClick={() => input.current?.click()}
                onDragOver={(e) => {
                    e.preventDefault();
                    setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setOver(false);
                    if (e.dataTransfer.files.length) add(e.dataTransfer.files);
                }}
            >
                <div className="dz-icon">
                    <UploadCloud size={28} />
                </div>
                <div style={{ fontWeight: 650, color: "var(--fg)" }}>{t("common.chooseFiles")}</div>
                <div className="small">{t("upload.chooseFilesHint")}</div>
                <input
                    ref={input}
                    type="file"
                    multiple
                    className="hidden-input"
                    accept="audio/*,.taf,.tap,.mp3,.m4a,.m4b,.ogg,.opus,.flac,.wav"
                    onChange={(e) => {
                        if (e.target.files?.length) add(e.target.files);
                        e.target.value = "";
                    }}
                />
            </div>

            {items.length > 0 && (
                <>
                    {/* the running upload took its items: nothing to change until it ends */}
                    <div className="section mt" inert={!!busy}>
                        {canTaf && (
                            <div style={{ marginBottom: 14 }}>
                                <Segmented
                                    value={mode}
                                    onChange={setMode}
                                    options={[
                                        { value: "taf", label: t("upload.modeTaf") },
                                        { value: "split", label: t("upload.modeSplit") },
                                    ]}
                                />
                                <p className="small muted" style={{ margin: "8px 4px 12px" }}>
                                    {mode === "taf"
                                        ? t("upload.modeTafHint")
                                        : t("upload.splitToPlaylistHint")}
                                </p>
                                <div className="choice-label">{t("upload.encodingWhere")}</div>
                                <Segmented
                                    value={encoder}
                                    onChange={setEncoder}
                                    options={[
                                        { value: "browser", label: t("upload.encodeBrowser") },
                                        { value: "server", label: t("upload.encodeServer") },
                                    ]}
                                />
                                <p className="small muted" style={{ margin: "8px 4px 0" }}>
                                    {encoder === "browser"
                                        ? t("upload.encodeBrowserHint")
                                        : t("upload.encodeServerHint")}
                                </p>
                            </div>
                        )}
                        {!plain && (
                            <div className="field">
                                <label>{t("upload.tafName")}</label>
                                <input
                                    className="input"
                                    value={name}
                                    onChange={(e) => setName(e.target.value)}
                                    placeholder={t("upload.tafNamePlaceholder")}
                                />
                                <div className="hint">
                                    {mode === "split"
                                        ? t("upload.splitNameHint")
                                        : t("upload.tafNameHint")}
                                </div>
                            </div>
                        )}
                        {!plain && access.canCreateModels && (
                            <>
                                <div className="field">
                                    <label>{t("upload.series")}</label>
                                    <input
                                        className="input"
                                        value={series}
                                        onChange={(e) => setSeries(e.target.value)}
                                        placeholder={t("upload.seriesPlaceholder")}
                                    />
                                    <div className="hint">{t("upload.seriesHint")}</div>
                                </div>
                                <CoverPicker
                                    value={cover}
                                    onChange={(c) => setCover(c instanceof File ? c : null)}
                                />
                            </>
                        )}
                        <div className="section-head">
                            <h2 className="section-title">
                                {!plain ? t("upload.chaptersInOrder") : t("upload.files")} (
                                {items.length})
                            </h2>
                            <div className="row-gap">
                                {!plain && items.length > 1 && (
                                    <button className="btn ghost small" onClick={sortByTrackNumber}>
                                        <ArrowDownWideNarrow size={16} />
                                        {t("upload.sortByTrackNumber")}
                                    </button>
                                )}
                                <button className="btn ghost small" onClick={() => setItems([])}>
                                    {t("common.clear")}
                                </button>
                            </div>
                        </div>
                        <div className="list">
                            {items.map((it, i) => (
                                <div
                                    key={it.id}
                                    data-sort-index={i}
                                    className={`row${sorter.dragging === i ? " dragging" : ""}`}
                                >
                                    {!plain ? (
                                        <span className="track-no">{i + 1}</span>
                                    ) : (
                                        <FileAudio size={18} color="var(--fg-3)" />
                                    )}
                                    <div className="row-body">
                                        {!plain ? (
                                            <input
                                                className="input inline"
                                                style={{
                                                    textAlign: "left",
                                                    color: "var(--fg)",
                                                    fontWeight: 500,
                                                }}
                                                value={it.title}
                                                onChange={(e) =>
                                                    setItems((cur) =>
                                                        cur.map((x) =>
                                                            x.id === it.id
                                                                ? { ...x, title: e.target.value }
                                                                : x,
                                                        ),
                                                    )
                                                }
                                            />
                                        ) : (
                                            <div className="row-title nowrap">{it.file.name}</div>
                                        )}
                                        <div className="row-sub">{bytes(it.file.size)}</div>
                                    </div>
                                    {!plain && items.length > 1 && (
                                        <span
                                            {...sorter.handle(i)}
                                            className="icon-btn muted drag-handle"
                                            role="button"
                                            aria-label={t("upload.dragToMove")}
                                            title={t("upload.dragToMove")}
                                        >
                                            <GripVertical size={18} />
                                        </span>
                                    )}
                                    <button
                                        className="icon-btn muted"
                                        onClick={() =>
                                            setItems((cur) => cur.filter((x) => x.id !== it.id))
                                        }
                                        aria-label={t("common.remove")}
                                    >
                                        <Trash2 size={18} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                    {!plain &&
                        encoder === "server" &&
                        items.reduce((n, i) => n + i.file.size, 0) > 400 * 1024 * 1024 && (
                            <Notice>{t("upload.bigUploadHint")}</Notice>
                        )}
                    {busy ? (
                        <div className="card" style={{ padding: 16 }}>
                            <div className="row-gap" style={{ marginBottom: 10 }}>
                                <span className="spinner small" />
                                <span>{busy.step}</span>
                            </div>
                            <div className="progressbar">
                                <div style={{ width: `${Math.round(busy.progress * 100)}%` }} />
                            </div>
                        </div>
                    ) : (
                        <button
                            className="btn primary block"
                            onClick={start}
                            disabled={!writable || (!plain && !name.trim())}
                        >
                            <UploadCloud size={19} />
                            {!plain ? t("upload.createTaf") : t("upload.uploadFiles")}
                        </button>
                    )}
                </>
            )}

            <LibraryPicker
                open={pickFolder}
                onClose={() => setPickFolder(false)}
                folderMode
                startPath={folder}
                onPick={setFolder}
            />
            <TagPicker
                open={assign}
                onClose={() => setAssign(false)}
                title={t("common.assignToTonie")}
                right="tonie.assign"
                onPick={async (tag) => {
                    if (!done) return;
                    await ui.run(
                        () =>
                            tc.assignSource(
                                tag,
                                "lib://" + done.replace(/^\//, ""),
                                tag.overlay || undefined,
                                access.can("tonie", tag.ruid, "tonie.edit"),
                            ),
                        t("common.contentAssigned"),
                    );
                    invalidateTags();
                }}
            />
        </Page>
    );
}
