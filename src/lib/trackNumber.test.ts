import { describe, expect, it } from "vitest";
import { byTrackNumber, readTrackNumber } from "./trackNumber";

const bytes = (...parts: (string | number[])[]) =>
    new Uint8Array(
        parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)),
    );
const file = (b: Uint8Array<ArrayBuffer>) => new File([b], "x");

describe("readTrackNumber", () => {
    it("reads TRCK and TPOS of ID3v2.3", async () => {
        const frame = (id: string, text: string) =>
            bytes(id, [0, 0, 0, text.length + 1, 0, 0, 0], text);
        const body = new Uint8Array([...frame("TRCK", "7/12"), ...frame("TPOS", "2")]);
        const head = bytes("ID3", [3, 0, 0, 0, 0, 0, body.length]);
        expect(await readTrackNumber(file(new Uint8Array([...head, ...body])))).toEqual({
            disc: 2,
            track: 7,
        });
    });

    it("reads UTF-16 text of ID3v2.4", async () => {
        const text = [0xff, 0xfe, 0x31, 0, 0x30, 0];
        const frame = bytes("TRCK", [0, 0, 0, text.length + 1, 0, 0, 1], text);
        const head = bytes("ID3", [4, 0, 0, 0, 0, 0, frame.length]);
        expect(await readTrackNumber(file(new Uint8Array([...head, ...frame])))).toEqual({
            disc: 0,
            track: 10,
        });
    });

    it("reads Vorbis comments", async () => {
        const c = (s: string) => bytes([s.length, 0, 0, 0], s);
        const b = new Uint8Array([
            ...bytes("fLaC"),
            ...c("TITLE=a"),
            ...c("TRACKNUMBER=4"),
            ...c("DISCNUMBER=1/2"),
        ]);
        expect(await readTrackNumber(file(b))).toEqual({ disc: 1, track: 4 });
    });

    it("reads MP4 trkn", async () => {
        const b = bytes(
            [0, 0, 0, 32],
            "trkn",
            [0, 0, 0, 24],
            "data",
            [0, 0, 0, 0, 0, 0, 0, 0],
            [0, 0, 0, 9, 0, 12, 0, 0],
        );
        expect(await readTrackNumber(file(b))).toEqual({ disc: 0, track: 9 });
    });

    it("reads ID3v1.1", async () => {
        const t = new Uint8Array(128);
        t.set(bytes("TAG"));
        t[126] = 5;
        expect(await readTrackNumber(file(t))).toEqual({ disc: 0, track: 5 });
    });

    it("finds nothing in an untagged file", async () => {
        expect(await readTrackNumber(file(bytes("RIFF....WAVE")))).toBeNull();
    });
});

describe("byTrackNumber", () => {
    it("sorts by disc and track, files without numbers last in their order", () => {
        const n = (disc: number, track: number) => ({ disc, track });
        expect(
            byTrackNumber(["a", "b", "c", "d", "e"], [n(2, 1), null, n(1, 3), n(1, 1), null]),
        ).toEqual(["d", "c", "a", "b", "e"]);
    });
});
