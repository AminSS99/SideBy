import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, X } from "@/components/icons";
import { readEntityImages, type EntityImage } from "@/lib/entityImages";
import { useT, type MessageKey } from "@/i18n";
import type { Entity } from "./types";

interface EntityGalleryProps {
  entity: Entity;
  accentColor: string;
  className?: string;
}

const fitFor = (image: EntityImage) => (image.role === "place" ? "object-cover" : "object-contain");

const Attribution = ({ image, className = "" }: { image: EntityImage; className?: string }) => {
  const t = useT();
  const text = image.attribution ?? t("res.image.source", { source: image.source });
  return (
    <p className={`min-h-4 text-[10px] leading-4 text-[#fdfbf7]/70 ${className}`}>
      <a
        href={image.sourceUrl}
        target="_blank"
        rel="noopener noreferrer nofollow"
        title={image.source}
        className="underline decoration-white/20 underline-offset-2 hover:text-[#fdfbf7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fdfbf7]"
      >
        {t("res.image.by", { attribution: text })}
      </a>
      {image.license && !text.includes(image.license) ? <span> · {t("res.image.license", { license: image.license })}</span> : null}
    </p>
  );
};

/** Hero image plus compact thumbnail strip and keyboard accessible lightbox. Renders nothing when no image survives. */
export const EntityGallery = ({ entity, accentColor, className = "" }: EntityGalleryProps) => {
  const t = useT();
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const heroRef = useRef<HTMLImageElement>(null);

  const images = useMemo(() => readEntityImages(entity.images).filter((image) => !failed.has(image.url)), [entity.images, failed]);
  const markLoaded = useCallback((url: string) => setLoaded((prev) => (prev.has(url) ? prev : new Set(prev).add(url))), []);
  const markFailed = useCallback((url: string) => setFailed((prev) => (prev.has(url) ? prev : new Set(prev).add(url))), []);

  const index = Math.min(activeIndex, images.length - 1);
  const active = images[index];
  const activeUrl = active?.url;
  useEffect(() => {
    const node = heroRef.current;
    if (activeUrl && node?.complete && node.naturalWidth > 0) markLoaded(activeUrl);
  }, [activeUrl, markLoaded]);

  if (!active) return null;
  const roleLabel = (image: EntityImage) => t(`res.image.role.${image.role}` as MessageKey);
  const altFor = (image: EntityImage) => t("res.image.alt", { name: entity.name, role: roleLabel(image) });
  const step = (delta: number) => setActiveIndex((index + delta + images.length) % images.length);

  const renderImage = (image: EntityImage, extra: string, onLoaded: boolean) => (
    <img
      key={image.url}
      ref={heroRef}
      src={image.url}
      alt={altFor(image)}
      width={image.width ?? 1200}
      height={image.height ?? 900}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={() => markLoaded(image.url)}
      onError={() => markFailed(image.url)}
      className={`${extra} ${onLoaded ? "opacity-100" : "opacity-0"} motion-safe:transition-opacity motion-safe:duration-500`}
    />
  );

  return (
    <div className={className} data-testid="entity-gallery">
      <DialogPrimitive.Root open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogPrimitive.Trigger
          type="button"
          aria-label={`${t("res.image.open")}: ${altFor(active)}`}
          className="group relative block aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[#14110f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fdfbf7] sm:aspect-[16/10]"
        >
          <span aria-hidden="true" className="absolute inset-0 bg-white/[0.04] motion-safe:animate-pulse" />
          {renderImage(active, `absolute inset-0 h-full w-full ${fitFor(active)}`, loaded.has(active.url))}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl"
            style={{
              background: `linear-gradient(180deg, transparent 58%, ${accentColor}26 100%)`,
              boxShadow: `inset 0 0 0 1px ${accentColor}33`,
            }}
          />
        </DialogPrimitive.Trigger>

        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content
            onKeyDown={(event) => {
              if (images.length < 2) return;
              if (event.key === "ArrowLeft") step(-1);
              if (event.key === "ArrowRight") step(1);
            }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-4 outline-none motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0"
          >
            <DialogPrimitive.Title className="sr-only">{altFor(active)}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">{t("res.image.gallery", { name: entity.name })}</DialogPrimitive.Description>
            <DialogPrimitive.Close
              aria-label={t("res.image.close")}
              className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/60 text-[#fdfbf7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#fdfbf7]"
            >
              <X className="h-5 w-5" />
            </DialogPrimitive.Close>
            <div className="flex w-full max-w-5xl items-center justify-center gap-2">
              {images.length > 1 ? (
                <button
                  type="button"
                  aria-label={t("res.image.prev")}
                  onClick={() => step(-1)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/60 text-[#fdfbf7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#fdfbf7]"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              ) : null}
              <img
                src={active.url}
                alt={altFor(active)}
                referrerPolicy="no-referrer"
                decoding="async"
                className="max-h-[72vh] min-w-0 max-w-full flex-1 rounded-lg object-contain"
              />
              {images.length > 1 ? (
                <button
                  type="button"
                  aria-label={t("res.image.next")}
                  onClick={() => step(1)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/60 text-[#fdfbf7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#fdfbf7]"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              ) : null}
            </div>
            <div className="max-w-xl text-center">
              <p className="text-xs text-[#fdfbf7]/80">
                {altFor(active)}
                {images.length > 1 ? ` · ${t("res.image.counter", { n: index + 1, total: images.length })}` : ""}
              </p>
              <Attribution image={active} className="text-[#fdfbf7]/80" />
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {images.length > 1 ? (
        <ul className="mt-2 flex gap-2" aria-label={t("res.image.gallery", { name: entity.name })}>
          {images.map((image, i) => (
            <li key={image.url}>
              <button
                type="button"
                aria-label={t("res.image.show", { n: i + 1, total: images.length, role: roleLabel(image) })}
                aria-pressed={i === index}
                onClick={() => setActiveIndex(i)}
                className="relative block h-12 w-16 overflow-hidden rounded-md border bg-[#14110f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fdfbf7] sm:h-14 sm:w-[4.5rem]"
                style={{ borderColor: i === index ? accentColor : "rgba(255,255,255,0.12)", opacity: i === index ? 1 : 0.75 }}
              >
                <img
                  src={image.url}
                  alt=""
                  width={72}
                  height={56}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => markFailed(image.url)}
                  className={`h-full w-full ${fitFor(image)}`}
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Attribution image={active} className="mt-2" />
    </div>
  );
};
