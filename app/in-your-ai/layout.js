const title = "Seeker Desk in your AI app · MCP";
const description = "Add Praxy Seeker Desk to Claude, ChatGPT, Codex, Cursor or VS Code: find job-seeker posts and draft replies a person approves.";
const images = [{ url: "/opengraph-image.png", width: 1200, height: 630 }];
export const metadata = { title, description, openGraph: { title, description, url: "/in-your-ai", images }, twitter: { card: "summary_large_image", title, description, images } };
export default function Layout({ children }) { return children; }
