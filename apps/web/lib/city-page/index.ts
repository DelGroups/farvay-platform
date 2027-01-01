import type { City } from '@/lib/destinations';
import { baku } from './baku';
import type { CityContent } from './types';

/** Each city's content for the shared city page, by city id. A live city needs one to have a city page. */
const CONTENT: Record<string, CityContent> = { baku };

export const cityContent = (city: City): CityContent | undefined => CONTENT[city.id];
export { renderCityPage, renderCityText } from './template';
export type { CityContent } from './types';
