import { useSyncExternalStore } from "react";
import { useToast } from "@/hooks/use-toast";
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "@/components/ui/toast";

// Phones and tablets: the bottom of the screen holds the nav bar, the typing field and
// slide-up panels, so notifications come from the top there and never sit on a control.
const TOUCH_SCREEN = "(max-width: 1023px), (pointer: coarse)";

const watchTouchScreen = (onChange: () => void) => {
  const query = window.matchMedia(TOUCH_SCREEN);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

export function Toaster() {
  const { toasts, dismiss } = useToast();
  const fromTop = useSyncExternalStore(
    watchTouchScreen,
    () => window.matchMedia(TOUCH_SCREEN).matches,
    () => false,
  );

  return (
    <ToastProvider swipeDirection={fromTop ? "up" : "down"} swipeThreshold={40}>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast
            key={id}
            edge={fromTop ? "top" : "bottom"}
            {...props}
            // A tap anywhere on the notification puts it away; its own buttons keep their job.
            onClick={(event) => {
              if (!(event.target as HTMLElement).closest("button, a")) dismiss(id);
            }}
          >
            <div className="grid min-w-0 gap-1 break-words">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && <ToastDescription>{description}</ToastDescription>}
            </div>
            {action}
            <ToastClose />
          </Toast>
        );
      })}
      <ToastViewport
        className={fromTop ? "bottom-auto top-[calc(env(safe-area-inset-top,0px)+0.75rem)]" : undefined}
      />
    </ToastProvider>
  );
}
