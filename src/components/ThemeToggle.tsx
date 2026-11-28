import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/theme/ThemeContext.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip.tsx";

interface ThemeToggleProps {
  className?: string;
  variant?: "outline" | "ghost";
  showLabel?: boolean;
}

export function ThemeToggle({
  className,
  variant = "outline",
  showLabel = false,
}: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant={variant}
            size={showLabel ? "sm" : "icon"}
            onClick={toggleTheme}
            className={className}
            aria-label={isDark ? "Switch to Paper Desk (Light)" : "Switch to Obsidian Studio (Dark)"}
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-500" strokeWidth={1.5} />
            ) : (
              <Moon className="h-4 w-4 text-zinc-700" strokeWidth={1.5} />
            )}
            {showLabel && (
              <span className="text-xs font-medium">
                {isDark ? "Paper Desk" : "Obsidian Studio"}
              </span>
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <p className="text-xs">
            {isDark ? "Paper Desk (Light)" : "Obsidian Studio (Dark)"}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
