/** disc and track number from the tags of an audio file */
export interface TrackNumber {
    disc: number;
    track: number;
}

const CHUNK = 256 * 1024;

/** one character per byte, so text positions are byte positions */
const latin1 = (b: Uint8Array) => new TextDecoder("latin1").decode(b);
/** "3/12" (ID3 and Vorbis also allow a total): only the number before the slash */
const leadingNumber = (s: string) => parseInt(s.replace(/[^\d/]/g, ""), 10) || 0;
const be32 = (b: Uint8Array, i: number) =>
    ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const syncsafe = (b: Uint8Array, i: number) =>
    (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];

/** ID3v2 text frames TRCK and TPOS (TRK and TPA in v2.2) at the start of an MP3 */
function id3v2(b: Uint8Array): TrackNumber | null {
    if (latin1(b.subarray(0, 3)) !== "ID3") return null;
    const version = b[3];
    const end = Math.min(b.length, 10 + syncsafe(b, 6));
    const idLen = version === 2 ? 3 : 4;
    const headLen = version === 2 ? 6 : 10;
    let i = 10;
    if (version > 2 && b[5] & 0x40) i += version === 4 ? syncsafe(b, 10) : be32(b, 10) + 4;
    const found: TrackNumber = { disc: 0, track: 0 };
    while (i + headLen <= end && b[i] !== 0) {
        const id = latin1(b.subarray(i, i + idLen));
        const size =
            version === 2
                ? (b[i + 3] << 16) | (b[i + 4] << 8) | b[i + 5]
                : version === 4
                  ? syncsafe(b, i + 4)
                  : be32(b, i + 4);
        // the text after the encoding byte; UTF-16 digits read as Latin-1 have zeros in between
        const text = latin1(b.subarray(i + headLen + 1, i + headLen + size));
        if (id === "TRCK" || id === "TRK") found.track = leadingNumber(text);
        if (id === "TPOS" || id === "TPA") found.disc = leadingNumber(text);
        i += headLen + size;
    }
    return found.track ? found : null;
}

/** ID3v1.1 at the end of an MP3: the track number in the last byte of the comment */
function id3v1(tail: Uint8Array): TrackNumber | null {
    const t = tail.subarray(tail.length - 128);
    if (t.length < 128 || latin1(t.subarray(0, 3)) !== "TAG" || t[125] !== 0 || !t[126])
        return null;
    return { disc: 0, track: t[126] };
}

/** Vorbis comments (FLAC, Ogg, Opus): "TRACKNUMBER=3", each with its length before it */
function vorbis(b: Uint8Array): TrackNumber | null {
    const text = latin1(b).toLowerCase();
    const value = (key: string) => {
        const i = text.indexOf(`${key}=`);
        if (i < 4) return 0;
        const len = b[i - 4] | (b[i - 3] << 8) | (b[i - 2] << 16) | (b[i - 1] << 24);
        return leadingNumber(text.slice(i + key.length + 1, i + len));
    };
    const track = value("tracknumber");
    return track ? { disc: value("discnumber"), track } : null;
}

/** MP4/M4A/M4B atoms "trkn" and "disk", each with a "data" atom holding the number */
function mp4(b: Uint8Array): TrackNumber | null {
    const text = latin1(b);
    const value = (atom: string) => {
        const i = text.indexOf(`${atom}\0\0`);
        // atom name, data size, "data", type, locale, two zero bytes, the number
        if (i < 0 || text.slice(i + 8, i + 12) !== "data") return 0;
        return (b[i + 22] << 8) | b[i + 23];
    };
    const track = value("trkn");
    return track ? { disc: value("disk"), track } : null;
}

/** reads the start and the end of the file (MP4 keeps its tags at either) */
export async function readTrackNumber(file: File): Promise<TrackNumber | null> {
    const read = async (from: number, to: number) =>
        new Uint8Array(await file.slice(from, to).arrayBuffer());
    const head = await read(0, CHUNK);
    const tail = file.size > CHUNK ? await read(file.size - CHUNK, file.size) : head;
    return id3v2(head) ?? vorbis(head) ?? mp4(head) ?? mp4(tail) ?? id3v1(tail);
}

/** the files in disc and track order; those without numbers keep their order behind them */
export function byTrackNumber<T>(items: T[], numbers: (TrackNumber | null)[]): T[] {
    const order = items.map((item, i) => ({ item, i, n: numbers[i] }));
    order.sort((a, b) => {
        if (!a.n || !b.n) return (a.n ? 0 : 1) - (b.n ? 0 : 1) || a.i - b.i;
        return a.n.disc - b.n.disc || a.n.track - b.n.track || a.i - b.i;
    });
    return order.map((x) => x.item);
}
