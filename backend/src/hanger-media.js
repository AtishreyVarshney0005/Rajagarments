import { randomUUID } from "node:crypto";
import { db } from "./db.js";
import { removeBackgroundFromMedia } from "./background-removal.js";
import { imageExtensionFromBuffer, videoExtensionFromBuffer } from "./image-utils.js";
import { saveProductImage } from "./storage.js";

const MAX_HANGER_GIF_BYTES = 8 * 1024 * 1024;
const MAX_HANGER_VIDEO_BYTES = 25 * 1024 * 1024;
const HANGER_MEDIA_KEY = "ai_hanger_media";

export async function getAiHangerMedia() {
  const setting = await db.prepare("SELECT value FROM storefront_settings WHERE key = ?").get(HANGER_MEDIA_KEY);
  return setting?.value || null;
}

export async function uploadAdminAiHangerMedia(file) {
  if (!file?.buffer) throw new Error("Choose a GIF, MP4, or WebM animation to upload.");

  const extension = imageExtensionFromBuffer(file.buffer) === ".gif"
    ? ".gif"
    : videoExtensionFromBuffer(file.buffer);
  if (!extension) throw new Error("Upload a valid GIF, MP4, or WebM file.");

  const maxBytes = extension === ".gif" ? MAX_HANGER_GIF_BYTES : MAX_HANGER_VIDEO_BYTES;
  if (file.buffer.length > maxBytes) {
    throw new Error(`The selected animation must be no larger than ${maxBytes / 1024 / 1024} MB.`);
  }

  const processed = await removeBackgroundFromMedia(file.buffer, extension);
  const fileName = `${randomUUID()}.webp`;
  await saveProductImage(fileName, processed, "image/webp");
  const media = `/uploads/products/${fileName}`;
  await db.prepare(`
    INSERT INTO storefront_settings(key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(HANGER_MEDIA_KEY, media);
  return { media };
}
