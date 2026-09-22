import { AddForm } from "./add-form";
import { requireUserId } from "@/lib/supabase/dal";
import { liveTagsForUser } from "@/lib/tag-queries";

// The tags are read here rather than in the form because the picker needs
// them on the review screen, which the form reaches without a navigation —
// fetching them at that point would leave the row empty for a beat on the one
// screen where it has to be tapped.
export default async function AddPage() {
  const userId = await requireUserId();
  const tags = await liveTagsForUser(userId);

  return <AddForm tags={tags} />;
}
