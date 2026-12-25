import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { lookUpBarcode, readBarcode, type FoodDraft } from "../data/open-food-facts.ts";
import { scanBarcode } from "../lib/barcode-scanner.ts";
import { ErrorText } from "../lib/use-action.tsx";

/** Scan or type a barcode (#49). Answers with a saved food's barcode or a draft to check. */

type Camera = "starting" | "on" | "off";

const cameraProblem = (cause: unknown) => {
  const name = cause instanceof DOMException ? cause.name : "";
  if (name === "NotAllowedError")
    return "Gritleaf can't use the camera. Allow it in your browser's settings, or type the number.";
  if (name === "NotFoundError") return "There's no camera here. Type the number instead.";
  return "The camera didn't start. Type the number instead.";
};

export function ScanSheet({
  isSaved,
  onSaved,
  onDraft,
  onClose,
}: {
  /** Whether one of the user's foods has this barcode: then nothing is looked up. */
  isSaved: (barcode: string) => boolean;
  onSaved: (barcode: string) => void;
  onDraft: (draft: FoodDraft) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<Camera>("starting");
  const [cameraError, setCameraError] = useState<string>();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string>();
  const [looking, setLooking] = useState(false);
  /** The barcode that couldn't be looked up. */
  const [failed, setFailed] = useState<string>();
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const use = useCallback(
    async (barcode: string) => {
      if (isSaved(barcode)) return onSaved(barcode);
      setTyped(barcode);
      setError(undefined);
      setFailed(undefined);
      setLooking(true);
      try {
        const draft = await lookUpBarcode(barcode);
        if (open.current) onDraft(draft);
      } catch (cause) {
        console.error("Looking up a barcode failed", cause);
        if (!open.current) return;
        setFailed(barcode);
        setError("Couldn't reach Open Food Facts. Check your connection, then try again.");
      } finally {
        if (open.current) setLooking(false);
      }
    },
    [isSaved, onSaved, onDraft],
  );
  // The camera runs once for as long as the sheet is open, whatever re-renders around it.
  const latest = useRef(use);
  useEffect(() => {
    latest.current = use;
  }, [use]);
  useEffect(() => {
    const stop = new AbortController();
    scanBarcode(video.current!, stop.signal, () => !stop.signal.aborted && setCamera("on")).then(
      (barcode) => {
        if (stop.signal.aborted) return;
        setCamera("off");
        if (barcode) void latest.current(barcode);
      },
      (cause: unknown) => {
        if (stop.signal.aborted) return;
        console.error("Scanning failed", cause);
        setCamera("off");
        setCameraError(cameraProblem(cause));
      },
    );
    return () => stop.abort();
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const barcode = readBarcode(typed);
    if (barcode) return void use(barcode);
    setFailed(undefined);
    setError("That isn't a whole barcode. Type all the digits under the lines.");
  }

  return (
    <Sheet open onOpenChange={(next) => !next && onClose()}>
      <SheetContent title="Scan a barcode">
        <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
          <video
            ref={video}
            muted
            playsInline
            hidden={camera !== "on"}
            aria-label="What the camera sees"
            className="aspect-video w-full bg-ink object-cover"
          />
          <p className="m-0" role="status">
            {looking
              ? "Looking it up…"
              : camera === "starting"
                ? "Starting the camera…"
                : camera === "on"
                  ? "Hold the barcode in front of the camera."
                  : cameraError}
          </p>
          <div>
            <Label htmlFor="barcode">Or type the number</Label>
            <Input
              id="barcode"
              inputMode="numeric"
              autoComplete="off"
              className="tabular"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
          </div>
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={looking}>
              Find food
            </Button>
            {failed && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => onDraft({ barcode: failed, name: "", values: {}, from: "pack" })}
              >
                Fill it in myself
              </Button>
            )}
          </div>
          <p className="m-0 text-secondary text-muted">
            New foods are looked up at Open Food Facts. The picture stays on this device.
          </p>
        </form>
      </SheetContent>
    </Sheet>
  );
}
