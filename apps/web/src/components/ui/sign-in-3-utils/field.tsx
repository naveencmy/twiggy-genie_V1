import * as React from "react";

export function Field({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={`flex flex-col gap-1.5 ${className}`}>{children}</div>;
}

export function FieldLabel({
  htmlFor,
  className = "",
  children,
}: {
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className={`text-sm font-semibold text-foreground ${className}`}>
      {children}
    </label>
  );
}

export function FieldError({
  children,
  className = "",
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  if (!children) return null;
  return (
    <p role="alert" className={`text-xs font-medium text-[#DC2626] ${className}`}>
      {children}
    </p>
  );
}
