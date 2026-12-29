import { useQuery, useQueryClient } from "@tanstack/react-query";
import { tc } from "../../api/tc";
import { dateTime } from "../../lib/format";
import { lang, t } from "../../lib/i18n";
import { keys } from "../../lib/queries";
import { ErrorBox, Loading, Notice, Row, Section, useUi } from "../../ui/kit";
import { Sheet } from "../../ui/Sheet";
import { cfwThrow } from "../boxupdate/cfwMessages";
import { batteryWarning, durationText } from "./battery";

const minutes = (sec: number) => durationText(Math.floor(sec / 60));

/** what the server learned about the battery of a box, and the test that measures it: from full
 *  until the box switches itself off */
export function BatterySheet({
    boxId,
    boxName,
    open,
    onClose,
}: {
    boxId: string;
    boxName: string;
    open: boolean;
    onClose: () => void;
}) {
    return (
        <Sheet open={open} onClose={onClose} title={t("battery.title", { name: boxName })}>
            <BatteryTest boxId={boxId} />
        </Sheet>
    );
}

function BatteryTest({ boxId }: { boxId: string }) {
    const ui = useUi();
    const qc = useQueryClient();
    const query = useQuery({
        queryKey: keys.cfwBatteryTest(boxId),
        queryFn: () => tc.cfwBatteryTest(boxId),
        refetchInterval: 5000,
    });
    const test = query.data;
    if (!test)
        return query.error ? (
            <ErrorBox error={query.error} retry={() => query.refetch()} />
        ) : (
            <Loading />
        );

    const act = async (action: "start" | "cancel" | "newBattery") => {
        await ui.run(() => tc.cfwBatteryTestAction(boxId, action).catch(cfwThrow));
        await query.refetch();
        qc.invalidateQueries({ queryKey: keys.cfwBoxes });
    };
    const active = test.state === "waiting" || test.state === "running";
    const ready = test.station || test.full;
    const warning = batteryWarning(test);

    return (
        <>
            {warning && (
                <Notice>{t(`battery.${warning.kind}`, { percent: warning.percent })}</Notice>
            )}
            <Section>
                <Row
                    title={t("battery.capacity")}
                    value={
                        test.capacityMin ? durationText(test.capacityMin) : t("battery.notMeasured")
                    }
                />
                {test.charge !== undefined && (
                    <Row title={t("battery.charge")} value={`${test.charge} %`} />
                )}
                {test.since ? (
                    <Row title={t("battery.since")} value={dateTime(test.since * 1000)} />
                ) : null}
            </Section>
            {test.runs.length > 0 && (
                <Section title={t("battery.runs")}>
                    {[...test.runs].reverse().map((run) => (
                        <Row
                            key={run.time}
                            title={minutes(run.sec)}
                            sub={dateTime(run.time * 1000)}
                        />
                    ))}
                </Section>
            )}
            {test.charges && test.charges.length > 0 && (
                <Section title={t("battery.charges")}>
                    {[...test.charges].reverse().map((charge) => (
                        <Row
                            key={charge.time}
                            title={`${minutes(charge.sec)} · ${(charge.mWh / 1000).toLocaleString(
                                lang(),
                                { minimumFractionDigits: 1, maximumFractionDigits: 1 },
                            )} Wh`}
                            sub={dateTime(charge.time * 1000)}
                        />
                    ))}
                </Section>
            )}

            {test.state === "waiting" && <Notice info>{t("battery.waiting")}</Notice>}
            {test.state === "running" && (
                <Notice info={test.playing}>
                    <strong>{t("battery.running", { time: minutes(test.sec) })}</strong>
                    <div>{t(test.playing ? "battery.runningHint" : "battery.notPlaying")}</div>
                </Notice>
            )}
            {test.state === "done" && (
                <Notice info>{t("battery.done", { time: minutes(test.sec) })}</Notice>
            )}
            {(test.state === "charged" || test.state === "notFull") && (
                <Notice>{t(`battery.${test.state}`)}</Notice>
            )}

            <Section
                plain
                footer={
                    active ? undefined : (
                        <>
                            {!ready && <p>{t("battery.chargeFirst")}</p>}
                            <p>{t("battery.intro")}</p>
                        </>
                    )
                }
            >
                {active ? (
                    <button className="btn danger block" onClick={() => act("cancel")}>
                        {t("battery.cancel")}
                    </button>
                ) : (
                    <button
                        className="btn primary block"
                        disabled={!ready}
                        onClick={() => act("start")}
                    >
                        {t("battery.start")}
                    </button>
                )}
            </Section>
            <Section plain>
                <button
                    className="btn block"
                    onClick={async () => {
                        if (
                            await ui.confirm({
                                title: t("battery.newBattery"),
                                text: t("battery.newBatteryHint"),
                                confirm: t("battery.newBatteryOk"),
                                danger: true,
                            })
                        )
                            await act("newBattery");
                    }}
                >
                    {t("battery.newBattery")}
                </button>
            </Section>
        </>
    );
}
