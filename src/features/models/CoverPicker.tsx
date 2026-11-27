import { ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { t } from "../../lib/i18n";
import { Row } from "../../ui/kit";
import { TonieImage } from "../../ui/TonieImage";
import type { Cover } from "./albumModel";

/** a row to choose the cover picture of an album, or to remove it */
export function CoverPicker({ value, onChange }: { value: Cover; onChange: (c: Cover) => void }) {
    const input = useRef<HTMLInputElement>(null);
    const fileUrl = useMemo(
        () => (value instanceof File ? URL.createObjectURL(value) : ""),
        [value],
    );
    useEffect(() => () => URL.revokeObjectURL(fileUrl), [fileUrl]);
    return (
        <div className="list" style={{ marginBottom: 14 }}>
            <Row
                leading={
                    value instanceof File ? (
                        <img
                            src={fileUrl}
                            alt=""
                            style={{ width: 48, height: 48, objectFit: "cover", borderRadius: 10 }}
                        />
                    ) : value ? (
                        <TonieImage src={value} size={48} />
                    ) : (
                        <span className="file-icon">
                            <ImagePlus size={20} />
                        </span>
                    )
                }
                title={value ? t("upload.coverChosen") : t("upload.addCover")}
                sub={value instanceof File ? value.name : value ? "" : t("upload.addCoverHint")}
                onClick={() => input.current?.click()}
                right={
                    value ? (
                        <button
                            className="icon-btn muted"
                            aria-label={t("common.remove")}
                            onClick={(e) => {
                                e.stopPropagation();
                                onChange(null);
                            }}
                        >
                            <Trash2 size={18} />
                        </button>
                    ) : undefined
                }
                chevron={!value}
            />
            <input
                ref={input}
                type="file"
                accept="image/*"
                className="hidden-input"
                onChange={(e) => {
                    onChange(e.target.files?.[0] ?? null);
                    e.target.value = "";
                }}
            />
        </div>
    );
}
