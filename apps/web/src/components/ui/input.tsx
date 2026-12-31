import { Label as LabelPrimitive } from "radix-ui";
import { useRef, type ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

/** Text field: a 1.5 px ink border on the surface colour, 44 px tall. */
export function Input({ className, onFocus, onClick, ...props }: ComponentProps<"input">) {
  const isNumber = props.inputMode === "decimal" || props.inputMode === "numeric";
  const justFocused = useRef(false);
  return (
    <input
      data-slot="input"
      className={cn(
        "block min-h-tap w-full border-[1.5px] border-text bg-surface px-3 text-body-lg text-text placeholder:text-muted",
        "disabled:cursor-not-allowed disabled:opacity-50",
        // iPhones centre a date or time and draw it at the top of its box.
        (props.type === "date" || props.type === "time") && "flex appearance-none items-center",
        className,
      )}
      // Phones "correct" food and exercise names, puttu to putty.
      {...(props.type === "search" && {
        autoCapitalize: "none",
        autoCorrect: "off",
        spellCheck: false,
        enterKeyHint: "search",
      })}
      {...props}
      onFocus={(e) => {
        justFocused.current = true;
        onFocus?.(e);
      }}
      onClick={(e) => {
        // The tap that opens a number field selects it, so typing replaces the number. Not
        // on focus: the phone puts its cursor in after that.
        if (isNumber && justFocused.current) e.currentTarget.select();
        justFocused.current = false;
        onClick?.(e);
      }}
    />
  );
}

/** Room for a few lines, in the look of `Input`. */
export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "block w-full border-[1.5px] border-text bg-surface p-3 text-body-lg text-text placeholder:text-muted",
        className,
      )}
      {...props}
    />
  );
}

/** Square like everything else; phones draw their own checkbox rounded. */
export function Checkbox({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <span className={cn("relative inline-flex size-5 shrink-0", className)}>
      <input
        type="checkbox"
        data-slot="checkbox"
        className="peer m-0 size-full cursor-pointer appearance-none border-[1.5px] border-text bg-surface checked:bg-text"
        {...props}
      />
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden size-full p-0.5 text-bg peer-checked:block"
      >
        <path d="m4 12 6 6L20 6" />
      </svg>
    </span>
  );
}

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn("mb-1.5 block text-secondary text-muted", className)}
      {...props}
    />
  );
}

/** Section label: 12 px caps, tracking 0.1em. */
export function SectionLabel({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="section-label"
      className={cn("m-0 text-label font-medium uppercase text-muted", className)}
      {...props}
    />
  );
}
