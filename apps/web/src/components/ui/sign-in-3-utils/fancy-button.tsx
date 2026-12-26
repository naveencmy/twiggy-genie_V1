import * as React from "react";
import { Loader2 } from "lucide-react";

export interface FancyButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
}

export const FancyButton = React.forwardRef<HTMLButtonElement, FancyButtonProps>(
  ({ className = "", isLoading = false, disabled, children, type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        className={`relative inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl bg-primary px-5 py-2.5 text-base font-semibold text-primary-foreground shadow-sm ring-1 ring-primary/20 transition-all duration-150 hover:brightness-95 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:scale-100 ${className}`}
        {...props}
      >
        {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        <span>{children}</span>
      </button>
    );
  }
);
FancyButton.displayName = "FancyButton";
