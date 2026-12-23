import { describe, expect, it } from "vitest";
import { MAX_PROFILE_PHOTO_BYTES, validateProfilePhotoFile } from "./founderProfilePhoto.js";

describe("validateProfilePhotoFile", () => {
  it("accepts JPG, JPEG, PNG, and WebP files within the 2 MB limit", () => {
    expect(validateProfilePhotoFile({ name: "avatar.jpg", type: "image/jpeg", size: 12000 })).toBe("");
    expect(validateProfilePhotoFile({ name: "avatar.JPEG", type: "image/jpeg", size: 12000 })).toBe("");
    expect(validateProfilePhotoFile({ name: "avatar.png", type: "image/png", size: 12000 })).toBe("");
    expect(validateProfilePhotoFile({ name: "avatar.webp", type: "image/webp", size: MAX_PROFILE_PHOTO_BYTES })).toBe("");
  });

  it("rejects unsupported extensions and mismatched MIME types", () => {
    expect(validateProfilePhotoFile({ name: "deck.pdf", type: "application/pdf", size: 5000 })).toContain("Unsupported file type");
    expect(validateProfilePhotoFile({ name: "icon.svg", type: "image/svg+xml", size: 5000 })).toContain("Unsupported file type");
    expect(validateProfilePhotoFile({ name: "anim.gif", type: "image/gif", size: 5000 })).toContain("Unsupported file type");
    expect(validateProfilePhotoFile({ name: "fake.png", type: "text/plain", size: 5000 })).toContain("Unsupported file type");
  });

  it("rejects empty and oversized files", () => {
    expect(validateProfilePhotoFile({ name: "empty.png", type: "image/png", size: 0 })).toContain("empty");
    expect(validateProfilePhotoFile({ name: "huge.jpg", type: "image/jpeg", size: MAX_PROFILE_PHOTO_BYTES + 1 })).toContain("2 MB");
  });

  it("rejects missing file", () => {
    expect(validateProfilePhotoFile(null)).toBeTruthy();
  });
});
