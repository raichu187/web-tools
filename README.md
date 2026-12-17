# Web Tools

Free browser tools by [@raichu187](https://github.com/raichu187). Try the [live collection](https://raichu187-tools.vercel.app/).

## [Sizely](https://raichu187-tools.vercel.app/sizely/)

Fit a photo or video into an upload limit. Choose a file, enter the maximum size in KB, MB or GB, then preview and download the result. Sizely checks the actual byte count before offering the download.

- Images accept JPG, PNG and WebP. Videos accept MP4, MOV and WebM with compatible codecs.
- Media stays in the browser. The app serves its own fonts and codec libraries.
- Auto keeps an original that already fits. Smaller sizes can reduce quality, resolution and video frame rate.
- Video encoding requires WebCodecs. Only the primary video and audio tracks are included. Audio can be removed.

### Sample results

With a 100 KB limit, a 752 KB PNG became a 97.44 KB WebP, and a four-second 2.84 MB MP4 became a 96.69 KB MP4 with audio. Results depend on the source and browser.

## Support development

Star this repository, share [Sizely](https://raichu187-tools.vercel.app/sizely/) or suggest a tool through Issues. To discuss sponsoring browser compatibility work or funding a feature, [open a public sponsorship inquiry](https://github.com/raichu187/web-tools/issues/new?template=sponsorship.md). Keep private details out of the issue.

## Run locally

Use Node.js 22 or later, npm and Python 3 for the preview server.

```sh
npm ci --ignore-scripts
npm test
python3 -m http.server 8080 --directory dist --bind 127.0.0.1
```

Open [localhost](http://127.0.0.1:8080/). The tests rebuild the site, check static asset paths, verify the local codecs and exercise the video size guard. Use HTTPS or localhost for browser video encoding.

## Add another tool

Create `tools/<slug>/index.html` with local assets and relative URLs. Use lowercase letters, numbers and hyphens for the slug. Run `npm test` and add its live link here. The build includes each tool at its own path. Sizely stays available at both the root and `/sizely/`.

Vercel uses the root `vercel.json` and serves `dist/`. The site requires no API keys or database.

## Credits

Sizely uses DM Sans, Mediabunny and its AAC encoder. The build includes their licenses and FFmpeg notices in the output alongside the [source references](tools/sizely/credits.txt).
