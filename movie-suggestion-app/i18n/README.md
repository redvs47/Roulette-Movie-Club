# Spanish

`es.json` holds every piece of Spanish in Reel Society, for the website and the phone app.

- `strings`: English text on the left, Spanish on the right. Text is matched after trimming spaces.
- `patterns`: sentences with a name, a title or a number in them. `{1}`, `{2}` stand for those parts,
  and the most specific sentence wins. A part that is itself a known word (like a watch mode) is translated too.

English stays the source text in the screens. The website swaps text on the page as it appears
(`frontend/src/lib/i18n.js`); the phone app sends every `Text` through `tr()` (`mobile/lib/i18n/`).
Movie details come from TMDB in Spanish where TMDB has them.

After editing `es.json`, run `./sync.sh` to copy it into both apps.
New English text that has no entry yet simply shows in English.
