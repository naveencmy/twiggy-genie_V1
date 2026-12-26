import * as React from "react";

export function InputGroup({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`flex min-h-11 w-full items-center overflow-hidden rounded-xl border border-input bg-card shadow-2xs transition-colors focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15 motion-reduce:transition-none ${className}`}
    >
      {children}
    </div>
  );
}

export const InputGroupInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className = "", ...props }, ref) => {
  return (
    <input
      ref={ref}
      className={`min-h-11 min-w-0 flex-1 bg-transparent px-3.5 py-2 text-base text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${className}`}
      {...props}
    />
  );
});
InputGroupInput.displayName = "InputGroupInput";

export function InputGroupAddon({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`flex shrink-0 items-center pr-1.5 ${className}`}>{children}</div>;
}
