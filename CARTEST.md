# Car test — what to do

Goal: find out whether the car's screen can actually run this app, **before** we build more.
Nothing here is permanent, and the built-in navigation stays as your fallback.

Your car is well placed for it: firmware **56.00.513 EU N** is old enough that the community
tools install from a USB stick, with no wiring.

## The two layers

1. **Access.** The Mazda Connect screen won't open our page on its own. The community project
   **MZD-AIO-TI** (from [mazdatweaks.com](https://mazdatweaks.com)) is what gives a custom page a
   place to run. You download and run that yourself — it's their software, not something in this repo.
2. **Our page.** `cartest/index.html` in this repo. It reports the browser, screen, internet and
   speed. That's the part I built.

I can't legally or safely script layer 1 for you (it's effectively rooting the unit), but it's
well documented by the community, and your firmware is the easy case.

## Before the car — on your PC (5 min)

- Open `cartest/index.html` in your browser and glance at it, so you know what the page should look like.
- Format the USB stick as **FAT32** (you said it's ready — just confirm the format).

## In the car (15–30 min, parked)

Park where the sky is visible, engine running or on a battery maintainer so power never drops.

1. **Confirm the firmware** once more: Indstillinger → System → Version. Photograph it.
2. **Get access** using the community installer, following mazdatweaks.com for firmware 56.
   Install only the **Autorun** tweak first — that's the piece that keeps access open and is the
   gentlest. Don't update the firmware.
3. **Load our page.** Once you have file access (SSH / the AIO file tools), copy the `cartest`
   folder onto the unit and open `index.html` in the car's browser. The exact path depends on the
   tweak framework; I'll help with the precise command once you're at that step.
4. **Photograph each section** of the page, and press **Test internet** (with your hotspot on) and
   **Test GPS**.

## What the results tell us

| Section | If green | If not |
|---|---|---|
| Motor / Browser | We know the engine and version to target | We may need simpler code |
| Skærm | Confirms the 800×480 assumption | We adjust the layout |
| Canvas / SVG / localStorage | The map and saved settings will work | We rethink those parts |
| Billeder pr. sekund | Smooth map is realistic | We cap the frame rate or simplify the map |
| Internet (5 lines) | Hotspot route works | We check hotspot settings |
| GPS | — | Expected: the browser usually can't read it; it comes through the system layer instead, which is a later step |

Send me the photos and I'll tell you which parts of the plan are safe and what to change.

## Safety

- **Power:** never let the battery die mid-install — that's the main way to brick the unit.
- **SD card:** leave your map card in and untouched; it's the fallback.
- **One step at a time:** Autorun only, test, then stop. We add nothing else until the page runs.
- If anything looks wrong, stop and photograph it rather than pressing on.
