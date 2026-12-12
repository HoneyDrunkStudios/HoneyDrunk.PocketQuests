# Figure 33 matched Relaxed pose

`source.png` is the unchanged 1024 × 1536 RGBA production candidate generated with OpenAI ImageGen. It uses the user-approved Figure 33 Relaxed portrait as the reference for anatomy, lighting and collar, and the existing Male Petite Trail tunic master (`../trail-tunic/sources/master-1-0.png`) for the full-body outfit. The portrait study is retained in the local numbered review artifacts. See [the exact generation prompt](prompt.txt) and [source checksum, anchor coordinates and material traces](template.json).

The compiler leaves the master unchanged. It derives the registered wardrobe, skin and eye sprites under `../materials`, with separate hair and accessories at runtime. Compile from the mobile app with `python scripts/compile-matched-poses.py`. See [the avatar authoring guide](../../../../../docs/avatars.md) for slot and fit requirements.
