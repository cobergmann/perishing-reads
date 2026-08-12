import type { Highlight } from "@prisma/client";

const IMAGE_PATTERN = /^!\[([^\]]*)\]\((.+)\)$/;

export function renderParagraphs(content: string, highlights: Highlight[]) {
  let offset = 0;
  const paragraphs = content
    .split("\n\n")
    .map((text) => {
      const start = offset;
      offset += text.length + 2;
      return { text, start };
    })
    .filter((p) => p.text.trim().length > 0);

  return paragraphs.map((para) => {
    const imageMatch = IMAGE_PATTERN.exec(para.text.trim());
    if (imageMatch) {
      const [, alt, src] = imageMatch;
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={para.start}
          src={src}
          alt={alt}
          loading="lazy"
          className="mb-5 max-w-full"
        />
      );
    }

    const paraEnd = para.start + para.text.length;
    const overlapping = highlights
      .filter((h) => h.startOffset < paraEnd && h.endOffset > para.start)
      .map((h) => ({
        id: h.id,
        localStart: Math.max(0, h.startOffset - para.start),
        localEnd: Math.min(para.text.length, h.endOffset - para.start),
      }))
      .sort((a, b) => a.localStart - b.localStart);

    const segments: { text: string; highlightId?: string }[] = [];
    let cursor = 0;
    for (const h of overlapping) {
      if (h.localStart < cursor) continue;
      if (h.localStart > cursor) {
        segments.push({ text: para.text.slice(cursor, h.localStart) });
      }
      segments.push({
        text: para.text.slice(h.localStart, h.localEnd),
        highlightId: h.id,
      });
      cursor = h.localEnd;
    }
    if (cursor < para.text.length) {
      segments.push({ text: para.text.slice(cursor) });
    }

    return (
      <p
        key={para.start}
        data-para-start={para.start}
        className="mb-5 font-reading text-lg leading-relaxed"
      >
        {segments.map((seg, j) =>
          seg.highlightId ? (
            <mark
              key={j}
              id={`highlight-${seg.highlightId}`}
              className="highlight"
              data-highlight-id={seg.highlightId}
            >
              {seg.text}
            </mark>
          ) : (
            <span key={j}>{seg.text}</span>
          ),
        )}
      </p>
    );
  });
}
