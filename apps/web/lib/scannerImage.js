// apps/web/lib/scannerImage.js
//
// Gets a photo ready to upload to the list scanner, in the browser:
//   • a big phone photo is made smaller (longest side 2400 px, JPEG) — a list
//     reads just as well, and the upload is quick on a mobile connection
//   • "Rotate" turns it a quarter turn
// PDFs, and photos the browser can't open (HEIC outside Safari), are sent as
// they are. Nothing leaves the browser until the customer taps "Scan".

import { MAX_UPLOAD_BYTES } from "./scannerApi";

const LONGEST_SIDE = 2400;
const SHRINK_FROM_BYTES = 1.5 * 1024 * 1024;
const JPEG_QUALITY = 0.85;

export class PhotoError extends Error {}

const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");

async function decode(blob) {
  if (typeof createImageBitmap !== "function") return null;
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    return null; // a format this browser can't open (e.g. HEIC in Chrome)
  }
}

function toJpeg(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new PhotoError("We couldn't prepare this photo."))), "image/jpeg", JPEG_QUALITY);
  });
}

function draw(bitmap, { turns = 0, maxSide = LONGEST_SIDE } = {}) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const sideways = turns % 2 === 1;
  const canvas = document.createElement("canvas");
  canvas.width = sideways ? h : w;
  canvas.height = sideways ? w : h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("We couldn't prepare this photo.");
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  return toJpeg(canvas);
}

function tooBig() {
  return new PhotoError(`This file is too large. Please use a photo or PDF under ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB.`);
}

/**
 * A picked or captured file → `{ blob, name, kind: "image" | "pdf", canRotate }`.
 * Throws PhotoError with a message to show.
 */
export async function prepareUpload(file) {
  if (!file) throw new PhotoError("Please choose a photo of your list.");
  if (isPdf(file)) {
    if (file.size > MAX_UPLOAD_BYTES) throw tooBig();
    return { blob: file, name: file.name || "list.pdf", kind: "pdf", canRotate: false };
  }
  if (file.type && !file.type.startsWith("image/")) {
    throw new PhotoError("Please choose a photo (JPG, PNG, WebP or HEIC) or a PDF.");
  }

  const bitmap = await decode(file);
  if (!bitmap) {
    if (file.size > MAX_UPLOAD_BYTES) throw tooBig();
    return { blob: file, name: file.name || "list.jpg", kind: "image", canRotate: false };
  }
  const big = file.size > SHRINK_FROM_BYTES || Math.max(bitmap.width, bitmap.height) > LONGEST_SIDE;
  const blob = big ? await draw(bitmap) : file;
  bitmap.close?.();
  if (blob.size > MAX_UPLOAD_BYTES) throw tooBig();
  return { blob, name: big ? "list.jpg" : file.name || "list.jpg", kind: "image", canRotate: true };
}

/** The same photo, a quarter turn clockwise. */
export async function rotateQuarter(prepared) {
  const bitmap = await decode(prepared.blob);
  if (!bitmap) return prepared;
  const blob = await draw(bitmap, { turns: 1 });
  bitmap.close?.();
  return { ...prepared, blob, name: "list.jpg" };
}
