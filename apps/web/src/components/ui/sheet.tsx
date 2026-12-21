import { Dialog } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils.ts";

export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

/**
 * Bottom sheet (shadcn's Sheet, side="bottom"): dims the screen behind it, has a
 * grab handle and a close ✕, and puts its main action at the bottom (`footer`).
 */
export function SheetContent({
  title,
  description,
  footer,
  className,
  children,
  ...props
}: ComponentProps<typeof Dialog.Content> & {
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/60" />
      <Dialog.Content
        data-slot="sheet"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] max-w-xl flex-col border-t border-line bg-bg text-text",
          className,
        )}
        {...(description ? {} : { "aria-describedby": undefined })}
        {...props}
      >
        <div aria-hidden className="mx-auto mt-2 h-1 w-10 bg-line-strong" />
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
        <div className="overflow-y-auto px-4.5 py-3">{children}</div>
        {footer && <div className="flex gap-2 px-4.5 pb-4.5 pt-2">{footer}</div>}
      </Dialog.Content>
    </Dialog.Portal>
  );
}
