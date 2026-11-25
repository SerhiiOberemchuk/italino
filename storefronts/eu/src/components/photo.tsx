import Image from "next/image";

export function Photo({ src, alt, sizes, priority = false }: { src?: string; alt: string; sizes: string; priority?: boolean }) {
  return <div className="frame">
    {src && <Image src={src} alt={alt} fill sizes={sizes} loading={priority ? "eager" : "lazy"} />}
  </div>;
}
