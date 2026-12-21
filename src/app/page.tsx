import { DonationBar } from "@/components/donation-bar";
import { HomeExperience } from "@/components/home-experience";
import { getActivityChannel } from "@/lib/namespace";
import { PRODUCTION_SITE_URL, SITE_TITLE } from "@/lib/site";

const TWEET_URL = "https://x.com/adam3us/status/2134715423438331926";
const SHARE_URL = `https://x.com/intent/tweet?${new URLSearchParams({
  text: `${SITE_TITLE} We know it's you.`,
  url: PRODUCTION_SITE_URL,
}).toString()}`;

function XLogo() {
  return (
    <svg
      className="share-button-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.835L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117z"
      />
    </svg>
  );
}

export default function Home() {
  return (
    <div className="home-shell">
      <DonationBar />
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
        <a
          className="share-button"
          href={SHARE_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          <XLogo />
          Share the movement
        </a>
      </footer>
    </div>
  );
}
