# Move Them, Adam.

Tongue-in-cheek Bitcoin parody site at [https://movethemadam.com](https://movethemadam.com).

## Development

1. Copy `.env.example` to `.env.local` and fill in server-side values.
2. Install dependencies with `npm install`.
3. Start the app with `npm run dev`.

Redis credentials must stay server-side. Never expose `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN` to the browser.
