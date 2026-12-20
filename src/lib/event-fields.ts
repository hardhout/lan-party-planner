import { z } from "zod";

export const MAX_INVITATION_BYTES = 2 * 1024 * 1024;

export const eventLink = z.string().trim().max(2000).refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}, "Enter a complete http:// or https:// link.");

/** Only local raster uploads, never remote images or executable SVG content. */
export const invitationImage = z.string().max(Math.ceil(MAX_INVITATION_BYTES / 3) * 4 + 64).refine((value) => {
  if (!value) return true;
  const match = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match?.[2] || match[2].length % 4 !== 0) return false;
  try {
    const bytes = atob(match[2]);
    if (bytes.length > MAX_INVITATION_BYTES) return false;
    switch (match[1]) {
      case "png": return bytes.startsWith("\x89PNG\r\n\x1a\n");
      case "jpeg": return bytes.startsWith("\xff\xd8\xff");
      case "gif": return bytes.startsWith("GIF87a") || bytes.startsWith("GIF89a");
      case "webp": return bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
      default: return false;
    }
  } catch {
    return false;
  }
}, "Choose a PNG, JPEG, WebP or GIF image up to 2 MB.");