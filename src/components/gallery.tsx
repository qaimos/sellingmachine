"use client";

import { useState } from "react";

export function Gallery({ images, title }: { images: { url: string; alt: string }[]; title: string }) {
  const [index, setIndex] = useState(0);
  const list = images.length ? images : [{ url: "/products/mug.png", alt: title }];
  const current = list[Math.min(index, list.length - 1)];
  return (
    <div className="gallery">
      <div className="gallery-main">
        <img src={current.url} alt={current.alt} width={900} height={900} />
      </div>
      {list.length > 1 ? (
        <div className="thumbs" role="list">
          {list.slice(0, 8).map((image, i) => (
            <button key={image.url} type="button" role="listitem" className={i === index ? "on" : ""} onClick={() => setIndex(i)} aria-label={`Show photo ${i + 1} of ${list.length}`}>
              <img src={image.url} alt="" width={96} height={96} loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
