import type { MetadataRoute } from "next";

// Colours are the light-theme --background and --foreground from globals.css.
// background_color is what the OS paints behind the splash screen before the
// first frame renders, so a mismatch here shows as a flash on launch.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Perishing Reads",
    short_name: "Perishing",
    description:
      "A quiet, central place for everything you've read and highlighted.",
    start_url: "/",
    display: "standalone",
    background_color: "#faf9f5",
    theme_color: "#faf9f5",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
