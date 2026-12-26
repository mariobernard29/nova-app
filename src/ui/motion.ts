/** Spring settings shared by the whole app: critically damped, so nothing bounces unless a gesture threw it. */

/** Moving or resizing something: tab pill, segmented thumb, goal bars. */
export const SPRING_MOVE = { duration: 380, dampingRatio: 1 } as const;
/** Finger-down feedback: quick enough to feel instant. */
export const SPRING_PRESS = { duration: 180, dampingRatio: 1 } as const;
