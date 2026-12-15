export default function manifest() {
  return {
    name: "Praxy Seeker Desk",
    short_name: "Seeker Desk",
    description: "Public job-hunt post in, a helpful reply out. A person approves every draft.",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f8ff",
    theme_color: "#1d4fd8",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
