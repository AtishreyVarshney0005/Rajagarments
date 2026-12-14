import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { imageContentType, videoContentType } from "./image-utils.js";
const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const uploadsDirectory = resolve(backendDirectory, process.env.UPLOADS_PATH || "./uploads");
const avatarsDirectory = resolve(backendDirectory, process.env.CUSTOMER_AVATARS_PATH || "./private/customer-avatars");
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (Boolean(supabaseUrl) !== Boolean(supabaseServiceRoleKey)) {
  throw new Error("Set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to use persistent object storage.");
}
const supabase = supabaseUrl && supabaseServiceRoleKey ? createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
}) : null;
export const usesRemoteStorage = Boolean(supabase);
export async function initializeStorage() {
  if (!supabase) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Set Supabase storage credentials before starting the production backend.");
    }
    return;
  }
  const buckets = [{
    id: "carousel",
    name: "carousel",
    public: true,
    fileSizeLimit: 8 * 1024 * 1024
  }, {
    id: "products",
    name: "products",
    public: true,
    fileSizeLimit: 25 * 1024 * 1024
  }, {
    id: "customer-avatars",
    name: "customer-avatars",
    public: false,
    fileSizeLimit: 3 * 1024 * 1024
  }];
  for (const bucket of buckets) {
    const {
      error
    } = await supabase.storage.createBucket(bucket.id, bucket);
    if (error && error.statusCode !== "409") {
      throw new Error(`Could not initialize Supabase bucket "${bucket.id}": ${error.message}`);
    }
  }
}
async function upload(bucket, path, buffer, contentType) {
  const {
    error
  } = await supabase.storage.from(bucket).upload(path, buffer, {
    contentType,
    upsert: false
  });
  if (error) throw new Error(`Could not store image in Supabase bucket "${bucket}": ${error.message}`);
}
async function remove(bucket, path) {
  const {
    error
  } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw new Error(`Could not remove image from Supabase bucket "${bucket}": ${error.message}`);
}
async function download(bucket, path) {
  const {
    data,
    error
  } = await supabase.storage.from(bucket).download(path);
  if (error) {
    if (error.statusCode === "404") {
      const missing = new Error("Image not found.");
      missing.code = "NOT_FOUND";
      throw missing;
    }
    throw new Error(`Could not read image from Supabase bucket "${bucket}": ${error.message}`);
  }
  return {
    buffer: Buffer.from(await data.arrayBuffer()),
    contentType: data.type
  };
}
async function saveLocal(directory, fileName, buffer) {
  const destination = join(directory, fileName);
  await mkdir(directory, {
    recursive: true
  });
  await writeFile(destination, buffer, {
    flag: "wx"
  });
}
async function removeLocal(directory, fileName) {
  try {
    await unlink(join(directory, fileName));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
export async function saveCarouselImage(fileName, buffer, contentType) {
  if (supabase) return await upload("carousel", fileName, buffer, contentType);
  return await saveLocal(join(uploadsDirectory, "carousel"), fileName, buffer);
}
export async function removeCarouselImage(fileName) {
  if (supabase) return await remove("carousel", fileName);
  return await removeLocal(join(uploadsDirectory, "carousel"), fileName);
}
export async function readCarouselImage(fileName) {
  if (supabase) return await download("carousel", fileName);
  let buffer;
  try {
    buffer = await readFile(join(uploadsDirectory, "carousel", fileName));
  } catch (error) {
    if (error.code === "ENOENT") {
      const missing = new Error("Image not found.");
      missing.code = "NOT_FOUND";
      throw missing;
    }
    throw error;
  }
  const extension = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  return { buffer, contentType: imageContentType(extension) };
}
export async function saveProductImage(fileName, buffer, contentType) {
  if (supabase) return await upload("products", fileName, buffer, contentType);
  return await saveLocal(join(uploadsDirectory, "products"), fileName, buffer);
}
export async function removeProductImage(fileName) {
  if (supabase) return await remove("products", fileName);
  return await removeLocal(join(uploadsDirectory, "products"), fileName);
}
export async function readProductImage(fileName) {
  if (supabase) return await download("products", fileName);
  let buffer;
  try {
    buffer = await readFile(join(uploadsDirectory, "products", fileName));
  } catch (error) {
    if (error.code === "ENOENT") {
      const missing = new Error("Image not found.");
      missing.code = "NOT_FOUND";
      throw missing;
    }
    throw error;
  }
  const extension = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  return {
    buffer,
    contentType: extension === ".mp4" || extension === ".webm"
      ? videoContentType(extension)
      : imageContentType(extension),
  };
}
export async function saveCustomerAvatar(fileName, buffer, contentType) {
  if (supabase) return await upload("customer-avatars", fileName, buffer, contentType);
  return await saveLocal(avatarsDirectory, fileName, buffer);
}
export async function removeCustomerAvatar(fileName) {
  if (supabase) return await remove("customer-avatars", fileName);
  return await removeLocal(avatarsDirectory, fileName);
}
export async function readCustomerAvatarFile(fileName) {
  if (supabase) return await download("customer-avatars", fileName);
  const buffer = await readFile(join(avatarsDirectory, fileName));
  const extension = fileName.slice(fileName.lastIndexOf(".") + 1).toLowerCase();
  const contentType = extension === "jpg" ? "image/jpeg" : extension === "png" ? "image/png" : "image/webp";
  return {
    buffer,
    contentType
  };
}
