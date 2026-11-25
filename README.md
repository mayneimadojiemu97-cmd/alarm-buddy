# Alarm Buddy

A personal, voice-powered reminder assistant for people with demanding schedules.

Tell Alarm Buddy what you need to do, in your own words, and it turns that into an organised reminder, then rings, speaks and nudges you when it's time. It's meant to feel like talking to a personal assistant, not filling in a to-do list.

> **Status:** working MVP. A static web app with no backend. Tasks are stored on the device.

---

## MVP features

### Talk or type
- Large microphone button using the browser's speech recognition (Chrome, Edge and Safari where supported).
- Text box for typing instead, plus example phrases to get started.
- Live transcript while you speak; listening stops on its own after a short pause.
- If the microphone is unsupported or blocked, the mic is disabled with a clear message and typing still works.

### Smart understanding (Gemini AI)
Alarm Buddy understands what you *mean*, not just the words you said. A small server function (`api/understand.js`) sends your request to Google Gemini, which:
- removes filler and meta words ("um", "I want you to remind me", "don't forget") and writes a clean task title ("Wash your wigs", "Wake up", "Meeting with Ada"),
- works out the date, time and repeat from context ("wake me up at 6" means 6 AM; "by 9:41 p.m." means 21:41),
- **asks a follow-up question** when you don't say when ("When should I remind you to take the goats outside?"), with quick-reply time chips,
- answers simple questions about your schedule.

The API key stays on the server. If the AI isn't set up or can't be reached, the app falls back to its built-in parser automatically.

**Setup:** get a free API key at [aistudio.google.com](https://aistudio.google.com/apikey), then in Vercel open **Project → Settings → Environment Variables**, add `GEMINI_API_KEY` with your key, and redeploy. Optionally set `GEMINI_MODEL` to pin a specific model. **Settings → Smart understanding** in the app shows whether it's on.

### Built-in parser (fallback)
Without the AI, plain sentences still become a task with a **title, date, time and repeat rule**:

| You say | Alarm Buddy creates |
| --- | --- |
| "Remind me to take my supplements every morning at 8" | *Take your supplements*, every day, 8:00 AM |
| "I need to work on my scholarship application on Saturday at 10 am" | *Work on your scholarship application*, this Saturday, 10:00 AM |
| "Remind me to exercise every Monday, Wednesday and Friday at 6 pm" | *Exercise*, every Mon/Wed/Fri, 6:00 PM |
| "Call Mum tomorrow at 7 pm" | *Call Mum*, tomorrow, 7:00 PM |
| "Stretch in 10 minutes" | *Stretch*, 10 minutes from now |

It understands every day, weekdays, weekends, named days, today, tonight, tomorrow, "in X minutes/hours", calendar dates ("1st of December"), noon, morning/afternoon/evening, and 12- or 24-hour times. It turns "my" into "your" and keeps names capitalised. When no time is given it picks a sensible one and says so.

Alarm Buddy reads the details back out loud ("Okay! I'll remind you to…") and shows **Edit** and **Undo** straight away.

### Task organisation
- **Today**: today's tasks laid out by time, with *Next up*, *Due now*, *Snoozed*, *Overdue* and *Missed* states.
- **Upcoming**: the next occurrence of each reminder.
- **Completed**: a history of finished tasks, with Undo.
- Mark done, edit (title, date, time, repeat, specific weekdays), or delete with Undo.
- Comes with realistic sample tasks, which you can clear with one tap.

### Voice reminders
When a task is due, Alarm Buddy:
- shows a full-screen reminder card,
- plays a soft chime,
- **speaks the reminder** using the browser's text-to-speech ("Hey! It's time to take your supplements."),
- offers **Mark as done**, **Snooze**, **Dismiss** and **Stop reminding me today**.

**Reminder persistence** (Settings):
- Keep reminding me if I dismiss without finishing: on or off.
- Ask again after 2, 5, 10, 15 or 30 minutes.
- Stop after 1, 3 or 5 more tries, or never until it's done.
- Snooze length of 5, 10, 15 or 30 minutes.
- Voice and chime on or off, plus a voice test.

Unanswered reminders dismiss themselves after 90 seconds and follow the persistence rules.

### Calendar export (alerts when the app is closed)
- Every task has a **calendar button**:
  - **Apple Calendar** adds an `.ics` event with its repeat rule (RRULE) and an alert at the exact time.
  - **Google Calendar** opens a pre-filled event, including the repeat rule and your time zone.
- **Settings → Add all** exports every open reminder at once.

Your phone's calendar then alerts you even when Alarm Buddy is closed or you're offline.

### Installable app (PWA)
- Web app manifest, app icons and an Apple touch icon, so it can be added to the iPhone or Android Home Screen and opens full screen.
- A service worker caches the app so it opens without a connection.
- iPhone users get a one-time "Add to Home Screen" hint in Safari.

### Light, dark and auto themes
A theme switch in the header: Light, Dark, or Auto (follows your device). Your choice is remembered.

### Design
Soft and premium: a living animated orb as the microphone (it breathes, ripples while listening, swirls while thinking and pulses while speaking), a chat-style conversation, frosted-glass cards over a lavender glow, an **Up next** card with a countdown, a **timeline** for today with a "Now" line, and upcoming reminders grouped by day. Friendly and calm: lavender accent (`#8B5CF6`), white and soft neutral surfaces, rounded cards, subtle shadows, gentle breathing and pulsing animation on the microphone, Plus Jakarta Sans. Responsive from phones to desktop, with light and dark mode, and reduced motion respected.

---

## Known limitations (honest by design)

- **Alarm Buddy's own ring and voice only work while the app is open on screen.** Browsers pause web pages in the background, and iOS suspends Home Screen web apps. Use the calendar export for alerts while it's closed.
- **No push notifications yet**, as that needs a backend (see Roadmap).
- **Tasks live on one device and one browser** (`localStorage`). On iPhone, the Home Screen app and Safari keep separate storage.
- **Calendar events are copies.** Editing a task later doesn't update the calendar event.
- **Speech recognition** depends on the browser. Firefox doesn't support it, and on iPhone the keyboard's dictation key is a reliable fallback.
- Browsers only allow speech after you've tapped the page once; the app shows a prompt until you do.

---

## Project structure

```
alarm-buddy/
├── index.html             # The whole app: markup, styles and logic (no build step)
├── api/
│   └── understand.js      # Serverless function: Gemini-powered language understanding
├── manifest.webmanifest   # PWA manifest (name, colours, icons, standalone display)
├── sw.js                  # Service worker: offline app shell + font caching
├── icons/
│   ├── icon-192.png
│   ├── icon-512.png
│   ├── icon-maskable-512.png
│   └── apple-touch-icon.png
├── vercel.json            # Static hosting headers (fresh service worker and manifest)
└── README.md
```

Inside `index.html` the script is organised into clear sections: natural-language parser, state and storage, rendering, task actions, edit sheet, settings, sound (speech synthesis and chime), reminders engine, calendar export, voice input, and boot.

**Tech:** plain HTML, CSS and JavaScript with no framework or dependencies, plus one Node serverless function on Vercel that calls the Gemini REST API. It uses the Web Speech API (`SpeechRecognition`, `speechSynthesis`), Web Audio, `localStorage`, Service Worker and Cache API, and the iCalendar (RFC 5545) format.

When opened inside Claude as an artifact, the app can also use Claude's dictation, voice and language understanding as fallbacks. These are optional and ignored everywhere else.

---

## Run locally

No install needed. Serve the folder over HTTP; the service worker needs `http://localhost` or HTTPS, not `file://`:

```bash
# Python
python3 -m http.server 8080
# or Node
npx serve .
```

Then open http://localhost:8080. The AI endpoint only runs on Vercel (or with `vercel dev`); locally the app uses its built-in parser.

## Deploy on Vercel

1. In Vercel, go to **Add New → Project** and import this repository.
2. **Framework Preset:** Other. Leave the Build Command and Output Directory empty, and keep the Root Directory as `./`.
3. Under **Environment Variables**, add `GEMINI_API_KEY` (optional, but needed for smart understanding).
4. Click **Deploy**.

Every push to `main` redeploys automatically. On iPhone, open the deployed link in Safari, then tap **Share → Add to Home Screen**.

---

## Roadmap

- [ ] **Push notifications** while the app is closed: move tasks to a database (e.g. Supabase), send Web Push on a per-minute schedule, and add Done/Snooze actions from the notification. iOS needs the app installed to the Home Screen (iOS 16.4+).
- [ ] Sync tasks across devices.
- [ ] Live calendar subscription (a feed that updates when tasks change) instead of one-time exports.
- [ ] Several reminders in one sentence ("…and also…").
- [ ] Edit or cancel reminders by voice ("move my gym to 7").
