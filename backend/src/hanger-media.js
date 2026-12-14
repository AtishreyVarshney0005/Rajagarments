import { randomUUID } from "node:crypto";
import { db, withTransaction } from "./db.js";
import { imageContentType, imageExtensionFromBuffer } from "./image-utils.js";
import { removeProductImage, saveProductImage } from "./storage.js";

const MAX_HANGER_GIF_BYTES = 8 * 1024 * 1024;
const MAX_HANGER_GIFS = 10;
const HANGER_MEDIA_KEY = "ai_hanger_media";
const HANGER_MEDIA_PATH = "/uploads/products/";

function isManagedGifPath(path) {
  return typeof path === "string" &&
    /^\/uploads\/products\/[a-f0-9-]{36}\.gif$/i.test(path);
}

export async function getAiHangerMedia() {
  const setting = await db.prepare("SELECT value FROM storefront_settings WHERE key = ?").get(HANGER_MEDIA_KEY);
  if (!setting?.value) return [];
  if (setting.value.startsWith(HANGER_MEDIA_PATH)) return [];

  const parsed = JSON.parse(setting.value);
  if (!Array.isArray(parsed)) throw new Error("Saved hanger GIF data is invalid.");
  return parsed.filter((item) =>
    item &&
    typeof item.id === "string" &&
    item.id.length <= 120 &&
    isManagedGifPath(item.url),
  );
}

async function saveHangerMedia(media) {
  await db.prepare(`
    INSERT INTO storefront_settings(key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(HANGER_MEDIA_KEY, JSON.stringify(media));
}

async function removeRetiredGif(url) {
  if (!isManagedGifPath(url)) return;
  const fileName = url.slice(HANGER_MEDIA_PATH.length);
  try {
    await removeProductImage(fileName);
  } catch (error) {
    console.error("Could not remove a retired hanger GIF.", error);
  }
}

export async function uploadAdminAiHangerMedia(files, replaceId = null) {
  if (!Array.isArray(files) || !files.length) {
    throw new Error("Choose one or more GIFs to upload.");
  }
  if (files.length > MAX_HANGER_GIFS || (replaceId && files.length !== 1)) {
    throw new Error(`Upload up to ${MAX_HANGER_GIFS} GIFs at a time; replacing a GIF requires one file.`);
  }

  const current = await getAiHangerMedia();
  const replacementIndex = replaceId
    ? current.findIndex((item) => item.id === replaceId)
    : -1;
  if (replaceId && replacementIndex < 0) throw new Error("The hanger GIF to replace was not found.");
  if (!replaceId && current.length + files.length > MAX_HANGER_GIFS) {
    throw new Error(`The hanger section can contain up to ${MAX_HANGER_GIFS} GIFs.`);
  }

  const storedFileNames = [];
  let committed = false;
  try {
    const uploaded = [];
    for (const file of files) {
      if (!file?.buffer) throw new Error("Choose a GIF to upload.");
      if (file.buffer.length > MAX_HANGER_GIF_BYTES) {
        throw new Error("Each hanger GIF must be no larger than 8 MB.");
      }
      if (imageExtensionFromBuffer(file.buffer) !== ".gif") {
        throw new Error("Upload a valid GIF file. Static images and videos are not supported.");
      }

      const fileName = `${randomUUID()}.gif`;
      await saveProductImage(fileName, file.buffer, imageContentType(".gif"));
      storedFileNames.push(fileName);
      uploaded.push({ id: randomUUID(), url: `${HANGER_MEDIA_PATH}${fileName}` });
    }

    const next = [...current];
    if (replaceId) {
      uploaded[0].id = current[replacementIndex].id;
      next[replacementIndex] = uploaded[0];
    } else {
      next.push(...uploaded);
    }

    await withTransaction(() => saveHangerMedia(next));
    committed = true;
    if (replaceId) await removeRetiredGif(current[replacementIndex].url);
    return { media: next };
  } catch (error) {
    if (!committed) {
      await Promise.all(storedFileNames.map((fileName) =>
        removeProductImage(fileName).catch((cleanupError) => {
          console.error("Could not clean up an unused hanger GIF upload.", cleanupError);
        }),
      ));
    }
    throw error;
  }
}

export async function deleteAdminAiHangerMedia(id) {
  const current = await getAiHangerMedia();
  const item = current.find((gif) => gif.id === id);
  if (!item) throw new Error("The hanger GIF to delete was not found.");
  const next = current.filter((gif) => gif.id !== id);
  await withTransaction(() => saveHangerMedia(next));
  await removeRetiredGif(item.url);
  return { media: next };
}

export async function reorderAdminAiHangerMedia(ids) {
  const current = await getAiHangerMedia();
  if (
    !Array.isArray(ids) ||
    ids.length !== current.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !current.some((item) => item.id === id))
  ) {
    throw new Error("Hanger GIF order must include every saved GIF exactly once.");
  }
  const byId = new Map(current.map((item) => [item.id, item]));
  const next = ids.map((id) => byId.get(id));
  await withTransaction(() => saveHangerMedia(next));
  return { media: next };
}
