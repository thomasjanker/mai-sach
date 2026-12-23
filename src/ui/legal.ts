import { el } from './dom';

/** Impressum und Datenschutz: müssen von überall erreichbar sein, auch vor dem Spiel-Passwort. Eigene Seiten, damit sie ohne das Spiel laden. */
export const legalLinks = (): HTMLElement => {
  const link = (file: string, label: string) => el('a', { href: import.meta.env.BASE_URL + file, target: '_blank', rel: 'noopener' }, label);
  return el('div', { class: 'legal' }, link('impressum.html', 'Impressum'), ' · ', link('datenschutz.html', 'Datenschutz'));
};
