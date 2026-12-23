# Smart Shop Assistant

AI-powered inventory management for Indian kirana stores.

## Features

- UPI audio transcription and payment amount detection
- AI product recognition from shelf photos
- English, Hindi, and Kannada support
- Sales, inventory, expiry, and restocking insights
- Shop accounts with data isolated per user and synced through Supabase
- Gemini-backed chat, image analysis, and audio transcription

## Local development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and set the Supabase URL, Supabase anon key, and Gemini API key.
3. In the Supabase SQL Editor, run [`supabase/schema.sql`](./supabase/schema.sql).
4. Start the app:
   ```bash
   npm start
   ```

`npm run web` starts Expo's web development server. To exercise the Vercel API functions locally, install the Vercel CLI and run `npx vercel dev` instead.

## Deploy to Vercel

1. Create a Supabase project and run [`supabase/schema.sql`](./supabase/schema.sql) in its SQL Editor.
2. In Supabase Auth settings, configure the production Site URL and allowed redirect URLs for your Vercel domain. Configure a production email provider before opening account creation publicly.
3. Create a Gemini API key. Check Google's current model availability, free-tier limits, and terms for your region; those may change.
4. Import this repository into Vercel. The included [`vercel.json`](./vercel.json) builds the Expo web app and deploys the Gemini API functions.
5. Add these Vercel environment variables and redeploy:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY` (server-only; do not add the `EXPO_PUBLIC_` prefix)
   - `GEMINI_MODEL` (optional; defaults to `gemini-3.5-flash-lite`)

The Gemini endpoints require a valid Supabase account and enforce a limit of 20 AI requests per account per UTC day. The Gemini key is only read by server functions. Supabase row-level security restricts shop data to its owner. The Supabase anon key is public by design; never use a Supabase service-role key in the app.

Shop data is synced from the web app to Supabase. Existing data saved by older app versions on a device is not automatically imported into a new account. Local file/blob references for product photos are not synced as durable assets; photos are sent to Gemini only when the user runs shelf analysis. Each authenticated account may use the live Gemini voice-recording check once. This limit is enforced by the Supabase `consume_live_voice_trial()` function and is not reset by clearing shop data or signing out. Background UPI detection is native-only; the web app supports user-started audio recording over HTTPS where the browser allows microphone access. Add a privacy policy before public launch and disclose that relevant shop details, images, and audio are sent to Gemini when a user invokes AI features.

## Tech stack

- React Native with Expo and TypeScript
- Supabase Auth and Postgres
- Gemini API
- Zustand

## Demo

The app includes sample data and demo modes to showcase features without requiring real products or payments.

## License

MIT
