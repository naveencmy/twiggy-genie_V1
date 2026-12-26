import * as React from "react";
import Image from "next/image";

export function Avatar({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`relative flex h-11 w-11 shrink-0 overflow-hidden rounded-full bg-muted ${className}`}
    >
      {children}
    </div>
  );
}

export function AvatarImage({
  src,
  alt,
  className = "",
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      width={64}
      height={64}
      unoptimized
      className={`aspect-square h-full w-full object-cover ${className}`}
    />
  );
}

export function AvatarFallback({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`flex h-full w-full items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary ${className}`}
    >
      {children}
    </span>
  );
}
