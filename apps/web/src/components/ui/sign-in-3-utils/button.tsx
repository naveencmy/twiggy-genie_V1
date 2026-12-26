import * as React from "react";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "outline" | "ghost" | "secondary";
  size?: "default" | "sm" | "lg" | "icon";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = "", variant = "default", size = "default", type = "button", ...props }, ref) => {
    const variantClasses =
      variant === "outline"
        ? "border border-border bg-card text-foreground hover:bg-muted/70"
        : variant === "ghost"
          ? "bg-transparent text-muted-foreground hover:bg-muted/70 hover:text-foreground"
          : variant === "secondary"
            ? "bg-muted text-foreground hover:bg-muted/80"
            : "bg-primary text-primary-foreground hover:brightness-95 shadow-xs";

    const sizeClasses =
      size === "sm"
        ? "min-h-9 px-3 text-sm"
        : size === "lg"
          ? "min-h-12 px-6 text-base"
          : size === "icon"
            ? "h-11 w-11 p-0"
            : "min-h-11 px-4 py-2 text-sm";

    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none ${variantClasses} ${sizeClasses} ${className}`}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
