// Get an image out of the page and onto the user's device.
//
// A bare `<a download href="data:image/png;...">` looks like it should work
// and fails on exactly the devices this app is for. iOS Safari ignores the
// download attribute outright, and Chrome blocks top-level navigation to a
// data: URL, so on a phone the button does nothing at all and gives no error.
//
// The path that works is the Web Share API: the native sheet's "Save Image"
// puts the file straight in the camera roll, which is where someone wants
// their QR code anyway. Desktop and anything without file sharing falls back
// to a blob URL, which the download attribute does honour.
//
// CardActions worked this out for the saved card image; the card editor's
// "Download QR" button never got the same treatment, which is why it was
// silently dead on phones.
export async function saveImage(dataUrl: string, fileName: string, shareTitle: string): Promise<void> {
  let blob: Blob;
  try {
    blob = await (await fetch(dataUrl)).blob();
  } catch {
    return;
  }

  try {
    const file = new File([blob], fileName, { type: blob.type || "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: shareTitle });
      return;
    }
  } catch {
    // Share sheet dismissed, or sharing unavailable: fall through to a
    // download rather than leaving the user with nothing.
  }

  // Blob URL rather than the original data: URL, because that is the form the
  // download attribute is actually allowed to save.
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before revoking.
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
