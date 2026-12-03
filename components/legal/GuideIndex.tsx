"use client";

import { useEffect, useState } from "react";

/**
 * Links to the sections actually rendered for this jurisdiction.
 *
 * Renders the collapsed `<details>` bar on SSR so hydrating the section links
 * inside it causes zero layout shift (CLS). Hides itself after mount if a page
 * renders fewer than 4 anchored `h2[id]` sections.
 */
export function GuideIndex() {
  const [sections, setSections] = useState<{ id: string; title: string }[] | null>(null);
  useEffect(() => {
    const headings = document.querySelectorAll<HTMLHeadingElement>("#guide-content h2[id]");
    // The page sections are server-rendered and can vary by local data.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSections(Array.from(headings, heading => ({ id: heading.id, title: heading.textContent.trim() })));
  }, []);
  if (sections !== null && sections.length < 4) return null;
  return (
    <nav aria-label="On this page" className="border-y border-lot-line">
      <details>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">On this page</summary>
        {sections && sections.length > 0 && (
          <ul className="pb-3">{sections.map(({ id, title }) => (
            <li key={id}><a href={`#${id}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">{title}</a></li>
          ))}</ul>
        )}
      </details>
    </nav>
  );
}
