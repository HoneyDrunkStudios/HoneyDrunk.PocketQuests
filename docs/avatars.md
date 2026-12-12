# Customizable travelers

## Authoring and reviewing a new piece

The Studio wardrobe concept defines the painted fantasy style: warm key light, visible cloth and leather texture, natural skin and adult proportions. Use the matching front or angled template for geometry. The concept shows the intended look, while the template sets the canvas, scale and attachment points. This follows the same part-swapping approach as [Unity's Sprite Swap](https://docs.unity3d.com/Packages/com.unity.2d.animation@13.0/manual/CharacterParts.html), with fixed 2D poses composed by the Pocket Quests renderer.

From `apps/mobile`, run `npm run avatar:review -- <output-directory>` and open the generated `index.html`. The workshop contains an SVG reference template for each body/build/pose and contact sheets made with the app's `AvatarFigure`. The guides mark the eye centers, jaw, collar opening and floor. Keep the adjacent `art` directory with the SVGs and sheets.

1. Choose the slot and pose. Paint or fit a transparent part over the matching template. Keep a common light direction and brush detail. Preserve the jaw and scalp for a new face, the hairline and ear clearance for hair, and the neckline, hands and floor for an outfit. For a new silhouette, fit each outfit to that silhouette.
2. Keep front and rear layers wherever a piece wraps around anatomy. A scarf has a rear fold behind the neck and a front fold and knot over the collar. Hair that tucks behind an ear needs the same separation. Keep the skin mask separate from cloth and eye detail.
3. Add the asset and its registered crop, placement and material mask to the owning kit data. Export body skin masks as closed polygons using absolute `M`, `L` and `Z` commands so the compiler can measure the neck opening. Document the source and fit measurements with the original art. Keep existing ordinal IDs stable so saved looks still resolve.
4. Run `npm run avatar:prepare` to rebuild the neck sockets and front hair crops. Run `python scripts/compile-avatar-materials.py` with Pillow and NumPy to bake the skin and hair palettes. Run `npm run avatar:prepare` again after a face or jaw bake to measure the new silhouette from the baked art.
5. Run `npm run avatar:check -- --report reports/avatar-fit.json`. The mobile validation workflow runs the same gate and retains the report. For a failing check, the report gives the saved look code and the measurement. Pass it to `npm run avatar:review -- <output-directory> reports/avatar-fit.json` to render examples next to those measurements. Use the playtest regression sheet and a short device review to check how the final composition reads.

The automated gate checks the parts where they meet: all compatible face/jaw and outfit/build pairs in each pose, all six skin pigments, the eye patches and glasses, all hair materials and their masks, and how the scarf and gear sit on the actual body. It also checks the body and creator camera bounds. Separate choices such as the backdrop cannot change those measurements. This is why the gate can cover the fit dependencies of the whole catalog without rendering millions of duplicate seams. The workshop renders examples using the app's SVG compositor. The pixel checks have explicit tolerances for antialiasing and painted shadows; a green report does not establish art direction, or reproduce native SVG compositing.

## Matched pose template pilot

The Relaxed Male Petite traveler in the Oval face and Trail tunic (Figure 33) uses the first matched pose template. Figure 34 uses the same template with the scarf. Both use one continuous painting for the head and neck, with wardrobe, exposed arms, hair, eyelids, irises and attachments registered separately. Other body, pose, face and outfit combinations still use the existing kit.

- Start from the [source record](../apps/mobile/assets/avatar/matched-relaxed/README.md). Trace skin, garment ownership and named landmarks in `template.json`. The [slot definitions](../apps/mobile/src/features/profile/avatar-pose-slots.ts) specify the anchors available to new parts. Use the same IDs across pose manifests.
- Author each shirt, pants, belt or shoe replacement to fit the registered joins for that pose. A replacement takes only its own slot. The pilot's default garments were separated from a single dressed master; if a new piece exposes previously hidden areas or narrows a join, paint those areas in the template before enabling that choice. For example, an optional belt needs an uninterrupted shirt and pants underneath it.
- A face replacement supplies a small patch for each skin tone, covering its original painted feature. Its boundary should meet surrounding skin, stay outside the eyes and leave other features alone. Eyebrows, nose and lips have distinct slots. This avoids stacking two sets of features.
- An attachment declares its slot, pin on the sprite and rig anchor, and whether each layer goes in front of or behind the traveler. Earrings use either ear, bags use the hip or back as appropriate, and held props use a hand. The renderer resolves the anchor and layer order once, so a new style in the same slot does not add a rendering branch. Add pose-specific art if an item bends, turns or changes visibility in that pose.
- Run `python scripts/compile-matched-poses.py` from `apps/mobile`, then `npm run avatar:check`. The compiler finds the pose manifests and emits atlas registrations; keep the authored manifests and sources as well as the baked outputs. The gate checks registration, visible fit, head and neck continuity, the scarf's front coverage, iris independence, and the behavior of the part resolver. Review the changed joins in numbered browser captures and on a phone before expanding availability.

## Item catalog

Add the art and one `item.json` under `apps/mobile/assets/avatar/items/<stable-id>/`. The [Trail sword](../apps/mobile/assets/avatar/items/trail-sword/item.json) is a working example. The manifest gives the item a slot and registers the artwork by crop, size and checksum. Run `npm run avatar:items` from `apps/mobile` to build the catalog. The renderer and outfit preview resolve IDs from that catalog.

- An attachment specifies a named anchor, the point on the sprite that meets it, and its layer. Use `rear` behind the body, `underArms` on the clothes but behind exposed hands and arms, or `front` in front of the traveler. An item can provide more than one layer or anchor, such as an earring pair or backpack straps.
- Use one default fit wherever the rigs share the anchor. A pose or exact template variant can change the angle, pin, or art where the view calls for it. A missing anchor makes the variant unavailable. The existing body kit provides the left belt anchor. The painted template also provides face, ear, hand, back and clothing anchors.
- A garment manifest variant replaces its own registered slot on a named template. A face variant supplies replacement patches for every skin tone on a named template. These parts need artwork that meets the template's seams. Shared attachment points let new accessories reuse the rig even while more body art is converted.
- Run `npm run avatar:check` for catalog validation and geometry checks. Run `npm run avatar:review -- <output-directory> --item <stable-id>` to render compatible cases with the app component. Look at the attachment and occlusion in those sheets before adding the item to player choices.

The creator uses catalog IDs for nose choices, trouser dyes, footwear and accessories. Each manifest declares a stable slot and an optional reward ID. `npm run avatar:items` generates the mobile catalog, picker rules, and domain ownership rules together. Keep existing IDs and slot assignments readable for immutable command replay. Amber hoops and the compass charm are starter items. The Trail sword uses the existing Rank E entitlement.

## Current rendering contract

The concept Trail tunic covers both body types, all four builds, and all three poses. Six painted masters provide each body type and pose. `python scripts/compile-trail-tunic.py` (Pillow and NumPy) fits their shoulders, waist, limbs and boots to the existing build templates and applies the same fit to the skin polygons. Run `npm run avatar:prepare` afterward to measure the new scarf sockets. The approved Female Balanced At ease painting keeps its original registration. The [Trail tunic source record](../apps/mobile/assets/avatar/trail-tunic/sources/README.md) lists the sources and generated files.

In the development pairing playtest, players can preview Relaxed stance in Scene before earning it. The preview only changes the displayed pose. The equipped pose still follows the normal reward rule.

Eye shape and jaw tiles use the same neutral diagrams in every pose. Eye color and skin tone use solid swatches. Nose tiles show a close-up of the selected face. Body type, build, and pose tiles use the Trail tunic silhouette as a common reference. Run `npm run avatar:outlines` after changing a body silhouette.

Nose choices use the preset paint or a local rounded or slim material warp. Run `python scripts/compile-avatar-noses.py` and `python scripts/compile-matched-poses.py` after changing nose landmarks or the warp. The default art, all skin tones, and both angled and front head views share the same nose selection IDs.

First-time setup uses the same layered renderer and cosmetic options as the traveler editor. Players can follow the suggested order or jump between categories while the preview stays visible. **Use this traveler** submits the draft and waits for confirmation before moving on. A saved name resumes at the creator, including for profiles that already have a starter appearance from an earlier client. Setting up the traveler and journal is the first quest. After the server confirms onboarding, the player receives the First Steps badge and can open the journal.

The **Face** panel has separate **Eyes**, **Eye color**, and **Jaw** choices. The eye shape changes the eyelids and the eyeball aperture together. Traces in `scripts/avatar_eye_material.py` place the sclera, pupil, and iris on their own transparent sprite. That sprite has no skin input: its whites and shadows are shared by all six skin tones and only the iris takes an eye color. The glasses use the same registered eye centers. Jaw variants reshape the lower silhouette below the mouth while preserving the upper face. The renderer fits the top of the painted neck behind that silhouette and blends its outline back into the measured collar. After a trace or shape change, run `python scripts/compile-avatar-materials.py` and `npm run avatar:prepare`; the full bake refreshes both the eyeball and the paint beneath its antialiased edge. The creator close-up has its own frame with room for hair and scarf; the profile badge keeps its circular crop.

The November 6 canonical kit replaces the previous independent neck, cuff and hand assembly. Every outfit is painted from one registered body template. Its neck, arms and hands are already attached; collars and cuffs are drawn around that anatomy. New outfits must fit the template without detached neck or hand patches.

`assets/avatar/kit-v7` contains the original three builds, the seven-face atlas and the hair triptychs. `assets/avatar/body-frames` adds Male Petite and four Female silhouettes, each painted in all six outfits and both poses. Both sets share the same jaw and floor anchors. Petite scales the full figure around the floor anchor. All faces and hairstyles share the same skull template, and heads overlap the attached neck. Measured crops and skin masks live in `avatar-kit-data.ts` and `avatar-body-data.ts`.

Six baked skin pigments use the same palette for the face, neck and hands. The compiler protects the original eye opening and bakes only the exposed skin on the outfit. Each of the eight hair pigments has authored shadow, midtone and highlight colors. iOS, Android and web select the same PNG pixels. Front hair crops include the full visible edge of the assigned atlas cell. Swept, curled, cropped, coiled and tied-back styles have a seam that puts the temple behind the ear while keeping the fringe over the brow. Glasses and eye protection share the measured eye centers. The scarf fits each outfit's neck opening and retains its own fabric color filter. The front Trail tunic neck tapers under the shared jaw before widening into the collar. Satchel, toolkit and cape use the existing registered overlays.

Trail boots and Field boots are free, independent choices in Outfit. Match outfit removes the shoe override. These two manifests use the registered starter kit index in `footwear` (0 or 4). The renderer crops the matching pose, body type and build at the ankle line, retaining the original trouser cuff. Run `npm run avatar:check` to verify both ankle contacts against the art, including the matched pose. In Outfit, Looks returns to the whole figure. Trousers and Boots open a close view. Full body toggles the view without changing the save. Original removes a trouser dye independently of the boots. Indigo, Pine and Wine reuse the painted fabric of the worn kit. The fit compiler reads each shirt hem, including the long coat, in rig coordinates. When replacing a kit, regenerate the masks with npm run avatar:items and inspect the hands, coat trim and cuffs. A new trouser cut or a separate shirt still needs independently painted pieces. Deploy the generated domain rules before a client starts submitting these new IDs.

Home centers the full traveler in proportional, bottom-anchored day/night scenes, with rank, level, XP and Wardrobe below. Wardrobe shows the full figure and equipped slots. Both body types support Balanced, Broad, Full and Petite. Choosing Female during creation defaults to Petite until the traveler explicitly picks a build. Face and hair remain independent. Outfit previews use the selected body type and build. Pickers show owned choices only.

At ease (pose 0) and Front-facing (2) are free. Relaxed stance (1) requires `PQ-CAT-B01`. Front-facing uses its own registered body, face and hair art for a straight-on view. Floating islands is free and has day/night theme variants. Golden horizon requires `PQ-CAT-A01`; Moonlit sky requires `PQ-CAT-F02`. Theme changes do not equip or grant rewards.

## Quiet saves and ownership

Opening the creator or Wardrobe preserves the saved face, including older faces outside the current body typeâ€™s suggested set. The picker includes the travelerâ€™s current face. Editing clothing, hair, pose or body type preserves that face. Selecting another face, applying a face preset, shuffling the face or using Randomize can change it.

Room opens the full editor through Edit traveler. Shuffle changes the current section. Trousers and Boots each have a separate shuffle that skips the current look. Restore returns one group to how it looked at the first edit, even after autosave.

Open Locks to keep any combination of body, face, hair, outfit and accessories during Randomize. Face includes body type so generated builds stay in the same face set. A direct edit or section shuffle still changes a locked feature. The next roll keeps the new choice. Locks last for this editor visit and never grant an unearned reward. Randomize preserves room, scene and catalog pieces. Compare temporarily shows the last look without saving. One tap replaces exclusive quest gear. When wearing both glasses and scarf, choose which one a quest item should replace. Undo reverses the whole swap.

On iOS and Android, device-only SecureStore keeps each accountâ€™s latest Wardrobe edit through an app restart. Wardrobe syncs the restored choice when online and clears the draft after the saved profile matches. The creator keeps its unfinished setup in a separate draft until the player confirms the traveler. Signing out clears both drafts for that account. Browser playtests keep drafts for the current page session.

Edits update immediately through `AppearanceAutosaveProvider`. Writes coalesce and serialize with badge/frame commands, retain failed/offline drafts and obey account-owner guards. Ordinary edits have no Save button or loading overlay; onboarding continuation waits for confirmed state. Avatar changes, resets, randomization and Undo/Redo preserve the current room and all four display slots. Room edits preserve every avatar field.

Current server entitlements govern earned choices. Revocation independently clears ineligible slots while preserving eligible identity and appearance. Re-earning does not silently equip an item.

## Persistence

Existing v1â€“v8 codes keep their original field meanings. Current entitlements determine which cosmetics can be equipped. Account and immutable QuestCommandHistory use `AvatarCode varchar(512)`.

- v1 stores skin, hair color, hair style, outfit and accessory.
- v2 adds face/build and expanded identity ranges.
- v3 adds extra/scarf color.
- v4 adds pose/background.
- `v5:<11 avatar digits>:<room><upperLeft><upperRight><lowerLeft><lowerRight>` packs the same eleven v4 ordinals plus room choices into exactly 20 bytes. `v5:20000000000:00000` is the starter in an empty loft.
- `v6:<12 avatar digits>:<5 room digits>` appends body type (Male 0, Female 1) to the avatar section and adds Petite as build 3. `v6:200000300001:00000` is Female Petite in an empty loft. It uses 21 bytes.
- `v7:<14 avatar digits>:<5 room digits>` appends eye shape and jaw to v6. Each uses ordinal 0â€“2, with 0 preserving the original preset. It uses 23 bytes. Earlier versions decode with both features set to Original.
- `v8:<15 avatar digits>:<5 room digits>` appends iris color 0â€“6. It uses 24 bytes. Older codes use Natural.
- `v9:<15 avatar digits>:<5 room digits>:<item-id>,<item-id>` adds up to 16 sorted catalog IDs within the 512-byte bound. The server accepts at most one item per slot and checks each item against current entitlements. If a reward is revoked, the projected appearance drops that item while the original receipt and its appearance code remain intact. A v9 look keeps the version even when the item list becomes empty. The server rejects older save formats for a v9 profile to prevent an older editor from erasing item choices.

The client starts using v9 when a catalog item is first equipped. Earlier looks emit v8 for a custom iris color, v7 for a custom eye shape or jaw, and v6 for Female, Petite or Front-facing with the original features. Other looks use the earlier formats, including v5 for room choices. The command digest still covers the complete appearance code. Apply the expanded schema and compatible server before allowing v9 saves, and upgrade older editors before they handle v9 looks. See [rooms](rooms.md).

## Visual acceptance

Inspect enlarged anatomy and actual Home/Wardrobe/Room captures in addition to tests. Current web inspection covers all 36 outfit/build/pose combinations in both extreme skin palettes, 56 face/hair pairs, 18 gear/build cases and actual light/dark screens. Physical Expo Go rendering, native accessibility and device performance remain separate acceptance checks. Source prompts, identifiers, hashes and measurements are in the kit's `provenance.json`.

## Fit after visual review

The initial v7 head was oversized and the room figure too small. The fitted head is 90 rig units tall. Face, hair, eye patches and glasses share the same lower head seat so the body art's old jaw shadow does not read as a second chin. The scarf keeps a textured inside fold behind the neck; the fit check now looks for enclosed background holes, in addition to measuring front cloth coverage. At the eyes, the material bake preserves the pupil and lid detail while allowing the surrounding skin to change pigment.

Keep phone-sized renders on a visible backdrop in the review. The fit numbers do not establish visual approval: the first numbered sheets exposed the scarf holes, the narrow neck and the light skin around the eyes even after the earlier check passed. A physical iPhone remains the reference for native SVG compositing.

Room figure height is proportional, with no fixed 320px cap. Wide scenes use 76%; the immersive portrait composition uses 58% of its taller source scene. Each keeps its measured floor anchor.
