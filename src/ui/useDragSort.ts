import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

/**
 * Reorders a list by dragging a handle, with mouse or finger; the arrow keys on the handle
 * move the row too. Each row carries `data-sort-index={i}`, its grip `{...handle(i)}`.
 */
export function useDragSort(count: number, move: (from: number, to: number) => void) {
    const [dragging, setDragging] = useState<number | null>(null);
    const from = useRef<number | null>(null);
    const stop = () => {
        from.current = null;
        setDragging(null);
    };
    return {
        dragging,
        handle: (i: number) => ({
            tabIndex: 0,
            onPointerDown: (e: PointerEvent<HTMLElement>) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                from.current = i;
                setDragging(i);
            },
            onPointerMove: (e: PointerEvent<HTMLElement>) => {
                if (from.current === null) return;
                const over = document
                    .elementFromPoint(e.clientX, e.clientY)
                    ?.closest<HTMLElement>("[data-sort-index]");
                const to = Number(over?.dataset.sortIndex);
                if (!over || to === from.current) return;
                move(from.current, to);
                from.current = to;
                setDragging(to);
            },
            onPointerUp: stop,
            onPointerCancel: stop,
            onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
                const to = i + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
                if (to === i || to < 0 || to >= count) return;
                e.preventDefault();
                move(i, to);
            },
        }),
    };
}
