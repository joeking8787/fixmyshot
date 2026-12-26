# Third-party software

Fix My Shot is based on [Sportifacts 3D](https://github.com/dicksontsai/sportifacts-3d), copyright (c) 2026 Dickson Tsai, MIT License (see `LICENSE`). It was cut down to basketball and extended with the three-point shots, body proportions and photo measuring.

| What | Version | Used for | License |
| --- | --- | --- | --- |
| [three.js](https://github.com/mrdoob/three.js) | r160 | 3D drawing: `lib/vendor/three.module.min.js`, `lib/vendor/OrbitControls.js`. Unmodified. | MIT, `lib/vendor/THREE-LICENSE.txt` |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) by Google LLC | 0.10.34 | Finding joints in a photo: `lib/vendor/mediapipe/`. Unmodified. | Apache 2.0, `lib/vendor/MEDIAPIPE-LICENSE.txt`, `lib/vendor/MEDIAPIPE-NOTICE.txt` |

Loaded at run time, not stored here: the [Pose Landmarker (full) model](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) from Google (Apache 2.0), and the typefaces [Inter](https://fonts.google.com/specimen/Inter) and [Anton](https://fonts.google.com/specimen/Anton) from Google Fonts (SIL Open Font License 1.1).
