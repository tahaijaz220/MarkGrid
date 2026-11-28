import { LogIn, LogOut, User, UserPlus } from "lucide-react";
import { useNavigate } from "react-router";
import { SignInButton, UserButton } from "@clerk/react";
import { useAuth } from "@/contexts/AuthContext.tsx";
import { Button } from "@/components/ui/button.tsx";

export function AuthModal({ compact = false }: { compact?: boolean }) {
  const { user, loading, isClerkEnabled, signOut, openSignIn, openSignUp } = useAuth();
  const navigate = useNavigate();

  const handleSignUp = () => {
    openSignUp();
    if (!isClerkEnabled) {
      void navigate("/onboarding");
    }
  };

  if (loading) {
    return (
      <div
        className={
          compact
            ? "h-8 w-8 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] animate-pulse"
            : "h-8 w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] animate-pulse"
        }
      />
    );
  }

  if (user) {
    if (isClerkEnabled) {
      if (compact) {
        return (
          <div className="flex items-center justify-center">
            <UserButton
              appearance={{
                elements: {
                  avatarBox: "h-7 w-7",
                },
              }}
            />
          </div>
        );
      }

      return (
        <div className="flex items-center justify-between gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <UserButton
              appearance={{
                elements: {
                  avatarBox: "h-6 w-6",
                },
              }}
            />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs font-medium text-[var(--ink-primary)]">
                {user.fullName || "Account"}
              </p>
              {user.email && (
                <p className="truncate font-mono text-[10px] text-[var(--ink-muted)]">
                  {user.email}
                </p>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (compact) {
      return (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => void signOut()}
          title={`Signed in as ${user.email || user.id} — Click to sign out`}
          aria-label="Sign out"
          className="h-8 w-8"
        >
          <LogOut className="h-4 w-4" strokeWidth={1.5} />
        </Button>
      );
    }

    return (
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 px-2 py-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
          <User className="h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" strokeWidth={1.5} />
          <span className="text-xs font-mono text-[var(--ink-primary)] truncate max-w-[110px]">
            {user.email || user.id}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void signOut()}
          className="h-7 px-2 text-xs shrink-0"
          title="Sign Out"
        >
          <LogOut className="h-3 w-3" strokeWidth={1.5} />
        </Button>
      </div>
    );
  }

  if (isClerkEnabled) {
    if (compact) {
      return (
        <div className="flex flex-col items-center gap-1">
          <SignInButton mode="modal">
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Sign In">
              <LogIn className="h-4 w-4" strokeWidth={1.5} />
            </Button>
          </SignInButton>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            aria-label="Sign Up"
            onClick={handleSignUp}
          >
            <UserPlus className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-1.5 w-full">
        <SignInButton mode="modal">
          <Button variant="default" size="sm" className="gap-1.5 h-8 w-full">
            <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
            Sign In
          </Button>
        </SignInButton>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5 h-8 w-full"
          onClick={handleSignUp}
        >
          <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
          Sign Up
        </Button>
      </div>
    );
  }

  return compact ? (
    <div className="flex flex-col items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label="Sign In"
        onClick={openSignIn}
      >
        <LogIn className="h-4 w-4" strokeWidth={1.5} />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label="Sign Up"
        onClick={handleSignUp}
      >
        <UserPlus className="h-4 w-4" strokeWidth={1.5} />
      </Button>
    </div>
  ) : (
    <div className="flex flex-col gap-1.5 w-full">
      <Button
        type="button"
        variant="default"
        size="sm"
        className="gap-1.5 h-8 w-full"
        onClick={openSignIn}
      >
        <LogIn className="h-3.5 w-3.5" strokeWidth={1.5} />
        Sign In
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5 h-8 w-full"
        onClick={handleSignUp}
      >
        <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
        Sign Up
      </Button>
    </div>
  );
}
