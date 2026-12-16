// Local metres from 51.434 E, 35.805 N. X runs east and Z runs south.
export const bounds = [-4750, 6000, -3200, 3350];
export type Road = [number, number, number, number, number, string, number];
export type Park = [number, number][];
export type North = { roads: Road[]; parks: Park[] };
