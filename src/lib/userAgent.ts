/** the name in front of version and comment, "Media Player" of "Media Player/2.7 (https://…) lib/3" */
const programName = (ua: string) => /^[^/(]+/.exec(ua)?.[0].trim() || ua.split(" ")[0];

/** short name of a browser with its system, or of another program that logged in */
export const browserName = (ua: string) => {
    const os = /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Android/.test(ua)
          ? "Android"
          : /Mac OS/.test(ua)
            ? "macOS"
            : /Windows/.test(ua)
              ? "Windows"
              : /Linux/.test(ua)
                ? "Linux"
                : "";
    const b = /Edg\//.test(ua)
        ? "Edge"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : programName(ua) || "?";
    return os ? `${b} · ${os}` : b;
};
