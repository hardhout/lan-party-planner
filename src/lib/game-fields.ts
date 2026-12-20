import { z } from "zod";

/** Optional store or download page; executable URLs and embedded credentials are not allowed. */
export const buyDownloadLink = z.string().trim().max(2000).refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}, "Enter a complete http:// or https:// buy or download link.");