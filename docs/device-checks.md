# Sample layouts in the Studio device simulator

On 28 December 2026, the Item shop and Daily quests samples each ran on these 30 phone and tablet presets in Studio Play mode. Each sample had three visible buttons. No text label reported clipping and every button stayed inside its viewport. The default thumbstick and jump graphics were clear of all six buttons.

![Item shop in the Galaxy Tab A8 simulator with the default movement controls visible](images/studio-shop-touch.jpg)

## Custom viewport checks on 29 December 2026

In Studio Play, the RC31 importer’s shop and the Level up design from Figma were measured inside ten temporary frames in PlayerGui. The QA experience kept its landscape setting and the screens used device safe insets. Each frame represents the usable area after insets. These measurements test the actual Roblox controls at arbitrary sizes. They do not simulate a rotated device, notch or default controls.

| Usable area | Smallest shop button side | Level up button height |
| --- | ---: | ---: |
| 320 × 180 | 23.6 | 33.1 |
| 360 × 780 | 28.4 | 39.7 |
| 390 × 844 | 30.7 | 43.1 |
| 844 × 390 | 51.3 | 71.8 |
| 668 × 375 | 49.3 | 69.0 |
| 760 × 456 | 60.0 | 84.0 |
| 960 × 540 | 71.0 | 99.4 |
| 1280 × 720 | 94.7 | 132.6 |
| 1920 × 1080 | 142.1 | 198.9 |
| 2560 × 1440 | 189.4 | 265.2 |

Measurements are logical pixels rounded down to one decimal. All 14 visible shop labels and all three visible Level up labels reported TextFits at every size. Several controls still fell below 44 px. To reproduce this in Figma, create the shop, choose **Scale** and open **Review → Custom**. At 390 × 844 with touch checks on, all three buttons should be flagged. Each needs at least 86 × 86 px in the 760 × 456 design to reach a 44 px target at that scale. Swapping to 844 × 390 clears those size warnings.

## Level up interaction

On 28 December 2026, the gold revision of the Level up sample was tested in Studio Play after a Figma update, Undo and Redo. The same button with a test LocalScript changed its label to “Aurora equipped” on all four presets. No TextLabel reported clipping. Measurements below use the live viewport and button bounds, rounded to the nearest logical pixel. These were simulator clicks on a local test place.

| Studio preset | Viewport | Continue button |
| --- | ---: | ---: |
| `hd_1080` | 1920 × 1079 | 634 × 199 |
| `iphone_7` | 666 × 374 | 220 × 69 |
| `iphone_17_pro` | 749 × 381 | 224 × 70 |
| `ipad_6th_generation` | 1023 × 767 | 361 × 113 |

## How to repeat the shop and quest checks

1. Open a fresh sample place and start Play. Choose the landscape device in the Device Simulator.
2. Wait for PlayerGui, the default touch controls and the imported layout. Use the camera viewport after insets. Check TextFits on text labels.
3. Measure the buttons using AbsolutePosition and AbsoluteSize. Add the same GuiService inset to all positions. Check that each button fits inside the viewport and has at least 44 px on both axes.
4. Compare each button rectangle with the ThumbstickStart and JumpButton rectangles. For each pair, take the largest separation along the four sides. A negative value means overlap. Record the smallest gap and the smallest button dimension.

All values below are logical pixels. Both samples had the same shortest button dimension. This check covers the resting control graphics. It does not measure gestures, a moving thumbstick, custom control schemes or portrait mode.

| Studio preset | Viewport | Shortest side | Shop gap | Quests gap |
| --- | ---: | ---: | ---: | ---: |
| `iphone_6_Plus` | 735 × 413 | 54.3 | 77.0 | 75.1 |
| `iphone_7` | 666 × 374 | 49.2 | 60.2 | 59.2 |
| `iphone_XR` | 801 × 413 | 54.3 | 110.0 | 108.1 |
| `iphone_11` | 801 × 413 | 54.3 | 110.0 | 108.1 |
| `samsung_galaxy_a06` | 705 × 338 | 44.5 | 96.1 | 95.9 |
| `iphone_13` | 749 × 389 | 51.2 | 94.9 | 93.5 |
| `iphone_13_pro` | 749 × 389 | 51.2 | 94.9 | 93.5 |
| `iphone_13_pro_max` | 831 × 427 | 56.2 | 118.7 | 116.4 |
| `iphone_14` | 749 × 389 | 51.2 | 94.9 | 93.5 |
| `samsung_galaxy_a16` | 685 × 338 | 44.5 | 86.1 | 85.9 |
| `iphone_16` | 733 × 392 | 51.6 | 85.6 | 84.1 |
| `iphone_16_pro` | 749 × 401 | 52.8 | 89.5 | 87.8 |
| `iphone_16_pro_max` | 831 × 439 | 57.8 | 113.2 | 110.6 |
| `iphone_17_pro` | 749 × 381 | 50.1 | 98.5 | 97.4 |
| `samsung_galaxy_s22_ultra` | 677 × 338 | 44.5 | 82.1 | 81.9 |
| `samsung_galaxy_s25_ultra` | 685 × 338 | 44.5 | 86.1 | 85.9 |
| `ipad_6th_generation` | 1023 × 767 | 80.8 | 26.9 | 48.1 |
| `ipad_8th_generation` | 1079 × 809 | 85.2 | 39.6 | 60.0 |
| `ipad_9th_generation` | 1079 × 809 | 85.2 | 39.6 | 60.0 |
| `xiaomi_redmi_pad_se` | 959 × 599 | 75.7 | 12.3 | 34.4 |
| `amazon_fire_hd10_2023` | 959 × 599 | 75.7 | 12.3 | 34.4 |
| `ipad_10th_generation` | 1179 × 819 | 93.1 | 62.4 | 81.3 |
| `ipad_a16` | 1179 × 819 | 93.1 | 62.4 | 81.3 |
| `samsung_galaxy_tab_a8` | 959 × 599 | 75.7 | 12.3 | 34.4 |
| `samsung_galaxy_tab_a9` | 1340 × 800 | 105.3 | 100.8 | 117.5 |
| `ipad_air_5th_generation` | 1179 × 819 | 93.1 | 62.4 | 81.3 |
| `ipad_pro_M4_11in` | 1209 × 833 | 95.4 | 69.2 | 87.7 |
| `ipad_pro_M5_13in` | 1375 × 1031 | 108.6 | 107.0 | 123.1 |
| `samsung_galaxy_tab_a9+` | 959 × 599 | 75.7 | 12.3 | 34.4 |
| `samsung_galaxy_tab_S11` | 1279 × 799 | 101.0 | 85.1 | 102.6 |
