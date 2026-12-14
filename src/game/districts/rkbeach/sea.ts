/**
 * How far the sea reaches, in district metres from the coast.
 *
 * The water has to reach as far as anything that stands on it. The far-shore band runs out to 5 km
 * and the sea used to stop at 4, so the outer kilometre of shore floated past the water's edge: the
 * first thing a visitor sees looking seaward.
 *
 * The number is the camera's far plane (WALK_FAR in Game.tsx). Water beyond it is clipped anyway, so
 * this is the furthest reach that can be drawn, and it is the line no shore cell may cross. FarShore
 * refuses a record that has one, and scripts/make-far-shore.py refuses to emit one.
 */
export const SEA_REACH = 6000
