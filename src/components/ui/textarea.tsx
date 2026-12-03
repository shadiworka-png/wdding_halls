import * as React from "react";
import { cn } from "@/lib/utils";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, rows = 4, ...props }, ref) => (
  <textarea
    ref={ref}
    rows={rows}
    className={cn(
      "border-input bg-surface placeholder:text-muted-foreground/80 flex w-full rounded-md border px-3 py-2 text-base transition-colors",
      "focus-visible:border-primary focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-0",
      "aria-[invalid=true]:border-danger disabled:cursor-not-allowed disabled:opacity-60",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";
