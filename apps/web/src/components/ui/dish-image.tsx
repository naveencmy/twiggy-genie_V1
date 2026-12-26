"use client";

import * as React from "react";
import Image from "next/image";
import {
  DEFAULT_DISH_FALLBACK,
  resolveDishCategoryFallback,
  resolveDishImage,
} from "@/lib/dishImages";

export interface DishImageProps {
  dishId?: string | null;
  slug?: string | null;
  name: string;
  category?: string | null;
  imageUrl?: string | null;
  alt?: string;
  aspectClassName?: string;
  className?: string;
  imgClassName?: string;
  sizes?: string;
}

export function DishImage({
  dishId,
  slug,
  name,
  category,
  imageUrl,
  alt,
  aspectClassName = "aspect-[4/3]",
  className = "",
  imgClassName = "",
  sizes = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw",
}: DishImageProps) {
  const primarySrc = React.useMemo(
    () => resolveDishImage({ dishId, slug, name, category, imageUrl }),
    [dishId, slug, name, category, imageUrl]
  );

  const categoryFallbackSrc = React.useMemo(
    () => resolveDishCategoryFallback({ category, name, slug }),
    [category, name, slug]
  );

  const [prevPrimarySrc, setPrevPrimarySrc] = React.useState(primarySrc);
  const [activeSrc, setActiveSrc] = React.useState(primarySrc);
  const [loaded, setLoaded] = React.useState(false);
  const [fallbackStep, setFallbackStep] = React.useState<0 | 1 | 2>(0);

  if (prevPrimarySrc !== primarySrc) {
    setPrevPrimarySrc(primarySrc);
    setActiveSrc(primarySrc);
    setLoaded(false);
    setFallbackStep(0);
  }

  const handleError = () => {
    if (fallbackStep === 0 && categoryFallbackSrc !== activeSrc) {
      setFallbackStep(1);
      setLoaded(false);
      setActiveSrc(categoryFallbackSrc);
      return;
    }
    if (fallbackStep < 2 && activeSrc !== DEFAULT_DISH_FALLBACK) {
      setFallbackStep(2);
      setLoaded(false);
      setActiveSrc(DEFAULT_DISH_FALLBACK);
      return;
    }
    setLoaded(true);
  };

  return (
    <div
      className={`relative w-full overflow-hidden bg-muted ${aspectClassName} ${className}`}
    >
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-muted"
        />
      )}
      <Image
        key={activeSrc}
        src={activeSrc}
        alt={alt ?? name}
        fill
        unoptimized
        sizes={sizes}
        onLoad={() => setLoaded(true)}
        onError={handleError}
        className={`object-cover transition-opacity duration-300 motion-reduce:transition-none ${
          loaded ? "opacity-100" : "opacity-0"
        } ${imgClassName}`}
      />
    </div>
  );
}
