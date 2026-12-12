# Trail tunic pose masters

The approved Female Balanced At ease painting is in ../at-ease-female-balanced.png and its provenance is in ../provenance.json. Each of the other five ImageGen masters uses the approved garment as the style reference and the corresponding original body and pose as the geometry reference. The master and prompt filenames use pose index followed by body type index.

| Index | Pose | Body type |
| --- | --- | --- |
| 0 | At ease | Male |
| 1 | Relaxed stance | Female |
| 2 | Front-facing | |

Material polygons identify the neck and exposed arms. The compiler reads the original template silhouettes, fits the masters and polygons together, and emits the six fits PNG atlases and trail-tunic-fits.json. The app also uses the original approved registration directly for Female Balanced At ease. The source images retain their original ImageGen bytes. SHA-256 values for the masters and the derived atlases are in checksums.json.

For the Male Relaxed pose, the derived upper torso brings the cowl closer to the jaw and keeps more of the painted neck width. The material polygon follows the inside edge of the cowl so its dark lining does not take on skin pigment. The head assembly follows the measured opening across builds. Figure 33 in the numbered browser gallery is the review case; Figure 34 shows the same fit with a scarf.
