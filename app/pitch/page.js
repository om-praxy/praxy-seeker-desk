import Deck from "./deck";

const title = "Praxy Seeker Desk · the pitch";
const description = "Fourteen slides: who we heard, the job we did by hand, the options we weighed, how the agent was built, how it writes and how it was tested, what happened on launch day, how the team runs it from their AI app, and what we learn next.";
const images = [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: "Praxy Seeker Desk: a public job-hunt post in, a helpful reply out in 20 seconds." }];
// Page-level openGraph/twitter replace the root's, file-based image included, so the image is named again here.
export const metadata = { title, description, openGraph: { title, description, url: "/pitch", images }, twitter: { card: "summary_large_image", title, description, images } };

export default function Pitch() {
  return <Deck />;
}
