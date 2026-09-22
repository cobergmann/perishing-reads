import Link from "next/link";
import type { SourceType } from "@prisma/client";
import { DownloadedBadge } from "./downloaded-badge";
import { ItemActionsMenu } from "./item-actions-menu";
import type { ItemTag } from "./item-tag-editor";
import { SOURCE_LABELS } from "@/lib/sources";
import { readingTimeLabel } from "@/lib/reading-time";
import type { TagOption } from "@/lib/tags";

/** What one library row shows — the query behind it selects more. */
export type LibraryItem = {
  id: string;
  title: string;
  source: SourceType;
  progress: number;
  wordCount: number;
  authors: { name: string }[];
  tags: ItemTag[];
  _count: { highlights: number };
};

/**
 * One item in the library, wherever it sits.
 *
 * Lifted out of the page when the list stopped being one list: the same row
 * is now drawn under three headings, and three copies of it would be three
 * chances for the finished shelf to quietly stop showing tags.
 */
export function LibraryRow({
  item,
  tags,
}: {
  item: LibraryItem;
  /** Every live tag, for the row menu's tag editor. */
  tags: TagOption[];
}) {
  const timeLabel = readingTimeLabel({
    wordCount: item.wordCount,
    progress: item.progress,
  });

  return (
    <li className="py-5">
      <div className="flex items-start justify-between gap-3">
        <Link href={`/items/${item.id}`} className="group block min-w-0 flex-1">
          <h3 className="font-reading text-lg group-hover:underline">
            {item.title}
          </h3>
          {item.progress > 0 && item.progress < 100 && (
            <div className="mt-2 h-1 w-full bg-border">
              <div
                className="h-full bg-foreground"
                style={{ width: `${item.progress}%` }}
              />
            </div>
          )}
          <p className="mt-1 text-sm text-muted">
            {item.authors.length > 0
              ? item.authors.map((a) => a.name).join(", ") + " · "
              : ""}
            {SOURCE_LABELS[item.source]}
            {" · "}
            {item._count.highlights}{" "}
            {item._count.highlights === 1 ? "highlight" : "highlights"}
            {timeLabel && ` · ${timeLabel}`}
          </p>
          {/* Shown on every row, filtered or not: a tag is only ever noticed
              to be wrong or missing while scanning the list, which is the one
              moment anyone would fix it. Alphabetical here rather than by
              recency — this is a fixed label on one item, not a list to pick
              from. */}
          {item.tags.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-1.5">
              {item.tags.map((tag) => (
                <span
                  key={tag.id}
                  className="border border-border px-1.5 py-0.5 text-xs text-muted"
                >
                  {tag.name}
                </span>
              ))}
            </p>
          )}
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <DownloadedBadge itemId={item.id} />
          {item.progress >= 100 ? (
            <span className="border border-success bg-success-bg px-2 py-0.5 text-xs font-medium whitespace-nowrap text-success">
              ✓ Completed
            </span>
          ) : item.progress > 0 ? (
            <span className="text-xs whitespace-nowrap text-muted">
              {item.progress}% read
            </span>
          ) : null}
          <ItemActionsMenu
            itemId={item.id}
            title={item.title}
            progress={item.progress}
            tags={tags}
            itemTags={item.tags}
          />
        </div>
      </div>
    </li>
  );
}
