import type { BarcodeDetector as Ponyfill } from "barcode-detector/ponyfill";
import { readBarcode } from "../data/open-food-facts.ts";

/**
 * Reads barcodes from the camera (#49). Uses the browser's own reader where it has one
 * (Chrome on Android), else ZXing, which is served with the app and loads when needed.
 * Pictures never leave the device.
 */

/** The barcodes on food packs. */
const FORMATS = ["ean_13", "ean_8", "upc_a"] as const;
const PAUSE_MS = 120;

type Detector = Pick<Ponyfill, "detect">;

async function createDetector(): Promise<Detector> {
  const native = (globalThis as { BarcodeDetector?: typeof Ponyfill }).BarcodeDetector;
  try {
    const formats = (await native?.getSupportedFormats()) ?? [];
    if (native && FORMATS.every((f) => formats.includes(f)))
      return new native({ formats: [...FORMATS] });
  } catch (cause) {
    console.error("The browser's own barcode reader doesn't work", cause);
  }
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasm }] = await Promise.all([
    import("barcode-detector/ponyfill"),
    import("zxing-wasm/reader/zxing_reader.wasm?url"),
  ]);
  // Left alone, it would fetch this file from another website.
  await prepareZXingModule({ overrides: { locateFile: () => wasm }, fireImmediately: true });
  return new BarcodeDetector({ formats: [...FORMATS] });
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Shows the back camera in `video` and resolves with the first barcode it sees, or with
 * undefined once `signal` aborts. The camera is off again when this settles.
 */
export async function scanBarcode(
  video: HTMLVideoElement,
  signal: AbortSignal,
  onReady: () => void,
): Promise<string | undefined> {
  // Browsers leave this out on pages that aren't https.
  const devices = navigator.mediaDevices as MediaDevices | undefined;
  if (!devices) throw new DOMException("No camera access here", "NotFoundError");
  const stream = await devices.getUserMedia({
    audio: false,
    video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  try {
    if (signal.aborted) return undefined;
    video.srcObject = stream;
    const [detector] = await Promise.all([createDetector(), video.play()]);
    if (signal.aborted) return undefined;
    onReady();
    while (!signal.aborted) {
      // A misread fails the barcode's check digit, and the next picture gets a try.
      for (const { rawValue } of await detector.detect(video)) {
        const code = readBarcode(rawValue);
        if (code && !signal.aborted) return code;
      }
      await pause(PAUSE_MS);
    }
    return undefined;
  } catch (cause) {
    // Closing the sheet interrupts the video, which isn't a problem to report.
    if (signal.aborted) return undefined;
    throw cause;
  } finally {
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  }
}
