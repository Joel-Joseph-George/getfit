import { Dialog } from "radix-ui";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useKeyboardSpace } from "../../lib/use-keyboard-space.ts";
import { useStillPage } from "../../lib/use-still-page.ts";
import { cn } from "../../lib/utils.ts";

export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

/**
 * Bottom sheet (shadcn's Sheet, side="bottom"): dims the screen behind it, has a
 * grab handle and a close ✕, and puts its main action at the bottom (`footer`).
 */
export function SheetContent(props: SheetContentProps) {
  return (
    <Dialog.Portal>
      <Panel {...props} />
    </Dialog.Portal>
  );
}

type SheetContentProps = ComponentProps<typeof Dialog.Content> & {
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  /** Always full height, for a search: the box stays put however many results there are. */
  tall?: boolean;
};

/** Only mounted while the sheet is open. */
function Panel({
  title,
  description,
  footer,
  tall = false,
  className,
  style,
  children,
  ...props
}: SheetContentProps) {
  // Radix gives focus back to a SheetTrigger only; most sheets are opened from code.
  const [opener] = useState(() => document.activeElement);
  const overlay = useRef<HTMLDivElement>(null);
  const keyboard = useKeyboardSpace(overlay);
  useStillPage();
  // The sheet just got shorter: keep the field being typed in on screen.
  useEffect(() => {
    if (keyboard) document.activeElement?.scrollIntoView({ block: "nearest" });
  }, [keyboard]);
  return (
    <>
      <Dialog.Overlay ref={overlay} className="fixed inset-0 z-40 bg-ink/60" />
      <Dialog.Content
        data-slot="sheet"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] max-w-xl flex-col border-t border-line bg-bg text-text",
          // The keyboard's see-through edges show the sheet behind them, not the dimmed page.
          "after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-dvh after:bg-bg",
          tall && "h-[90dvh]",
          className,
        )}
        style={
          keyboard
            ? { ...style, bottom: keyboard.covered, maxHeight: keyboard.visible - 12 }
            : style
        }
        {...(description ? {} : { "aria-describedby": undefined })}
        onCloseAutoFocus={(e) => {
          // Safari focuses the page around a clicked button, not the button: leave that to Radix.
          if (!(opener instanceof HTMLElement) || opener.tabIndex < 0) return;
          e.preventDefault();
          opener.focus({ preventScroll: true });
        }}
        {...props}
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 bg-line-strong" />
        <div className="flex items-start justify-between gap-3 px-4.5 pt-3">
          <div>
            <Dialog.Title className="m-0 font-head text-card-title-lg font-bold uppercase">
              {title}
            </Dialog.Title>
            {description && (
              <Dialog.Description className="m-0 text-secondary text-muted">
                {description}
              </Dialog.Description>
            )}
          </div>
          <Dialog.Close
            aria-label="Close"
            className="-mr-2 -mt-2 inline-flex size-tap cursor-pointer items-center justify-center text-row-lg"
          >
            ✕
          </Dialog.Close>
        </div>
        <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain px-4.5 py-3">
          {children}
        </div>
        {footer && <div className="flex gap-2 px-4.5 pb-4.5 pt-2">{footer}</div>}
      </Dialog.Content>
    </>
  );
}
