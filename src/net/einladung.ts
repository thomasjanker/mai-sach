/** So beginnt der Teil des Links hinter der Adresse; er bleibt im Browser und steht deshalb in keinem Zugriffsprotokoll. */
export const EINLADUNG_ANKER = '#einladung=';

/** Code aus einem Einladungslink oder der bloße Code; null, wenn keiner darin steht. */
export const einladungAus = (text: string): string | null => /^(?:\S*#einladung=)?([A-Za-z0-9_-]{32,64})$/.exec(text.trim())?.[1] ?? null;
