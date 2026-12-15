/** Reads a photo that is already saved (a person's avatar) as a file, so it can be placed again in the crop dialog. */
export async function loadPhotoFile(url: string): Promise<File> {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`The photo could not be loaded (${res.status}).`);
  const blob = await res.blob();
  if (!blob.type.startsWith("image/")) throw new Error("The saved photo is not an image.");
  return new File([blob], "photo", { type: blob.type });
}
