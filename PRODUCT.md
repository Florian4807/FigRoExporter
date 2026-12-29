# FigRo

## Platform

FigRo runs in Figma and Roblox Studio. Designers work in an embedded web panel. Studio developers work in a docked Luau plugin. A local or hosted Connect service handles optional transfers and uploads.

## Users

The primary workflow starts with a designer working on a game screen in Figma and ends with a developer testing that screen in Studio. One creator can perform both roles. A working assumption for commercial evaluation is that teams also need to review a design with people who do not have editor access.

## Product purpose

Take a screen from design to editable Roblox controls. On the next revision, let the developer decide what changes on those same controls. A successful update keeps the original button, its code and the developer's deliberate local edits.

## Positioning

Show the second import. A shop price changes, a wired button still works and the reviewer can explain every change. Demonstrate this behavior with the included examples. Avoid claims of universal fidelity, platform approval or time savings without evidence.

## Operating context

- A new user can open a sample, create a screen and try a revision without signing in.
- Studio is the decision point for writes. A direct transfer waits for review.
- A user or group can own images. Confirm the destination and the exact batch before uploading. Keep ZIP and existing-ID workflows available.
- Versions travel together. Setup and rollback need to work without overwriting an unrelated installation.

## Capabilities and constraints

Device estimates help identify small controls and possible collisions. Validate in Studio before shipping. Figma effects, fonts and geometry can differ after import. Distinguish simulated Roblox responses, local tests, private published experience checks and public availability. Pricing, terms, supported distribution channels and hosted rollout remain undecided.

## Brand and product principles

- Use the existing FigRo mark and familiar editor conventions. Give artwork the most space.
- Keep common tasks visible. Put account management and recovery beside the step that needs them.
- Describe what a decision will change, how to inspect it and when it can be undone.
- A retry must respect previous work. If an upload result is uncertain, help the owner check it before creating anything else.
- Use the smallest amount of information necessary for each handoff. Keep account and project information out of support output.

## Evidence and accessibility

See [release checks](docs/validation.md), [device checks](docs/device-checks.md) and [revision behavior](REIMPORT.md). Exercise the supported window sizes and both editor themes. Preserve keyboard navigation and visible focus. Pair status colors with text. Check print and narrow screens for any files intended for reviewers.
