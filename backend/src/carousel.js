import { randomUUID } from "node:crypto";
import { db, withTransaction } from "./db.js";
import { removeCarouselImage, saveCarouselImage } from "./storage.js";

const MAX_SLIDES = 8;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([".jpg", ".png", ".webp", ".gif", ".avif"]);
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function extensionForImage(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return ".jpg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ".png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return ".webp";
  if (buffer.length >= 6 && ["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6))) return ".gif";
  if (buffer.length >= 12 && buffer.toString("ascii", 4, 12).includes("ftypavif")) return ".avif";
  return "";
}

function contentTypeForExtension(extension) {
  return {
    ".avif": "image/avif",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
  }[extension];
}

function normalizeSlide(slide, index, uploadedImages) {
  if (!isRecord(slide)) throw new Error("Each carousel slide must be an object.");
  const alt = typeof slide.alt === "string" ? slide.alt.trim() : "";
  if (!alt || alt.length > 160) throw new Error("Each carousel image needs a description of 1 to 160 characters.");

  let image = slide.image;
  if (slide.uploadIndex !== undefined) {
    const uploadIndex = Number(slide.uploadIndex);
    if (!Number.isSafeInteger(uploadIndex) || !uploadedImages.has(uploadIndex)) {
      throw new Error("A carousel image upload is missing or invalid.");
    }
    image = uploadedImages.get(uploadIndex);
  }
  if (typeof image !== "string" || image.length > 2048) {
    throw new Error("Each carousel slide needs a valid image.");
  }
  if (!/^https?:\/\//i.test(image) &&
      !/^\/(?:assets|src\/assets)\/[A-Za-z0-9_./-]+$/.test(image) &&
      !/^\/uploads\/carousel\/[a-f0-9-]+\.(?:jpg|png|webp|gif|avif)$/i.test(image)) {
    throw new Error("Carousel images must use an http(s) URL or a managed image path.");
  }

  const metadata = { ...slide };
  for (const field of ["id", "image", "alt", "uploadIndex"]) delete metadata[field];
  return {
    id: typeof slide.id === "string" && slide.id.length > 0 && slide.id.length <= 120 ? slide.id : `carousel-${index + 1}`,
    image,
    alt,
    metadataJson: JSON.stringify(metadata),
  };
}

export async function getCarouselSlides() {
  return (await (db.prepare("SELECT id, position, image, alt, metadata_json FROM carousel_slides ORDER BY position")
    .all())).map((row) => {
      let metadata = {};
      try {
        metadata = JSON.parse(row.metadata_json);
      } catch (error) {
        console.error("Could not parse saved carousel metadata.", error);
      }
      return { ...metadata, id: row.id, image: row.image, alt: row.alt, sourceType: row.image.startsWith("/uploads/") ? "upload" : "url" };
    });
}

export async function replaceCarouselSlides(slides, files) {
  if (!Array.isArray(slides) || slides.length < 1 || slides.length > MAX_SLIDES) {
    throw new Error("The homepage carousel must contain between 1 and 8 images.");
  }
  if (!Array.isArray(files) || files.length > MAX_SLIDES) throw new Error("No more than 8 carousel files may be uploaded at once.");
  const referencedUploads = slides
    .filter((slide) => isRecord(slide) && slide.uploadIndex !== undefined)
    .map((slide) => Number(slide.uploadIndex));
  if (referencedUploads.length !== files.length ||
      new Set(referencedUploads).size !== files.length ||
      referencedUploads.some((index) => !Number.isSafeInteger(index) || index < 0 || index >= files.length)) {
    throw new Error("Carousel upload data does not match the selected images.");
  }

  const uploadedImages = new Map();
  const storedFileNames = [];
  let committed = false;

  try {
    for (const [uploadIndex, file] of files.entries()) {
      if (!file.buffer || file.buffer.length > MAX_IMAGE_BYTES) {
        throw new Error("Carousel images must be no larger than 8 MB each.");
      }
      const extension = extensionForImage(file.buffer);
      if (!ALLOWED_EXTENSIONS.has(extension)) {
        throw new Error("Upload a valid JPEG, PNG, WebP, GIF, or AVIF image.");
      }
      const fileName = `${randomUUID()}${extension}`;
      const imagePath = `/uploads/carousel/${fileName}`;
      await saveCarouselImage(fileName, file.buffer, contentTypeForExtension(extension));
      storedFileNames.push(fileName);
      uploadedImages.set(uploadIndex, imagePath);
    }

    const normalized = slides.map((slide, index) => normalizeSlide(slide, index, uploadedImages));
    if (new Set(normalized.map((slide) => slide.id)).size !== normalized.length) {
      throw new Error("Carousel slide IDs must be unique.");
    }

    const priorPaths = (await (db.prepare("SELECT image FROM carousel_slides").all())).map((row) => row.image);
    (await (withTransaction(async () => {
      (await (db.prepare("DELETE FROM carousel_slides").run()));
      const insert = db.prepare(`
        INSERT INTO carousel_slides(id, position, image, alt, metadata_json)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const [position, slide] of normalized.entries()) {
        await insert.run(slide.id, position, slide.image, slide.alt, slide.metadataJson);
      }
    })));
    committed = true;

    const retained = new Set(normalized.map((slide) => slide.image));
    await Promise.all(priorPaths.filter((path) => path.startsWith("/uploads/carousel/") && !retained.has(path))
      .map((path) => safeDeleteManagedImage(path).catch((error) => {
        console.error("Could not remove a retired carousel image.", error);
      })));
    return (await (getCarouselSlides()));
  } catch (error) {
    if (!committed) {
      await Promise.all(storedFileNames.map((fileName) => removeCarouselImage(fileName).catch((cleanupError) => {
        console.error("Could not clean up an unused carousel upload.", cleanupError);
      })));
    }
    throw error;
  }
}

function safeDeleteManagedImage(imagePath) {
  const fileName = imagePath.slice("/uploads/carousel/".length);
  const extension = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp|gif|avif)$/i.test(fileName) ||
      !ALLOWED_EXTENSIONS.has(extension)) {
    return Promise.resolve();
  }
  return removeCarouselImage(fileName);
}

export async function seedCarouselSlides(slides) {
  const count = (await (db.prepare("SELECT COUNT(*) AS count FROM carousel_slides").get())).count;
  if (count > 0 || !Array.isArray(slides) || slides.length < 1 || slides.length > MAX_SLIDES) {
    return (await (getCarouselSlides()));
  }
  const normalized = slides.map((slide, index) => normalizeSlide(slide, index, new Map()));
  (await (withTransaction(async () => {
    const insert = db.prepare(`
      INSERT INTO carousel_slides(id, position, image, alt, metadata_json)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const [position, slide] of normalized.entries()) {
      await insert.run(slide.id, position, slide.image, slide.alt, slide.metadataJson);
    }
  })));
  return (await (getCarouselSlides()));
}

export { MAX_IMAGE_BYTES };
