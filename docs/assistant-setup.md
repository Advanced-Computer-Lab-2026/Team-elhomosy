# Hey Slotify: assistant setup

The AI assistant uses the Google Gemini API, called only from the backend. The browser never sees the key.

## 1. Get the key
- The team's key is shared privately by the assistant owner.
- Never paste it into a group chat, an AI chat, a screenshot, a commit or any file except your own `backend/.env`.
- If the key leaks, create a new one in Google AI Studio (aistudio.google.com/apikey), share it privately, then delete the old one.

## 2. Add it to your machine
1. Open `backend/.env` yourself (it is ignored by git).
2. Add the line `GEMINI_API_KEY=<the key>` and the other assistant settings listed in `backend/.env.example`.
3. Save and restart the backend.

## 3. Install the SDK
After pulling `main`, run `npm install --prefix backend` so you get `@google/genai`.

## Notes
- Without a key the app still starts; the assistant just says it isn't set up yet.
- The free tier has request limits per minute and per day, so avoid running the same test over and over.
