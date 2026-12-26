# Fix My Shot

A 3D basketball jump shot that rebuilds itself for your body. Pick a line, set your height and limb lengths, and see the motion, the ball flight and the numbers the shot needs.

**Open it:** https://joeking8787.github.io/fixmyshot/

## What it does

- **Three shots:** mid-range (15 ft), FIBA three (6.75 m) and NBA three (7.24 m), each on its own court.
- **Edit the shot:** player height (1.30 to 2.25 m), jump and arc. The full flight is drawn beside the standard 1.85 m player's.
- **Adjustable skeleton:** shoulder width, upper arm, forearm, hand, trunk, thigh and shin. Height stays fixed, so longer legs mean a shorter trunk.
- **Measure from a photo:** joints are found in a front-on photo, then you drag each dot into place. The photo stays on the device and is not saved.
- **Study it:** play at any speed, open any key position, look from any angle.

## Limits

- It shows what a shot needs, not whether a player is strong enough to make it.
- Technique data comes mainly from adult men. The ball is always a size 7.
- The automatic photo dots are a starting point. Always check them, the hips most of all.

## Run it on your computer

It is plain HTML and JavaScript with no build step, but it must be served rather than opened as a file:

```
python3 -m http.server 8000     # then open http://localhost:8000
npm test                        # checks the shot against many body shapes
```

## Where things are

| File | What it holds |
| --- | --- |
| `app.js`, `ui.js`, `css/site.css` | The page |
| `basketball/shot.js` | Builds the motion and solves the ball flight for a shot, height, jump, arc and body |
| `basketball/panel.js` | The coaching notes, measured numbers and sources |
| `basketball/photo.js` | The photo measuring window |
| `lib/figure.js`, `lib/bake.js`, `lib/specplayer.js` | The 3D player, the joint solver and playback |
| `lib/pose.js` | Loads the body tracker. Its model is downloaded from Google the first time a photo is used |

## Credits

Based on [Sportifacts 3D](https://github.com/dicksontsai/sportifacts-3d) by Dickson Tsai, MIT License. See [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
