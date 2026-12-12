# Night light: the sun's elevation and the sky's cloud

Two things decide how the street is lit, and neither of them is a clock hour.

## The sun decides how dark it is

`sunElevationAt` (daylight.ts) returns the sun's true elevation in degrees, negative below the
horizon. `nightnessAt` turns that into 0..1: 0 while the sun is 2 degrees up, 1 once it is 8 degrees
down, which is past civil twilight. Lamps, lit boards and the sky all ride it, so dusk in December
and dusk in June both come out right: about 17:36 and about 18:35 in Vizag.

The hour keys in `daylight.ts` still supply the colours; only the darkness comes from the sun.

## The city goes to bed

`litShareAt` is the share of upper-floor windows lit, by the hour: 35% from 18:00, 30% to 21:30,
18% to 23:00, 10% to midnight, 2% after. That is the scatter the 2017 night view of Beach Road shows
at 22:06, and it is why the frontage is dark at 2am rather than a grid of light.

## Cloud is a change of light, not a dimmer

At full cloud the direct sun collapses to 0.08 of itself, the ambient RISES 60% and goes neutral-cool
(`#A8B4C2`), the rim fades, and shadows stop being cast above 70% cloud. Under cloud there is no
single direction left, so a sun that still casts shadows is the wrong answer. The sky's overcast now
applies at night too, where it takes the dome down instead of greying it, and stars fade with cloud.

The feed's `is_day` flag is not read anywhere in the scene: day and night come from our own sun, so
the sky and the lamps cannot disagree at dusk.

## Lights switch on the weather

Full cloud counts as 12 degrees of lost sun and rain as 8 more, because a monsoon sky takes daylight
away the way a much lower sun would. A grey December afternoon at 16:00 (sun 15 degrees up) keeps its
lamps off; the same afternoon in rain runs them at 78%.
