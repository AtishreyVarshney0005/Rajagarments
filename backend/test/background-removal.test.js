import assert from "node:assert/strict";
import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import ffmpegPath from "ffmpeg-static";
import { promisify } from "node:util";
import { removeBackgroundFromMedia } from "../src/background-removal.js";

const execFile = promisify(execFileCallback);
const onePixelGif = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

test("removes a GIF background locally and returns transparent WebP", async () => {
  const result = await removeBackgroundFromMedia(onePixelGif, ".gif");
  const extendedHeader = result.indexOf(Buffer.from("VP8X"));

  assert.equal(result.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(result.subarray(8, 12).toString("ascii"), "WEBP");
  assert.notEqual(extendedHeader, -1);
  assert.ok(result[extendedHeader + 8] & 0x10, "the encoded WebP should retain alpha");
});

test("converts a short video into a transparent animated WebP", async () => {
  const directory = await mkdtemp(join(tmpdir(), "raja-background-removal-test-"));
  try {
    const inputPath = join(directory, "input.mp4");
    await execFile(ffmpegPath, [
      "-hide_banner",
      "-loglevel", "error",
      "-f", "lavfi",
      "-i", "testsrc=size=64x64:rate=2:duration=1",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-y",
      inputPath,
    ]);

    const result = await removeBackgroundFromMedia(await readFile(inputPath), ".mp4");
    const extendedHeader = result.indexOf(Buffer.from("VP8X"));
    let frameCount = 0;
    for (let offset = 12; offset + 8 <= result.length;) {
      const chunk = result.toString("ascii", offset, offset + 4);
      const chunkSize = result.readUInt32LE(offset + 4);
      if (chunk === "ANMF") frameCount += 1;
      offset += 8 + chunkSize + (chunkSize % 2);
    }

    assert.ok(frameCount > 1, "the encoded WebP should remain animated");
    assert.notEqual(extendedHeader, -1);
    assert.ok(result[extendedHeader + 8] & 0x10, "the encoded WebP should retain alpha");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects unsupported input formats before processing", async () => {
  await assert.rejects(
    removeBackgroundFromMedia(Buffer.from("not an animation"), ".png"),
    /supports GIF, MP4, and WebM/,
  );
});
