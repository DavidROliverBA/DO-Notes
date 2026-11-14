// The explorer and the map follow each other (F42 step 3): the map says which note it has
// selected (MAP_SELECTED), and while the map is open the explorer picks notes on it (MAP_SELECT)
// instead of opening them. Window events, so neither imports the other.

export const MAP_SELECTED = "cp:map-selected";
export const MAP_SELECT = "cp:map-select";

export const onMapPage = (path: string) => /^\/v\/\d+\/map/.test(path);
