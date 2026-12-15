import { Outfit } from "next/font/google";
import "./globals.css";

const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], weight: ["400", "500", "600", "700"] });

const description = "A GTM agent that turns a public job-seeker post into a fit score, 3 real matched jobs, a helpful reply and a follow-up DM, with a person approving every draft.";
export const metadata = {
  metadataBase: new URL("https://praxy-seeker-agent.vercel.app"),
  title: "Praxy Seeker Desk",
  applicationName: "Praxy Seeker Desk",
  description,
  openGraph: { type: "website", siteName: "Praxy Seeker Desk", title: "Praxy Seeker Desk", description, locale: "en_IN" },
  twitter: { card: "summary_large_image", title: "Praxy Seeker Desk", description },
  appleWebApp: { title: "Seeker Desk", statusBarStyle: "default" },
};
export const viewport = { themeColor: "#1d4fd8" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${outfit.variable} antialiased`}>
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
