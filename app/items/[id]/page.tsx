import { ReaderScreen } from "./reader-screen";

// Deliberately empty of anything belonging to an account.
//
// Until now this page fetched the item and rendered it on the server, which
// meant the HTML for /items/<id> was one reader's article. A service worker
// cache is keyed by URL and nothing else, so caching that HTML — which is
// what PR 5 needs to do to make an item readable offline — would have served
// one account's reading to whoever opened the browser next.
//
// So the page is now the same for everybody: an id, and a client component
// that fetches what belongs to that id and renders it. What the reader
// recognises as theirs comes out of their own local store and a payload they
// are authorised for, neither of which a shared cache ever sees.
//
// The cost is that the article is no longer server-rendered. loading.tsx
// still sends the shell early, and ReaderScreen paints from the local copy on
// the frame it mounts, so an article opened before appears without a round
// trip — faster than it used to be, rather than slower.
export default async function ItemPage(props: PageProps<"/items/[id]">) {
  const { id } = await props.params;
  return <ReaderScreen itemId={id} />;
}
