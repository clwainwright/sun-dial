# Sun Dial

The sun and moon's path across the sky for any date and place, on a Lambert azimuthal
equal-area projection of the visible hemisphere, ringed by a 24-hour solar clock.

Everything runs client-side — no build step, no dependencies, no network calls. The whole
app is `index.html`, including a 1,637-star catalogue (HYG v3.8, magnitude ≤ 5.0).

## What's in the picture

**The disc** is the sky as you see it looking up: north up, east to the *left*, the zenith at
the centre, the horizon at the rim. Gold is the sun's diurnal path, silver the moon's; each
is drawn again at half opacity for its antipode, so you can see where a body is when it's
beneath you. Faint curves are lines of constant hour angle, fixed to solar noon.

**The ring** is a 24-hour clock in apparent solar time, Roman numerals, XII at the top. The
gold and silver curves are the sun's and moon's altitude through the day: the mid-ring
circle is altitude zero, so a curve crosses it exactly at that body's rise and set, and the
ring is scaled to 1.15 × the largest absolute altitude either reaches that day. Below the
horizon line the ring is bronze; above it, the ring carries the colour of the sky at that
hour. The moon's curve creeps clockwise once per synodic month.

## Deploying to GitHub Pages

```sh
git init -b main
git add .
git commit -m "Sun Dial"
gh repo create sun-dial --public --source=. --push     # or add a remote by hand
```

Then **Settings → Pages → Source: Deploy from a branch → `main` / `(root)`**. It'll be live
at `https://<user>.github.io/sun-dial/` in a minute or so. Every path in the app is
relative, so serving from a subdirectory works fine.

To install on an iPhone: open that URL in Safari, then **Share → Add to Home Screen**. It
launches without browser chrome and works offline. On Android, Chrome offers **Install app**.

## Local development

```sh
python3 -m http.server 8000        # http://localhost:8000
```

A plain `open index.html` works too, but the service worker only registers on HTTPS or
localhost, so offline caching won't engage from `file://`.

**After changing `index.html`, bump `CACHE` in `sw.js`.** Otherwise installed copies keep
serving the old version from cache.

## Icons

`icon-180`, `icon-192` and `icon-512` are screenshots of the app itself — replace them by
taking new ones. The other two are generated, and neither script needs any packages:

- `node tools/make-icons.js` draws `icon-32.png`, the browser-tab favicon. A screenshot
  turns to mush at 32 px, so this is a simplified dial with thick strokes, built from the
  same equations the app uses.
- `node tools/make-maskable.js` builds `icon-maskable-640.png` from `icon-512.png`. Android
  crops maskable icons to an arbitrary shape and only guarantees the central 80%, so this
  grows the canvas to 640 and pastes the 512 artwork in at 1:1 rather than scaling it down —
  any fractional resample aliases the dial's 1px grid lines badly.

After changing an icon, bump `CACHE` in `sw.js`. iOS captures the home-screen icon at install
time, so an already-installed app needs to be removed and re-added to pick up a new one.

## Accuracy

Low-precision apparent sun (~0.01°) and Schlyter's truncated lunar theory (~2′) — fine for
a sky map, not for occultation timing. Star positions are J2000 with no precession or proper
motion, so dates centuries away drift about 1.4°/century. The daylight model is an empirical
clear-sky fit anchored to standard illuminance levels (400 lx at sunset, 3.4 civil, 0.008
nautical); no clouds, altitude, or moonlight.
