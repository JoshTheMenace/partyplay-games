/** Every house the game is played in, in the order of the tour. */
import { buildHouse, type House } from '../house';
import { crookback } from './crookback';
import { playhouse } from './playhouse';

export const HOUSES: readonly House[] = [crookback, playhouse].map(buildHouse);
export const houseOf = (index: number): House => HOUSES[index] ?? HOUSES[0];
