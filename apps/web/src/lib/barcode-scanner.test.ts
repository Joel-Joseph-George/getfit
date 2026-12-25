import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { scanBarcode } from "./barcode-scanner.ts";

const detect = vi.fn<() => Promise<{ rawValue: string }[]>>();
const stopTrack = vi.fn();
let formats: string[];
class Native {
  static getSupportedFormats = () => Promise.resolve(formats);
  detect = detect;
}
const zxing = vi.hoisted(() => ({ prepare: vi.fn(() => Promise.resolve()) }));
vi.mock("barcode-detector/ponyfill", () => ({
  BarcodeDetector: class {
    detect = detect;
  },
  prepareZXingModule: zxing.prepare,
}));

let video: HTMLVideoElement;
beforeEach(() => {
  formats = ["ean_13", "ean_8", "upc_a", "qr_code"];
  detect.mockReset().mockResolvedValue([]);
  stopTrack.mockReset();
  zxing.prepare.mockClear();
  video = document.createElement("video");
  video.play = () => Promise.resolve();
  vi.stubGlobal("BarcodeDetector", Native);
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop: stopTrack }] }) },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

it("skips misreads, gives the first real barcode, and turns the camera off", async () => {
  detect
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ rawValue: "3017620422004" }])
    .mockResolvedValueOnce([{ rawValue: "012345678905" }]);
  const ready = vi.fn();
  expect(await scanBarcode(video, new AbortController().signal, ready)).toBe("0012345678905");
  expect(ready).toHaveBeenCalledOnce();
  expect(stopTrack).toHaveBeenCalledOnce();
  expect(video.srcObject).toBeNull();
  expect(zxing.prepare).not.toHaveBeenCalled();
});

it("uses its own reader where the browser's can't read food barcodes", async () => {
  formats = ["qr_code"];
  detect.mockResolvedValue([{ rawValue: "3017620422003" }]);
  expect(await scanBarcode(video, new AbortController().signal, () => {})).toBe("3017620422003");
  expect(zxing.prepare).toHaveBeenCalledOnce();
});

it("stops when told to, even if that breaks what's running", async () => {
  const stop = new AbortController();
  detect.mockImplementation(() => {
    stop.abort();
    return Promise.reject(new Error("The video went away"));
  });
  expect(await scanBarcode(video, stop.signal, () => {})).toBeUndefined();
  expect(stopTrack).toHaveBeenCalledOnce();
});

it("turns the camera off when reading fails", async () => {
  detect.mockRejectedValue(new Error("broken"));
  await expect(scanBarcode(video, new AbortController().signal, () => {})).rejects.toThrow(
    "broken",
  );
  expect(stopTrack).toHaveBeenCalledOnce();
});

it("says so when there's no camera to ask for", async () => {
  Reflect.deleteProperty(navigator, "mediaDevices");
  await expect(scanBarcode(video, new AbortController().signal, () => {})).rejects.toMatchObject({
    name: "NotFoundError",
  });
});
