import { tc } from "../../api/tc";
import type { CustomModel } from "../../api/types";
import { shrinkImage } from "../../lib/image";
import { newModelId } from "./ModelEditor";

/** a cover: a picture just chosen, the path of the one a custom tonie has, or none */
export type Cover = File | string | null;

/** uploads a picture (scaled down) and gives its path for a custom tonie */
export async function uploadCover(picture: File): Promise<string> {
    const small = await shrinkImage(picture, picture.name).catch(() => picture);
    const fileName = `${Date.now().toString(36)}-${small.name.replace(/[^\w.-]+/g, "_")}`;
    await tc.uploadCustomImage(new File([small], fileName, { type: small.type }));
    return `/custom_img/${fileName}`;
}

/** the custom tonie that goes with a playlist: by its own audio id */
export const tapModel = (models: CustomModel[], tapAudioId: number) =>
    models.find((m) => m.audio_id.map(String).includes(String(tapAudioId)));

/**
 * Saves the custom tonie of an album (a TAF or a playlist): a new one, or `existing` changed.
 * It is linked to all `ids`, with `hash` for those it did not have yet.
 */
export async function saveAlbumModel(o: {
    ids: string[];
    hash: string;
    series: string;
    episodes: string;
    tracks: string[];
    pic: string;
    existing?: CustomModel;
}) {
    const models = o.existing ? [] : await tc.customModels().catch(() => []);
    const name = [o.series, o.episodes].filter(Boolean).join(" - ");
    const base: CustomModel = o.existing ?? {
        model: newModelId(name, new Set(models.map((m) => m.model.toLowerCase()))),
        audio_id: [],
        hash: [],
        title: "",
        series: "",
        episodes: "",
        tracks: [],
        language: "de-de",
        category: "audio-play",
        pic: "",
    };
    const audio_id = base.audio_id.map(String);
    const hash = audio_id.map((_, i) => base.hash[i] ?? "");
    for (const id of o.ids)
        if (!audio_id.includes(id)) {
            audio_id.push(id);
            hash.push(o.hash);
        }
    await tc.upsertModel({
        ...base,
        audio_id,
        hash,
        title: name,
        series: o.series,
        episodes: o.episodes,
        tracks: o.tracks,
        pic: o.pic,
    });
}
