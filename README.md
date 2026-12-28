# TAVR access simulation

**Ofir Koren, MD, FACC, FESC** · [Koren Lab](https://www.ofirkoren.com/) · [Related study](https://doi.org/10.3389/fcvm.2023.1167212)

A guidewire passes three bends in a simulated artery. The delivery sheath follows the wire, then stops at the second bend. Where does the greatest contact pressure occur?

**[Run the simulation](https://drkorenofir.github.io/tavr-access-simulation/)** · [Watch the 21-second video](https://www.ofirkoren.com/media/tavr-wall-heatmap.mp4) · [Open on the lab website](https://www.ofirkoren.com/tavr-access)

[![A vessel with six calcified plaques. The pressure peak is at the first bend and the sheath stops at the second.](assets/tavr-wall-heatmap.webp)](https://drkorenofir.github.io/tavr-access-simulation/)

In the **Adjacent plaques** example, peak contact pressure occurs at the first bend. The sheath rim catches on plaque P4 at the second bend. These two locations come from separate calculations.

## Explore the model

1. Select **Play sequence** to follow the guidewire and delivery sheath during simulated transfemoral transcatheter aortic valve replacement (TAVR).
2. Switch between **Current** and **Peak so far**. Compare **Pressure** with **Wall bending**, then select a peak to revisit that point in the sequence.
3. Select **No plaque** to keep the same vessel and sheath while removing the deposits. Return to **Full path** to move a plaque or switch it to the opposite wall.
4. Inspect the device profile or download the two CSV tables for trajectory and wall measurements.

| Scenario | What to examine |
| --- | --- |
| [Adjacent plaques](https://drkorenofir.github.io/tavr-access-simulation/?case=adjacent) | Six deposits across three bends. Compare peak pressure with the sheath stop. |
| [Opposing plaques](https://drkorenofir.github.io/tavr-access-simulation/?case=opposed) | Deposits on both walls narrow the same segment. |
| [Clear lumen](https://drkorenofir.github.io/tavr-access-simulation/?case=open) | Both devices cross the reference geometry. |
| [Single plaque](https://drkorenofir.github.io/tavr-access-simulation/?case=plaque) | Move one deposit before or after the apex and inspect the change in heading. |
| [Successive bends](https://drkorenofir.github.io/tavr-access-simulation/?case=curves) | Compare the firm sheath with the standard sheath in the clear lumen. |
| [Plaque + bends](https://drkorenofir.github.io/tavr-access-simulation/?case=combined) | Compare a single bend with the complete path. |
| [Downstream contact](https://drkorenofir.github.io/tavr-access-simulation/?case=downstream) | Follow the sheath past the deposit to its point of contact with the wall. |

## Interpreting the heatmap

A geometric calculation determines when the sheath or its tapered tip first intersects a vessel boundary. A separate elastic model estimates relative contact pressure and wall bending along the simulated path. The heatmap does not determine the stopping point.

Each map has its own scale within a run. Red marks the highest modeled value for that metric. Colors cannot be used to compare absolute loads across runs. Distances are expressed relative to the original lumen diameter, D.

**For education only.** The anatomy is synthetic. The model cannot estimate rupture probability, determine device suitability or guide patient care. This repository contains no patient records, clinical prediction model or study dataset.

## Run locally

Download the repository or clone it, then run the following commands from its root. The browser application uses static files and requires no build, account or API key.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local simulation](http://127.0.0.1:8000/). Serving over HTTP allows the browser to load the heatmap worker.

To check the seven presets, trajectory outputs, map ranges and CSV exports with Node.js, run the following in a separate terminal.

```sh
node verify.cjs
```

The tests verify software behavior only. See the [source directory](src/) for the model and rendering code and [assets](assets/) for the illustrations, video and font license.

## Related research

Koren O, et al. [Predicting the risk of iliofemoral vascular complication in complex transfemoral-TAVR using new generation transcatheter devices](https://doi.org/10.3389/fcvm.2023.1167212). *Frontiers in Cardiovascular Medicine*. 2023.

The study examined CT features associated with vascular complications. The teaching simulation and its heatmaps were developed separately and have not been clinically validated.
