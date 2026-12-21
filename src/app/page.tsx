import { HomeExperience } from "@/components/home-experience";
import { getActivityChannel } from "@/lib/namespace";

const TWEET_URL = "https://x.com/adam3us/status/2134715423438331926";

export default function Home() {
  return (
    <div className="home-shell">
      <main className="home-main">
        <h1 className="home-heading">
          Move them, Adam<span className="text-bitcoin">.</span>
        </h1>
        <p className="home-subtitle">We know it&apos;s you.</p>
        <HomeExperience activityChannel={getActivityChannel()} />
      </main>

      <footer className="home-footer">
        <p>
          Inspired by a{" "}
          <a href={TWEET_URL} target="_blank" rel="noopener noreferrer">
            suspiciously specific tweet
          </a>
          .
        </p>
        <p>This is a parody. Probably.</p>
      </footer>
    </div>
  );
}
