"use client";

import * as React from "react";
import * as ToastPrimitive from "@radix-ui/react-toast";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

type ToastItem = {
  id: number;
  title: string;
  description?: string;
  variant?: "default" | "success" | "danger";
};

let counter = 0;
const listeners = new Set<(items: ToastItem[]) => void>();
let items: ToastItem[] = [];

function emit() {
  for (const l of listeners) l(items);
}

/** Shows a toast from any client component: toast({ title: "..." }). */
export function toast(item: Omit<ToastItem, "id">) {
  items = [...items, { ...item, id: ++counter }];
  emit();
}

function dismiss(id: number) {
  items = items.filter((i) => i.id !== id);
  emit();
}

export function Toaster() {
  const [list, setList] = React.useState<ToastItem[]>(items);
  React.useEffect(() => {
    listeners.add(setList);
    return () => {
      listeners.delete(setList);
    };
  }, []);

  return (
    <ToastPrimitive.Provider swipeDirection="up" duration={5000} label={t.common.close}>
      {list.map((item) => (
        <ToastPrimitive.Root
          key={item.id}
          onOpenChange={(open) => !open && dismiss(item.id)}
          className={cn(
            "bg-surface relative flex w-full items-start gap-3 rounded-md border p-4 pe-10 shadow-lg",
            item.variant === "success" && "border-success/40",
            item.variant === "danger" && "border-danger/40",
          )}
        >
          <div className="flex flex-col gap-1">
            <ToastPrimitive.Title className="font-semibold">{item.title}</ToastPrimitive.Title>
            {item.description && (
              <ToastPrimitive.Description className="text-muted-foreground text-sm">
                {item.description}
              </ToastPrimitive.Description>
            )}
          </div>
          <ToastPrimitive.Close
            aria-label={t.common.close}
            className="text-muted-foreground hover:bg-muted absolute end-2 top-2 rounded-md p-1.5"
          >
            <X className="size-4" aria-hidden />
          </ToastPrimitive.Close>
        </ToastPrimitive.Root>
      ))}
      <ToastPrimitive.Viewport className="fixed end-4 top-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 outline-none" />
    </ToastPrimitive.Provider>
  );
}
