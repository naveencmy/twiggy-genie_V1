import * as React from "react";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = "", type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={`flex min-h-11 w-full rounded-xl border border-input bg-card px-3.5 py-2 text-base text-foreground shadow-2xs transition-colors placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${className}`}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
