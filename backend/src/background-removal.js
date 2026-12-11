import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";
import { InferenceSession, Tensor } from "onnxruntime-node";
import sharp from "sharp";

const execFile = promisify(execFileCallback);
const MAX_FRAMES = 120;
const FRAME_RATE = 8;
const MAX_FRAME_DIMENSION = 512;
const MODEL_RESOLUTION = 1024;
const modelAssetsPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../node_modules/@imgly/background-removal-node/dist",
);
let inferenceSessionPromise;

async function runFfmpeg(args, message, statusCode) {
  try {
    await execFile(ffmpegPath, args, { maxBuffer: 8 * 1024 * 1024, timeout: 120_000 });
  } catch (error) {
    const failure = new Error(message, { cause: error });
    failure.statusCode = statusCode;
    throw failure;
  }
}

async function getInferenceSession() {
  if (!inferenceSessionPromise) {
    inferenceSessionPromise = (async () => {
      const resources = JSON.parse(await readFile(join(modelAssetsPath, "resources.json"), "utf8"));
      const chunks = Object.keys(resources["/models/small"]?.chunks || {});
      if (!chunks.length) throw new Error("The local AI model files are missing.");
      const model = Buffer.concat(await Promise.all(chunks.map((name) =>
        readFile(resolve(modelAssetsPath, name)),
      )));
      return await InferenceSession.create(model, {
        graphOptimizationLevel: "all",
        executionMode: "parallel",
      });
    })();
  }
  try {
    return await inferenceSessionPromise;
  } catch (error) {
    inferenceSessionPromise = null;
    throw error;
  }
}

async function removeBackgroundFromFrame(buffer) {
  try {
    const image = sharp(buffer);
    const metadata = await image.metadata();
    if (!metadata.width || !metadata.height) throw new Error("The frame has no dimensions.");
    const { data: pixels, info } = await image.clone()
      .toColourspace("srgb")
      .removeAlpha()
      .resize(MODEL_RESOLUTION, MODEL_RESOLUTION, { fit: "fill" })
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.channels !== 3) throw new Error("The frame could not be decoded as RGB.");

    const planeSize = MODEL_RESOLUTION * MODEL_RESOLUTION;
    const inputData = new Float32Array(planeSize * 3);
    for (let pixel = 0, index = 0; pixel < pixels.length; pixel += 3, index += 1) {
      inputData[index] = (pixels[pixel] - 128) / 256;
      inputData[index + planeSize] = (pixels[pixel + 1] - 128) / 256;
      inputData[index + planeSize * 2] = (pixels[pixel + 2] - 128) / 256;
    }

    const session = await getInferenceSession();
    const result = await session.run({
      input: new Tensor("float32", inputData, [1, 3, MODEL_RESOLUTION, MODEL_RESOLUTION]),
    }, ["output"]);
    const alphaValues = result.output.data;
    if (alphaValues.length !== planeSize) throw new Error("The AI model returned an invalid mask.");
    const alpha = new Uint8Array(planeSize);
    for (let index = 0; index < planeSize; index += 1) {
      alpha[index] = Math.round(Math.max(0, Math.min(1, alphaValues[index])) * 255);
    }

    const alphaMask = await sharp(alpha, {
      raw: { width: MODEL_RESOLUTION, height: MODEL_RESOLUTION, channels: 1 },
    }).resize(metadata.width, metadata.height).raw().toBuffer();
    return await sharp(buffer)
      .toColourspace("srgb")
      .removeAlpha()
      .joinChannel(alphaMask, { raw: { width: metadata.width, height: metadata.height, channels: 1 } })
      .png()
      .toBuffer();
  } catch (error) {
    const failure = new Error("AI background removal failed; try another file or retry.", { cause: error });
    failure.statusCode = 500;
    throw failure;
  }
}

export async function removeBackgroundFromMedia(buffer, extension) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new Error("Choose a GIF or video to remove its background.");
  }
  if (![".gif", ".mp4", ".webm"].includes(extension)) {
    throw new Error("Background removal supports GIF, MP4, and WebM files.");
  }
  if (!ffmpegPath) throw new Error("The media processing binary is unavailable.");

  const directory = await mkdtemp(join(tmpdir(), "raja-background-removal-"));
  try {
    const inputPath = join(directory, `input${extension}`);
    const framePattern = join(directory, "frame-%04d.png");
    const frameFilter = extension === ".gif"
      ? `fps=${FRAME_RATE},scale=w='min(${MAX_FRAME_DIMENSION},iw)':h='min(${MAX_FRAME_DIMENSION},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`
      : [
        `minterpolate=fps=${FRAME_RATE}:mi_mode=mci:mc_mode=obmc:vsbmc=1`,
        `scale=w='min(${MAX_FRAME_DIMENSION},iw)':h='min(${MAX_FRAME_DIMENSION},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
      ].join(",");
    const extractFrames = (filter) => runFfmpeg([
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-i", inputPath,
      "-vf", filter,
      "-frames:v", String(MAX_FRAMES + 1),
      "-fps_mode", "passthrough",
      framePattern,
    ], "Could not read the animation. Check that it is a valid GIF, MP4, or WebM file.", 400);
    await writeFile(inputPath, buffer);
    await extractFrames(frameFilter);
    let frames = (await readdir(directory))
      .filter((name) => /^frame-\d{4}\.png$/.test(name))
      .sort();
    if (!frames.length && extension !== ".gif") {
      await extractFrames(`fps=${FRAME_RATE},scale=w='min(${MAX_FRAME_DIMENSION},iw)':h='min(${MAX_FRAME_DIMENSION},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`);
      frames = (await readdir(directory))
        .filter((name) => /^frame-\d{4}\.png$/.test(name))
        .sort();
    }
    if (frames.length > MAX_FRAMES) {
      throw new Error(`Use an animation shorter than ${MAX_FRAMES / FRAME_RATE} seconds.`);
    }
    if (!frames.length) throw new Error("The uploaded file has no readable frames.");

    for (const [index, frameName] of frames.entries()) {
      const source = await readFile(join(directory, frameName));
      const transparent = await removeBackgroundFromFrame(source);
      await writeFile(join(directory, `transparent-${String(index + 1).padStart(4, "0")}.png`), transparent);
    }

    const outputPath = join(directory, "background-removed.webp");
    await runFfmpeg([
      "-hide_banner",
      "-loglevel", "error",
      "-y",
      "-framerate", String(FRAME_RATE),
      "-i", join(directory, "transparent-%04d.png"),
      "-frames:v", String(frames.length),
      "-loop", "0",
      "-c:v", "libwebp_anim",
      "-lossless", "0",
      "-q:v", "90",
      "-compression_level", "6",
      "-an",
      outputPath,
    ], "Could not encode the processed animation.", 500);
    return await readFile(outputPath);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
