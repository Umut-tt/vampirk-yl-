"use client";

import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";

interface PixelArtImageProps {
  src: string;
  alt: string;
  className?: string;
  fallback?: ReactNode;
  width?: number;
  height?: number;
  fill?: boolean;
  sizes?: string;
  priority?: boolean;
  style?: React.CSSProperties;
}

export function PixelArtImage({
  src,
  alt,
  className = "",
  fallback = null,
  width,
  height,
  fill = false,
  sizes,
  priority = false,
  style,
}: PixelArtImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [src]);

  if (failedSrc === src) return <>{fallback}</>;

  return (
    <Image
      src={src}
      alt={alt}
      className={`pixel-art-image ${className}`.trim()}
      width={fill ? undefined : width}
      height={fill ? undefined : height}
      fill={fill}
      sizes={sizes}
      priority={priority}
      unoptimized
      draggable={false}
      style={style}
      onError={() => setFailedSrc(src)}
    />
  );
}
