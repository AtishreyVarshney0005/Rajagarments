export function imageExtensionFromBuffer(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return ".jpg";
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ".png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return ".webp";
  if (buffer.length >= 6 && ["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6))) return ".gif";
  if (buffer.length >= 12 && buffer.toString("ascii", 4, 12).includes("ftypavif")) return ".avif";
  return "";
}

export function imageContentType(extension) {
  return {
    ".avif": "image/avif",
    ".gif": "image/gif",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
  }[extension] || "application/octet-stream";
}

export function videoExtensionFromBuffer(buffer) {
  if (buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp") return ".mp4";
  if (buffer.length >= 4 && buffer.toString("ascii", 0, 4) === "\x1aE\xdf\xa3") return ".webm";
  return "";
}

export function videoContentType(extension) {
  return {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
  }[extension] || "application/octet-stream";
}
