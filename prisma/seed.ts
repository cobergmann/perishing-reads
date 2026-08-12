import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const existing = await prisma.item.count();
  if (existing > 0) {
    console.log("Items already exist, skipping seed.");
    return;
  }

  const author = await prisma.author.create({ data: { name: "Perishing Reads" } });

  const content = [
    "A commonplace book is a strange kind of promise: that a thought worth having once is worth being able to find again. Kindle understood half of that problem. Every highlight you made lived in one place, stripped of the noise of the page around it, waiting to be reread.",
    "What it never solved was the other half — that reading did not stay on one device. It spread out across a Kindle, a browser full of open tabs, a phone full of screenshots of things people said online. The highlights scattered with it.",
    "The point of bringing reading into one place is not the reading itself. Reading on paper, on a screen, on a Kindle — that part was never broken. It is the after: the sentence you wanted to keep, and the note you wanted to leave next to it, so that six months later you remember not just what was said, but why it mattered to you.",
  ].join("\n\n");

  const item = await prisma.item.create({
    data: {
      title: "Why centralize your highlights",
      source: "ARTICLE",
      content,
      authors: { connect: { id: author.id } },
    },
  });

  const firstParaEnd = content.indexOf("\n\n");
  const secondParaStart = firstParaEnd + 2;
  const secondPara = content.slice(
    secondParaStart,
    content.indexOf("\n\n", secondParaStart),
  );
  const noteworthy = "a thought worth having once is worth being able to find again";
  const noteworthyStart = content.indexOf(noteworthy);

  await prisma.highlight.createMany({
    data: [
      {
        itemId: item.id,
        text: noteworthy,
        startOffset: noteworthyStart,
        endOffset: noteworthyStart + noteworthy.length,
        note: "This is the whole thesis, really.",
      },
      {
        itemId: item.id,
        text: secondPara,
        startOffset: secondParaStart,
        endOffset: secondParaStart + secondPara.length,
        note: null,
      },
    ],
  });

  console.log(`Seeded item "${item.title}" with 2 highlights.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
