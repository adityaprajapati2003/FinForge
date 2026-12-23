export const MAX_PROFILE_PHOTO_BYTES = 2 * 1024 * 1024;
export const ALLOWED_PROFILE_PHOTO_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
export const ALLOWED_PROFILE_PHOTO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);

export function validateProfilePhotoFile(file) {
  if (!file) return "Please choose an image file.";
  const name = String(file.name || "");
  const dotIdx = name.lastIndexOf(".");
  const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : "";
  const mime = String(file.type || "").toLowerCase();
  if (!ALLOWED_PROFILE_PHOTO_EXT.has(ext) || (mime && !ALLOWED_PROFILE_PHOTO_MIME.has(mime))) {
    return "Unsupported file type. Please choose a JPG, JPEG, PNG, or WebP image.";
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return "The selected image file is empty. Please choose another image.";
  }
  if (file.size > MAX_PROFILE_PHOTO_BYTES) {
    return "Profile photo exceeds the 2 MB size limit. Please choose a smaller image.";
  }
  return "";
}
