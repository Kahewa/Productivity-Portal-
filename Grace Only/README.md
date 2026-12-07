<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/e5a863f2-2ab1-4d12-8e49-2172708de6ad

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. To enable Firebase cloud sync, set the `VITE_FIREBASE_*` values shown in [.env.example](.env.example) in `.env.local`. These are Firebase web app configuration values; cloud sync stays disabled when the required Firebase values are absent.
4. Run the app:
   `npm run dev`

## Deploying to Vercel

Set the Firebase `VITE_FIREBASE_*` values from [.env.example](.env.example) as Vercel environment variables for the deployment environment. Vite embeds these values in the client bundle, so enforce data access with appropriate Firestore Security Rules; do not put private credentials in `VITE_*` variables.

## Connect Google Calendar and Outlook

Calendar has two Google account slots and one Outlook slot. A single OAuth application ID covers both Google slots. Each button syncs the account's primary calendar into this browser, starting on the local date of its first sync and looking ahead one year from each refresh. Imported events are read-only here.

### Google

1. In [Google Cloud Console](https://console.cloud.google.com/), enable the **Google Calendar API** in your project.
2. Configure the OAuth consent screen. For an external app in testing, add both Google accounts as test users.
3. Create an OAuth client of type **Web application**. Add `https://graceonly.vercel.app` as an authorized JavaScript origin. Add `http://localhost:3000` for local development.
4. Set `VITE_GOOGLE_CALENDAR_CLIENT_ID` to the OAuth client ID.

### Outlook

1. In [Microsoft Entra](https://entra.microsoft.com/), create an **App registration**. To support personal and work accounts, select **Accounts in any organizational directory and personal Microsoft accounts**.
2. In **Authentication**, add a **Single-page application** platform. Add `https://graceonly.vercel.app/outlook-calendar-callback.html` as a redirect URI. For local development, also add `http://localhost:3000/outlook-calendar-callback.html`.
3. In **API permissions**, add the Microsoft Graph **delegated** permission `Calendars.ReadBasic`.
4. Set `VITE_OUTLOOK_CALENDAR_CLIENT_ID` to the **Application (client) ID**.

Put the two values in Vercel's environment variables and redeploy. For local development, put them in `.env.local` and restart Vite. These are public client IDs. The app uses no client secrets. In Calendar, click each sync button and select its account. Imported event names and times are stored in this browser's site data. Access tokens are used for the current sync only.
