const envVersion = import.meta.env["VITE_APP_VERSION"];
const envCommit = import.meta.env["VITE_APP_COMMIT"];

export const appVersion = typeof envVersion === "string" && envVersion.trim() ? envVersion.trim() : "dev";
export const appCommit = typeof envCommit === "string" ? envCommit.trim() : "";
export const appVersionLabel = appVersion === "dev" ? "Development build" : `v${appVersion}`;
