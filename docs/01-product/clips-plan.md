# Clips: short video clips with sound for Chat and Meetings

Status: plan only, nothing built.

## What it is

A shared library of very short video clips (MP4 with sound, 10 seconds at most), like GIFs with sound. Send one in chat and it plays once by itself for everyone who has the conversation open. In a meeting the same clip plays like a soundboard button, with a small floating video for everyone.

First clip: "I will be back" (a system clip, uploaded by you).

## How people use it

- **Chat:** the GIF button in the message box opens the **Clips** picker: a grid of poster pictures with titles, a search box and two tabs, **All** and **Mine**. Hover or long-press shows a short preview. Click sends it as a message.
- **In the chat log:** a received clip plays **once, with sound, when it arrives live** (not looped). It then rests on its poster with a Replay button. Old clips in the history show their poster and a Play button (they never start by themselves while you scroll).
- **Meetings:** the Soundboard panel gets a **Clips** section (same grid, smaller). Pressing one plays it for everyone in the room: the **sound always plays**, and a small floating video appears in the corner of each person's meeting window for the length of the clip, then closes by itself. Your "Clear Clutter" switch silences clips for you, as it does for sounds today.
- **Upload:** in the picker, "Upload clip". Choose the MP4, type a **title**, choose **Public** (default) or **Private**. A bar shows "42 MB of 100 MB used".
- **Manage:** you can rename, change Public or Private, and delete your own clips.

## Meetings: how the video is shown (the proposal)

Video is possible and cheap. Nothing is streamed through the call. The meeting server only tells everyone "play clip X" (as it does for built-in sounds today). Each person's browser then downloads the small MP4 itself (a few hundred KB, cached after the first time) and plays it in a floating player.
- Sound plays on every device, even for people who have the meeting window minimised (the sound path is the same as today).
- The floating video is skipped (sound only) when the tab is hidden, when "Clear Clutter" is on, or when the person turned clip video off in Settings.
- One clip at a time per room, one clip per person every 3 seconds (the current soundboard limit), so nobody can flood the room.

## Rules

- **Format:** MP4 (H.264 video, AAC audio), 10 seconds or less, up to 15 MB per file. The browser checks the length and the format before upload (the server has only 10 ms per request, so it cannot inspect video; it checks the type and the size).
- **Storage limits:**
  - One person: up to **100 MB** of clips in total.
  - Everyone together: up to **1 GB**.
  - **System clips do not count** toward either limit and do not belong to anyone.
- **Public or Private:** Public (default) shows the clip in everyone's library. **Private** keeps it out of everyone else's library, so only you (and Superadmins in the manage view) can find and send it. A private clip that you send still plays for the people who receive it. (Reason: a clip is a file; whoever is in the conversation or the meeting when you send it has to be able to play it.)
- **Delete:** the owner deletes their own. **Superadmins** can delete any clip, and select many at once (a manage view with usage per person, a search, checkboxes and "Delete selected"). Deleting frees the storage at once. The record stays (soft delete, with who and when, in the audit log) but the video file is removed, because the 1 GB limit needs the space back. A deleted clip already sent in chat shows "This clip was removed."
- **System clips:** only Superadmins can add them (an "Add as system clip" switch in the upload form). Nobody can delete a system clip except Superadmins.
- **Chat rules apply:** a clip is a normal message (it can be edited out, deleted, searched by title and appears in exports).

## Where it lives

- **Database:** a `clips` table: id, title, owner (empty for system clips), visibility, video file, poster file, size in bytes, duration, created and deleted dates. Migration 0025. Indexes on visibility and owner for the library list.
- **Files:** two private R2 files per clip (the video and a small poster picture the browser makes from the first good frame at upload time). Served through the existing signed-URL route; any signed-in person can play a clip by its id (the id cannot be guessed), the library list is what Private controls.
- **API:** list (with search and tab), usage, upload ticket and confirm (the existing upload flow, with the 100 MB and 1 GB checks), update (title, visibility), delete one, delete many (Superadmin), play URL.
- **Chat:** a new media kind `clip` on a message (clip id, title, duration). Messages stay in the Durable Object as now.
- **Meeting server:** the existing `sound` event also accepts a clip id; same rate limit.
- **Demo mode:** works without a server using a tiny built-in demo clip.

## Autoplay rules (so it never annoys)

- Only for **live** messages in the conversation that is open and visible, and only once.
- The browser must allow sound. If it blocks it, the clip plays muted with a "Tap to hear" overlay.
- Settings, Appearance: "Play clips automatically" (on by default) and "Show clip video in meetings" (on by default).
- Reduced-motion users get the poster and a Play button instead of auto-play.
- A person who is in a meeting does not get auto-play from chat clips.

## Phases

| # | Phase | Work |
|---|---|---|
| 1 | Contract | types, validation, table and migration 0025, API client interface and demo seed |
| 2 | API | endpoints, quotas, delete one or many, audit, permission tests |
| 3 | Client | HTTP and mock implementations, tests |
| 4 | Library UI | picker, upload dialog (duration check, poster capture, title, visibility, usage bar), my clips, Superadmin manage view |
| 5 | Chat | clip message, autoplay once, replay, removed state, settings |
| 6 | Meetings | meeting server event, soundboard section, floating player |
| 7 | Verify and seed | browser checks (desktop, phone, three themes, sound), then add the "I will be back" system clip |

Phases 2, 3 and 4 run in parallel after phase 1. Phases 5 and 6 can then run in parallel.

## Seeding the first clip

The clip is on your computer (`Downloads\I will be back.mp4`, 375 KB). Once the feature is deployed, you upload it yourself from the Clips picker with "Add as system clip" on and the title you choose. If you prefer, I can put it in with a one-time script that makes the poster with ffmpeg and writes it to the live R2 bucket and database; I would ask before touching live data.

## Risks

1. **Sound in meetings** depends on the browser allowing playback. People are already in the call (they have interacted), so it works; the muted fallback exists for the rest.
2. **Duration and format are checked in the browser only.** A person could bypass that with a tool. The 15 MB file cap and the 100 MB and 1 GB limits keep the damage small; Superadmins can delete any clip.
3. **Copyright.** Clips from films or shows are other people's work. It is your internal tool; a Superadmin can remove anything.
4. **R2 cost.** 1 GB of clips is inside the free tier; plays are served from the cache after the first download.

## Open choices (my defaults in bold)

1. Meeting video: **floating video plus sound** vs sound only.
2. Private clips are **hidden from the library but playable when sent to you**, vs fully locked (then they could not be sent to anyone).
3. Max clip length **10 s**, file **15 MB**: adjust if you want.
4. System clips **do not count** toward the 1 GB (as you said).
5. Delete removes the video file at once and keeps the record: **yes**.
