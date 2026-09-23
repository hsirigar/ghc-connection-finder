// Shrink a photo in the browser before uploading it.
//
// Photos are stored as-is in Postgres with only a 3 MB cap, which is fine for
// one face on one card and a problem the moment a directory renders fifty of
// them: fifty originals is a hundred-odd megabytes of transfer for images
// drawn at forty pixels square. Downscaling here rather than on the server
// keeps it dependency-free (no image library, no native build on Render) and
// means the big original never leaves the phone in the first place.
//
// 512px is the long edge: comfortably sharp for a 96px card photo on a
// retina screen, and small enough that a grid of them costs nothing.
const MAX_EDGE = 512;
const QUALITY = 0.85;

export async function downscaleImage(file: File): Promise<File> {
  // Anything we cannot decode is passed through untouched; the server still
  // enforces type and size, so the worst case is the old behaviour.
  if (!file.type.startsWith("image/")) return file;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 400_000) {
      bitmap.close();
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;

    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}
