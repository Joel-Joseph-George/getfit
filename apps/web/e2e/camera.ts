import type { Page } from "@playwright/test";

/** A camera that sees this barcode: drawn on a canvas, read by the app's real reader. */
export async function pointCameraAt(page: Page, code: string) {
  await page.addInitScript((digits: string) => {
    const L = "0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011";
    const left = L.split(" ");
    const flip = (bits: string) => [...bits].map((b) => (b === "1" ? "0" : "1")).join("");
    const right = left.map(flip);
    const even = right.map((bits) => [...bits].reverse().join(""));
    const parity = "LLLLLL LLGLGG LLGGLG LLGGGL LGLLGG LGGLLG LGGGLL LGLGLG LGLGGL LGGLGL";
    const pattern = parity.split(" ")[Number(digits[0])]!;
    const bars =
      "101" +
      [...digits.slice(1, 7)]
        .map((d, i) => (pattern[i] === "L" ? left : even)[Number(d)])
        .join("") +
      "01010" +
      [...digits.slice(7)].map((d) => right[Number(d)]).join("") +
      "101";
    const draw = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      const g = canvas.getContext("2d")!;
      const paint = () => {
        g.fillStyle = "#fff";
        g.fillRect(0, 0, 640, 360);
        g.fillStyle = "#000";
        [...bars].forEach((bar, i) => bar === "1" && g.fillRect(130 + i * 4, 80, 4, 200));
      };
      paint();
      setInterval(paint, 50); // A stream only gets a picture when something is drawn.
      return canvas.captureStream(20);
    };
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: () => Promise.resolve(draw()) },
    });
  }, code);
}
