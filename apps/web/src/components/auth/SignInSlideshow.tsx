"use client";

import * as React from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface SlideItem {
  id: string;
  src: string;
  alt: string;
  title: string;
  subtitle: string;
}

const SLIDES: SlideItem[] = [
  {
    id: "feast",
    src: "/sign-in/slide-1-feast.webp",
    alt: "Bengaluru Edition editorial feast table with dosa, biryani, curries, and rasmalai",
    title: "Curated Bengaluru Feasts",
    subtitle: "Every dish verified against your dietary & allergen profile before it reaches your cart.",
  },
  {
    id: "chef",
    src: "/sign-in/slide-2-chef.webp",
    alt: "Chef plating freshly prepared Indian cuisine in a copper-accented kitchen",
    title: "Multi-Stage Kitchen Safety",
    subtitle: "Deterministic allergen checks and transparent kitchen prep tracking from stove to door.",
  },
  {
    id: "tiffin",
    src: "/sign-in/slide-3-tiffin.webp",
    alt: "Bengaluru Heritage brass tiffin carrier, idli, vada, and filter coffee",
    title: "Heritage Tiffins, Delivered Fresh",
    subtitle: "Order naturally in English, Tamil, Tanglish, or Hindi with live ETA updates.",
  },
];

const AUTO_CYCLE_MS = 5500;

export function SignInSlideshow() {
  const prefersReducedMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [isPaused, setIsPaused] = React.useState(false);

  const goToNext = React.useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % SLIDES.length);
  }, []);

  const goToPrev = React.useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  }, []);

  React.useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(goToNext, AUTO_CYCLE_MS);
    return () => clearInterval(timer);
  }, [goToNext, isPaused]);

  const currentSlide = SLIDES[activeIndex];

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Twiggy Genie Culinary Showcase"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      className="relative aspect-[4/5] min-h-[360px] w-full overflow-hidden bg-[#1C1917] lg:aspect-auto lg:h-full lg:min-h-0"
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={currentSlide.id}
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 1.03 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.1 : 0.65, ease: "easeOut" }}
          className="absolute inset-0 h-full w-full"
        >
          <Image
            src={currentSlide.src}
            alt={currentSlide.alt}
            fill
            priority
            unoptimized
            className="h-full w-full object-cover object-center"
          />
        </motion.div>
      </AnimatePresence>

      {/* Subtle Bottom Dark Scrim for Crisp Caption Contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
      />

      {/* Bottom Caption + Minimal Progress Indicators + Prev/Next Controls */}
      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col gap-4 p-6 text-white sm:p-8">
        <div className="max-w-md space-y-1">
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
            {currentSlide.title}
          </h2>
          <p className="text-sm leading-relaxed text-white/85">
            {currentSlide.subtitle}
          </p>
        </div>

        <div className="flex items-center justify-between gap-4">
          {/* Progress Dots */}
          <div className="flex items-center gap-2" role="tablist" aria-label="Select slide">
            {SLIDES.map((slide, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show slide ${idx + 1}: ${slide.title}`}
                  onClick={() => setActiveIndex(idx)}
                  className={`h-1.5 cursor-pointer rounded-full transition-all duration-300 motion-reduce:transition-none ${
                    active ? "w-8 bg-[#FF5A1F]" : "w-3 bg-white/45 hover:bg-white/75"
                  }`}
                />
              );
            })}
          </div>

          {/* Prev / Next Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goToPrev}
              aria-label="Previous slide"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-white"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goToNext}
              aria-label="Next slide"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-white"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
