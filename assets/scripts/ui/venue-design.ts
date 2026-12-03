export type Footing = 'wood' | 'metal' | 'grass' | 'stone';
export type Coast = 'dawn' | 'tide' | 'night';
type Landmark = 'oriel' | 'pergola' | 'gate' | 'canopy' | 'hearth' | 'gallery' | 'stage';

export interface Venue {
  wall: string;
  trim: string;
  floor: string;
  furnishing: string;
  accent: string;
  haze: string;
  key: string;
  lamp: string;
  footing: Footing;
  coast: Coast;
  landmark: Landmark;
  open?: boolean;
}

export const venues: Record<string, Venue> = {
  cafe: { wall: '#F0CDB2', trim: '#306363', floor: '#C89773', furnishing: '#477D76', accent: '#EAC28C', haze: '#7489A0', key: '#FFD5A7', lamp: '#FFBA7F', footing: 'wood', coast: 'dawn', landmark: 'oriel' },
  restaurant: { wall: '#E5AA93', trim: '#633E59', floor: '#BA856B', furnishing: '#955F65', accent: '#F3B083', haze: '#8E7E9E', key: '#FFC1A9', lamp: '#FFAB78', footing: 'wood', coast: 'night', landmark: 'pergola' },
  hotel: { wall: '#E7D0B8', trim: '#655775', floor: '#D0BDA8', furnishing: '#7D677D', accent: '#DAB697', haze: '#8F84A9', key: '#FFD1AA', lamp: '#FFE29D', footing: 'stone', coast: 'night', landmark: 'oriel' },
  airport: { wall: '#B9D9DE', trim: '#3D6382', floor: '#A8C4CC', furnishing: '#527D92', accent: '#DFD1A9', haze: '#769EAC', key: '#D7F2EF', lamp: '#E9F9FF', footing: 'metal', coast: 'tide', landmark: 'gate' },
  clinic: { wall: '#DFE3CE', trim: '#4C8079', floor: '#B4CAB5', furnishing: '#729A85', accent: '#D8D6A0', haze: '#88ABAA', key: '#E1F4CC', lamp: '#FFF0CB', footing: 'stone', coast: 'tide', landmark: 'pergola' },
  shop: { wall: '#E1D9B2', trim: '#3F736F', floor: '#B8B99A', furnishing: '#548B83', accent: '#F3D39B', haze: '#8FA6A4', key: '#FFF2C3', lamp: '#FFD5A2', footing: 'stone', coast: 'tide', landmark: 'gallery' },
  market: { wall: '#DEA689', trim: '#3B7166', floor: '#BCA183', furnishing: '#AB7959', accent: '#F3CA80', haze: '#82A9A2', key: '#FFDAA5', lamp: '#FFD5A0', footing: 'grass', coast: 'tide', landmark: 'canopy', open: true },
  street: { wall: '#D1A092', trim: '#557580', floor: '#BCAB9D', furnishing: '#9C7771', accent: '#F4CAA0', haze: '#989EB5', key: '#FFD1B0', lamp: '#FFC695', footing: 'grass', coast: 'dawn', landmark: 'canopy', open: true },
  mall: { wall: '#B9BCD0', trim: '#4C5480', floor: '#C8C3D0', furnishing: '#607199', accent: '#F2CCAE', haze: '#9AA0BC', key: '#F0DDFA', lamp: '#EBDBFF', footing: 'stone', coast: 'night', landmark: 'gate' },
  campus: { wall: '#E7D4B4', trim: '#496E65', floor: '#C3A37B', furnishing: '#916F58', accent: '#F2D2A0', haze: '#8A9FA8', key: '#FFE2B3', lamp: '#FFE9B1', footing: 'wood', coast: 'dawn', landmark: 'oriel' },
  home: { wall: '#E8C1B2', trim: '#765770', floor: '#C1977F', furnishing: '#AE786F', accent: '#F2C9A9', haze: '#A390AC', key: '#FFD0B4', lamp: '#FFCE8C', footing: 'wood', coast: 'dawn', landmark: 'hearth' },
  meeting: { wall: '#D9D4BD', trim: '#3D6267', floor: '#AC9887', furnishing: '#8B6D67', accent: '#F3C998', haze: '#9699B1', key: '#FFD3AC', lamp: '#F4D9B3', footing: 'wood', coast: 'night', landmark: 'gallery' },
  office: { wall: '#CBDAD0', trim: '#53697C', floor: '#9CB7BB', furnishing: '#677884', accent: '#DCE0C4', haze: '#8BADBA', key: '#DBF1ED', lamp: '#EAF3D8', footing: 'metal', coast: 'tide', landmark: 'gate' },
  music: { wall: '#D4ADB8', trim: '#5D455F', floor: '#B697A8', furnishing: '#86617F', accent: '#F5C395', haze: '#8B799E', key: '#F7C0DA', lamp: '#FFD091', footing: 'wood', coast: 'night', landmark: 'stage' },
};

export function venueDesign(theme: string): Venue {
  return (theme === 'store' ? venues.shop : Object.prototype.hasOwnProperty.call(venues, theme) ? venues[theme] : undefined) ?? venues.office;
}

export function mixColor(a: string, b: string, weight: number): string {
  const from = Number.parseInt(a.slice(1, 7), 16), to = Number.parseInt(b.slice(1, 7), 16);
  return '#' + [16, 8, 0].map((bits) => {
    const x = from >> bits & 255, y = to >> bits & 255;
    return Math.round(x + (y - x) * weight).toString(16).padStart(2, '0');
  }).join('');
}
