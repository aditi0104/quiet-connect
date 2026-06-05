# Quiet Connect

A small summit networking tracker for introverts. It captures who you met, their LinkedIn, where you met them, what you talked about, and a follow-up nudge.

## Features

- Add, edit, and delete summit contacts.
- Save LinkedIn, company or role, location tag, conversation note, follow-up idea, and priority.
- Scan a LinkedIn QR code with the camera and save the detected profile URL.
- Record a short voice note and transcribe it into the conversation field with OpenAI transcription.
- Summarize rough conversation notes into an AI memory brief with topics, personal details, follow-up, and priority.
- Infer smart tags, follow-up priority, and a suggested where-met tag from conversation notes.
- Generate and copy a tailored AI follow-up message from each saved contact card.
- Search and filter by where you met someone.
- Export saved contacts as CSV.
- Stores data locally in the browser with `localStorage`.

## Run With AI Transcription

Set your OpenAI API key, then start the local Node server:

```powershell
$env:OPENAI_API_KEY="your_api_key_here"
node server.js
```

Then visit:

```text
http://localhost:5173
```

Chrome and Edge usually work best for recording. The microphone prompt is handled by the browser.

LinkedIn QR scanning uses the browser camera and a local ZXing QR scanner fallback. Chrome or Edge on `localhost` works best.

The browser records audio locally and sends it to this local server. The server calls OpenAI transcription using `gpt-4o-mini-transcribe`, so your API key stays out of frontend JavaScript.

The `AI summarize` button sends the conversation note to the same local server and returns a structured memory brief. It fills the follow-up, priority, smart tags, and suggested where-met tag for review before saving.

The `AI follow-up` button on each saved contact generates a short LinkedIn-style message and copies it to your clipboard. If AI is unavailable, the app copies a basic local fallback message.
