# Deliverables, publish copy, upload

Produce these without being asked: the mp4 (plus the
no-music copy), the `.srt`, `transcript.md`, the thumbnail, and `publish.md` with the copy below.

When the user follows along from a phone, also send a copy made with `dv phone` (under 28 MB). It is for
watching, not for uploading.

## Thumbnail (`comp/thumb.html` → `dv thumb`)

- 1280×720, under 2 MB (the .jpg).
- If the hook is two numbers, the thumbnail can be those two numbers side by side over their two shots,
  with one short question under them.
- 3–5 words of big type (90+ px at 1280 wide) readable on a phone. Use the hook, not the product
  description.
- One strong product picture: a real frame of the footage (`dv thumb --shot main:12.4`). Never
  mock UI.
- The brand mark, in the same palette and fonts as the video.
- Make 2–3 variants as extra pages (`comp/thumb-b.html`, then `dv thumb comp/thumb-b.html`). Look
  at each with Read and recommend one.

## YouTube

- **Title** (≤ 70 characters): `<Product>: <what it does in plain words> | <Hackathon> demo`, or
  a sharper hook.
- **Description:** start with one sentence of what it is and who it's for. Then:
  - Links: live app, repo, Devpost.
  - Chapters: `0:00 Hook`, `0:12 The problem`, … They must start at 0:00, have three or more
    entries, and each must be 10 s or longer. Take them from timeline scene starts.
  - "Built with": the stack and sponsor tech.
  - A disclosure line: "Narration is an AI voice (Kokoro TTS); music was generated for this video."
- **Tags:** product name, hackathon name, the 5–8 most relevant tech terms.
- **Captions:** upload `out/<name>.srt` as English subtitles.
- **Visibility:** Public, unless the rules say Unlisted is accepted. Devpost judges must be able to
  play it while signed out, so open the link in a private window to check.

## Devpost or other submission form

- Video URL: swap it in only after the new upload plays. Keep the old video until judging ends.
- The image gallery (if asked) uses 3:2 cards built from real frames, one claim per card, in the
  same palette. 3000×2000 is a good size.
- README: add the video link near the top. Ask before committing.

## publish.md (fill the template in the project's video folder)

- Title, description, chapters, tags.
- Upload steps written for the user, in their language, as a checklist.
- What the user still needs to do or decide: listen to the voice and music, and pick a thumbnail.

## Final report to the user (in their language)

1. Paths: the mp4 (and no-music copy), srt, transcript, thumbnail, publish.md.
2. Facts: length vs. the limit, resolution/fps, loudness (LUFS, true peak), file size.
3. What changed since the last version, if any.
4. What needs their ears or eyes: pronunciation of names, music level, any moment that felt
   rushed.
5. Next step: upload Public, then swap the link in Devpost/README. Don't do the swap yourself.
