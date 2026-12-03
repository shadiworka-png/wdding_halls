import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Native <select>: fully keyboard and screen-reader friendly, works with React Hook Form register(). */
export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <div className="relative">
    <select
      ref={ref}
      className={cn(
        "border-input bg-surface h-11 w-full appearance-none rounded-md border ps-3 pe-9 text-base",
        "focus-visible:border-primary focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-0",
        "aria-[invalid=true]:border-danger disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      {...props}
    >
      {children}
    </select>
    <ChevronDown
      aria-hidden
      className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2"
    />
  </div>
));
NativeSelect.displayName = "NativeSelect";
