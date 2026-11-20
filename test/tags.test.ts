import { test } from "node:test";
import assert from "node:assert/strict";
import {
  commitDraftTag,
  dedupeTagNames,
  EMPTY_TAG_SELECTION,
  MAX_TAG_NAME_LENGTH,
  normalizeTagName,
  mergeSelectedTags,
  sortTagsByRecency,
  validateTagName,
  visibleTagChips,
  VISIBLE_TAG_CHIPS,
  type TagOption,
  type TagSelection,
} from "@/lib/tags";

// --- what makes two names the same tag -----------------------------------

test("case and spacing do not make a second tag", () => {
  const same = ["Robotics", "robotics", "  ROBOTICS  ", "Robotics"];
  const keys = new Set(same.map(normalizeTagName));
  assert.equal(keys.size, 1);
  assert.equal([...keys][0], "robotics");
});

test("a run of whitespace inside a name collapses", () => {
  assert.equal(normalizeTagName("Opportunity   B"), "opportunity b");
  assert.equal(normalizeTagName("Opportunity B"), "opportunity b");
});

test("punctuation and accents are kept — they are part of what was meant", () => {
  // Folding these would merge tags the reader means to keep apart, which is
  // the failure that cannot be undone from the UI.
  assert.notEqual(normalizeTagName("memo: opp b"), normalizeTagName("memo opp b"));
  assert.notEqual(normalizeTagName("These"), normalizeTagName("Thèse"));
});

test("the one stored form is lowercase, tidied, and what is shown", () => {
  // There is no second "display" spelling to keep in step with this one:
  // what the index is unique on is also what a chip shows.
  assert.equal(normalizeTagName("  Opportunity   B  "), "opportunity b");
  assert.equal(normalizeTagName("ROBOTICS"), "robotics");
});

// --- what the picker refuses ---------------------------------------------

test("a blank name is refused and a normal one is not", () => {
  assert.ok(validateTagName("   "));
  assert.equal(validateTagName("Robotics"), null);
});

test("a name is refused past the length a chip can hold", () => {
  assert.equal(validateTagName("x".repeat(MAX_TAG_NAME_LENGTH)), null);
  assert.ok(validateTagName("x".repeat(MAX_TAG_NAME_LENGTH + 1)));
  // Measured after tidying, so trailing space alone cannot push it over.
  assert.equal(validateTagName(`${"x".repeat(MAX_TAG_NAME_LENGTH)}   `), null);
});

test("names typed together that mean one tag collapse before the write", () => {
  // Without this the unique index would reject the save rather than the app
  // quietly doing what the reader meant.
  assert.deepEqual(dedupeTagNames(["Robotics", "robotics", "Politics"]), [
    "robotics",
    "politics",
  ]);
  assert.deepEqual(dedupeTagNames(["  ", "PhD"]), ["phd"]);
});

test("a name is lowercased on its way to the write, not merely compared", () => {
  // The write is where this has to be true: a name that reached the database
  // with its original case would be a tag the pickers then show in that case.
  assert.deepEqual(dedupeTagNames(["Opportunity   B"]), ["opportunity b"]);
});

// --- the order tags are offered in ---------------------------------------

test("most recently used comes first", () => {
  const sorted = sortTagsByRecency([
    { id: "a", name: "Old", lastUsedAt: 100, createdAt: 1 },
    { id: "b", name: "Fresh", lastUsedAt: 300, createdAt: 1 },
    { id: "c", name: "Middle", lastUsedAt: 200, createdAt: 1 },
  ]);
  assert.deepEqual(sorted.map((t) => t.name), ["Fresh", "Middle", "Old"]);
});

test("a tag made but never used sits below used ones, newest of them first", () => {
  // The case the second sort key exists for: a tag created seconds ago is the
  // one about to be reached for, and has no use to be ordered by.
  const sorted = sortTagsByRecency([
    { id: "a", name: "Used", lastUsedAt: 50, createdAt: 1 },
    { id: "b", name: "MadeEarlier", lastUsedAt: null, createdAt: 10 },
    { id: "c", name: "MadeJustNow", lastUsedAt: null, createdAt: 20 },
  ]);
  assert.deepEqual(sorted.map((t) => t.name), [
    "Used",
    "MadeJustNow",
    "MadeEarlier",
  ]);
});

test("the order does not depend on what order the database returned", () => {
  const tags = [
    { id: "a", name: "Beta", lastUsedAt: 100, createdAt: 5 },
    { id: "b", name: "Alpha", lastUsedAt: 100, createdAt: 5 },
  ];
  assert.deepEqual(
    sortTagsByRecency(tags).map((t) => t.name),
    sortTagsByRecency([...tags].reverse()).map((t) => t.name),
  );
});

test("sorting does not mutate what it was given", () => {
  const tags = [
    { id: "a", name: "Old", lastUsedAt: 1, createdAt: 1 },
    { id: "b", name: "New", lastUsedAt: 2, createdAt: 1 },
  ];
  sortTagsByRecency(tags);
  assert.deepEqual(tags.map((t) => t.name), ["Old", "New"]);
});

// --- which chips the picker shows ----------------------------------------

const chips = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: `Tag ${i}` }));

test("a collapsed row shows the first eight and nothing more", () => {
  const visible = visibleTagChips(chips(12), new Set(), false);
  assert.equal(visible.length, VISIBLE_TAG_CHIPS);
  assert.equal(visible[0].id, "t0");
  assert.equal(visible.at(-1)?.id, "t7");
});

test("a shorter row is shown whole, with nothing to expand", () => {
  const tags = chips(3);
  assert.deepEqual(visibleTagChips(tags, new Set(), false), tags);
});

test("expanding shows every tag", () => {
  const tags = chips(12);
  assert.deepEqual(visibleTagChips(tags, new Set(), true), tags);
});

test("a selected tag stays visible however far down the row it sits", () => {
  // The case this rule exists for: pick something out of the expanded row,
  // collapse it, and the choice must still be on screen to be checked.
  const visible = visibleTagChips(chips(12), new Set(["t11"]), false);
  assert.ok(visible.some((t) => t.id === "t11"));
  // It keeps its sorted position rather than being pulled to the front.
  assert.equal(visible.at(-1)?.id, "t11");
});

test("a selected tag from the tail costs no unselected one its place", () => {
  const visible = visibleTagChips(chips(12), new Set(["t11"]), false);
  assert.equal(visible.length, VISIBLE_TAG_CHIPS + 1);
  for (let i = 0; i < VISIBLE_TAG_CHIPS; i++) {
    assert.ok(visible.some((t) => t.id === `t${i}`));
  }
});

test("selecting tags already on screen does not lengthen the row", () => {
  const visible = visibleTagChips(chips(12), new Set(["t0", "t3"]), false);
  assert.equal(visible.length, VISIBLE_TAG_CHIPS);
});

// --- a filter narrowed by a tag that is not on offer ----------------------

const option = (id: string, extra: Partial<TagOption> = {}): TagOption => ({
  id,
  name: id,
  lastUsedAt: null,
  createdAt: 0,
  ...extra,
});

test("a tag already filtered by is added when it is not on offer", () => {
  // Archived while a filter on it was open. Leaving it out would show a
  // narrowed page with no chip explaining why, and no way to widen it again.
  const merged = mergeSelectedTags(
    [option("a"), option("b")],
    [option("archived", { archived: true })],
  );
  assert.deepEqual(merged.map((t) => t.id), ["a", "b", "archived"]);
  assert.equal(merged.at(-1)?.archived, true);
});

test("a tag already on offer is not added twice", () => {
  const merged = mergeSelectedTags([option("a"), option("b")], [option("a")]);
  assert.deepEqual(merged.map((t) => t.id), ["a", "b"]);
});

test("nothing to add leaves the offered list exactly as it was", () => {
  const offered = [option("a")];
  assert.equal(mergeSelectedTags(offered, []), offered);
});

test("the offered order is not disturbed by what gets appended", () => {
  const merged = mergeSelectedTags(
    [option("a"), option("b"), option("c")],
    [option("z"), option("b")],
  );
  assert.deepEqual(merged.map((t) => t.id), ["a", "b", "c", "z"]);
});

// --- a name typed into the field but never added --------------------------

const pickable = (name: string, id = name): TagOption => ({
  id,
  name,
  lastUsedAt: null,
  createdAt: 0,
});

function commit(
  tags: TagOption[],
  selection: TagSelection,
  draft: string,
): TagSelection {
  const result = commitDraftTag(tags, selection, draft);
  assert.ok(result.ok, "expected the draft to be accepted");
  return result.selection;
}

test("a name left in the field becomes a new tag on the item", () => {
  // The whole point: saving must not throw away a name the reader can see
  // they typed just because they did not press Add.
  const next = commit([], EMPTY_TAG_SELECTION, "Robotics");
  assert.deepEqual(next.newTagNames, ["robotics"]);
  assert.deepEqual(next.tagIds, []);
});

test("a name that already names a tag selects it rather than making a second", () => {
  const next = commit([pickable("robotics", "t1")], EMPTY_TAG_SELECTION, "ROBOTICS");
  assert.deepEqual(next.tagIds, ["t1"]);
  assert.deepEqual(next.newTagNames, []);
});

test("a name matching an already-selected tag changes nothing", () => {
  const selection = { tagIds: ["t1"], newTagNames: [] };
  const next = commit([pickable("robotics", "t1")], selection, "robotics");
  assert.equal(next, selection);
});

test("a name already pending is not added twice", () => {
  const selection = { tagIds: [], newTagNames: ["robotics"] };
  const next = commit([], selection, "Robotics");
  assert.equal(next, selection);
});

test("an empty field leaves the selection alone", () => {
  // Saving flushes the field on every save, so an empty one must be a no-op
  // rather than a refusal about a blank tag name.
  const selection = { tagIds: ["t1"], newTagNames: ["phd"] };
  assert.equal(commit([], selection, ""), selection);
  assert.equal(commit([], selection, "   "), selection);
});

test("a name too long to be a tag is refused, not silently dropped", () => {
  // Refused rather than dropped because the save that flushed it has to be
  // able to stop and say so: a tag quietly vanishing on save is the failure
  // this whole rule exists to prevent.
  const result = commitDraftTag([], EMPTY_TAG_SELECTION, "x".repeat(MAX_TAG_NAME_LENGTH + 1));
  assert.equal(result.ok, false);
  assert.ok(!result.ok && result.error);
});

test("committing a draft does not mutate the selection it was given", () => {
  const selection: TagSelection = { tagIds: [], newTagNames: [] };
  commit([], selection, "robotics");
  assert.deepEqual(selection, { tagIds: [], newTagNames: [] });
});
