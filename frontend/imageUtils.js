export function cropTransparentImage(image) {
  const imageWidth = image.naturalWidth || image.width;
  const imageHeight = image.naturalHeight || image.height;
  const source = document.createElement("canvas");
  source.width = imageWidth;
  source.height = imageHeight;
  const context = source.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not read the garment image.");

  context.drawImage(image, 0, 0, imageWidth, imageHeight);
  const { data } = context.getImageData(0, 0, source.width, source.height);
  let left = source.width;
  let top = source.height;
  let right = 0;
  let bottom = 0;

  for (let y = 0; y < source.height; y += 1) {
    for (let x = 0; x < source.width; x += 1) {
      if (data[(y * source.width + x) * 4 + 3] < 16) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }

  if (right < left || bottom < top) {
    return { canvas: source, width: source.width, height: source.height };
  }

  const padding = Math.round(Math.max(source.width, source.height) * 0.015);
  left = Math.max(0, left - padding);
  right = Math.min(source.width - 1, right + padding);
  bottom = Math.min(source.height - 1, bottom + padding);
  const width = right - left + 1;
  const height = bottom - top + 1;
  const cropped = document.createElement("canvas");
  cropped.width = width;
  cropped.height = height;
  const croppedContext = cropped.getContext("2d");
  if (!croppedContext) throw new Error("Could not crop the garment image.");
  croppedContext.drawImage(image, left, top, width, height, 0, 0, width, height);
  return { canvas: cropped, width, height };
}
