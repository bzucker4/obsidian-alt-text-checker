# Alt Text Checker

Alt text is the short description of an image that screen readers read aloud, that shows when an image fails to load, and that search engines and AI tools read in place of the picture. In Obsidian most images end up with none: `![[Pasted image 20240102101112.png]]` has no alt text at all, so Obsidian falls back to the file name. That matters as soon as your notes leave your own screen, on Obsidian Publish, a digital garden, a blog export or a shared vault.

This plugin finds the images in your notes that have no alt text, or alt text that says nothing, and lets you write a description once and save it into every place the image is used.

## Features

- **Finds every embedded image:** `![[image.png]]`, `![alt](path)`, web images, and HTML `<img>` tags. Images in code blocks, inline code, `%% comments %%` and `<!-- HTML comments -->` are left out.
- **Sorts the problems:**
  - No alt text.
  - The file name as alt text, such as `cat-photo` for `cat-photo.png`.
  - Generic alt text: words like "image" or "screenshot", camera and paste names like `IMG_1234` or `Pasted image 20240102`, or only numbers.
  - Long alt text, over 250 characters by default.
- **One image, one description:** an image used in five notes is listed once. Write the alt text, press Enter or **Save in all 5 uses**, and it is written into each of them.
- **Keeps your embeds intact:** sizes stay (`![[cat.png|A cat|300]]`, `![A cat|300](cat.png)`), titles and other HTML attributes stay, and embeds inside tables keep their `\|` escapes. Characters that would break an embed, such as `|` or `]]`, are cleaned out.
- **Safe saving:** each note is read again just before saving. A use you fixed by hand since the check is left alone, and the report tells you so.
- **Decorative images:** mark dividers, icons and other images that need no description as decorative, and they are not listed again. An HTML image with `alt=""` already counts as decorative.
- **Status bar count:** shows how many images in the current note need alt text. Click it to open the report for that note. You can turn it off.
- **Previews:** images in your vault are shown next to each row so you can describe them without leaving the report.

## Usage

- **Alt Text Checker: Check alt text in all notes**, from the command palette or the ribbon icon.
- **Alt Text Checker: Check alt text in the current note**, or click the count in the status bar.

For each image you can open the notes that use it, type a description and save it, or mark the image as decorative.

### Writing good alt text

Describe what the image shows and why it is in the note, in a sentence or less. "Bar chart: sales doubled from March to June" says more than "chart". You don't need to start with "Image of".

## Settings

- **Flag file names and generic words:** on by default. Turn it off to list only images with no alt text.
- **Longest alt text allowed:** in characters. Default 250, 0 turns it off.
- **Include web images:** on by default.
- **Folders to skip:** such as your templates folder.
- **Show previews of web images:** off by default, so a check never downloads anything.
- **Show count in the status bar:** on by default. Desktop only.
- **Marked as decorative:** see how many images are marked, and forget them.

## Privacy and network use

This plugin makes no network requests unless you turn on **Show previews of web images**. Then the report loads each web image from its site to show it, the same as reading view does. There is no telemetry, and your notes are never uploaded. Notes are changed only when you click **Save**.

## Installation

### Manual

Copy `main.js`, `manifest.json` and `styles.css` into `<your vault>/.obsidian/plugins/alt-text-checker/`, then enable the plugin in Settings → Community plugins.

### Development

```bash
npm install
npm test        # unit tests for finding images, judging alt text, grouping uses and saving
npm run lint    # ESLint with eslint-plugin-obsidianmd
npm run build   # type-check and build main.js
```

## Releases

Publishing a GitHub release tagged with the version in `manifest.json` (for example `1.0.0`) runs the Release workflow. It lints, tests and builds the plugin, attests build provenance for `main.js`, and attaches `main.js`, `manifest.json` and `styles.css` to the release. A draft release gets no files until it is published.

## Support

If this plugin saves you time, you can [sponsor me on GitHub](https://github.com/sponsors/bzucker4).

## License

0BSD
