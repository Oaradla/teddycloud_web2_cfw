import { Zap } from "lucide-react";
import { batteryColor } from "./battery";

/** a small battery filled in the colour of its level; on the charger with a level not known a flash
 *  in it, as an empty one would look discharged */
export function BatterySymbol({
    percent,
    station,
    low,
    critical,
}: {
    percent?: number;
    station?: boolean;
    low?: boolean;
    critical?: boolean;
}) {
    return (
        <span className="battery-symbol" aria-hidden>
            <span className="battery-body">
                {percent !== undefined ? (
                    <span
                        className="battery-fill"
                        style={{
                            // a nearly empty battery still shows its red
                            width: `${Math.min(100, Math.max(8, percent))}%`,
                            background: batteryColor(percent, low, critical),
                        }}
                    />
                ) : station ? (
                    <Zap size={9} fill="currentColor" />
                ) : null}
            </span>
            <span className="battery-pole" />
        </span>
    );
}
