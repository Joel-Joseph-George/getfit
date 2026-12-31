import { useState } from "react";
import { Button } from "../components/ui/button.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { ErrorText, useAction } from "../lib/use-action.tsx";

/** Deletes a finished workout, or throws the one in progress away (#102), after asking. */
export function DeleteWorkout({
  name,
  description,
  remove,
  onDeleted,
}: {
  /** The button, like "Delete workout". */
  name: string;
  description: string;
  remove: () => Promise<void>;
  onDeleted: () => void;
}) {
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="tertiary" className="-ml-4 self-start" onClick={() => setOpen(true)}>
        {name}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title={`${name}?`}
          description={description}
          footer={
            <>
              <Button variant="secondary" className="flex-1" onClick={() => setOpen(false)}>
                Keep it
              </Button>
              <Button
                className="flex-1"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await remove();
                    onDeleted();
                  }, "The workout is still there. Try again.")
                }
              >
                {name.split(" ")[0]}
              </Button>
            </>
          }
        >
          <ErrorText>{error}</ErrorText>
        </SheetContent>
      </Sheet>
    </>
  );
}
