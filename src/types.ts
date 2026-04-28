export interface Pokemon {
  name: string;
  zukan_url: string;
}

export interface Manhole {
  manhole_no: string;
  name: string;
  pref_name: string;
  pref_en_name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  pokemon_list: Pokemon[];
  picture_url: string;
}

export interface Progress {
  done: string[];
  failed: { manhole_no: string; reason: string }[];
}

export interface PushOptions {
  limit: number | null;
  resume: boolean;
  listName: string;
  withNotes: boolean;
}
