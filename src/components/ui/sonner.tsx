import { Toaster as Sonner } from "sonner";
import { useTheme } from "@/theme/ThemeContext.tsx";

type ToasterProps = React.ComponentProps<typeof Sonner>;

export function Toaster({ ...props }: ToasterProps) {
  const { theme } = useTheme();

  return (
    <Sonner
      theme={theme as "light" | "dark"}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-[var(--bg-surface)] group-[.toaster]:text-[var(--ink-primary)] group-[.toaster]:border-[var(--border-hairline)] group-[.toaster]:shadow-none text-xs rounded-md",
          description: "group-[.toast]:text-[var(--ink-secondary)] text-[11px]",
          actionButton:
            "group-[.toast]:bg-[var(--btn-primary-bg)] group-[.toast]:text-[var(--btn-primary-fg)] text-xs",
          cancelButton:
            "group-[.toast]:bg-[var(--bg-elevated)] group-[.toast]:text-[var(--ink-primary)] text-xs",
        },
      }}
      {...props}
    />
  );
}
