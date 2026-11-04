// Схематичные иконки симптомов в духе Flo: фигурка или часть тела и красная точка там, где болит.
// viewBox 24×24, цвета фиксированные — иконка сидит в светлом кружке и в светлой, и в тёмной теме.

const SKIN = '#f3c4a4';
const SKIN_DARK = '#e2a47f';
const CLOTH = '#b88be3';
const RED = '#ef4f6c';
const INK = '#5b4a5e';

// Красная «мишень»: где болит.
const pain = (x, y, r = 2.6) => `<circle cx="${x}" cy="${y}" r="${r + 1.2}" fill="#fff"/><circle cx="${x}" cy="${y}" r="${r}" fill="${RED}"/><circle cx="${x}" cy="${y}" r="${r * 0.38}" fill="#fff"/>`;
const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

export const SYMPTOM_ICONS = {
  // Живот и бельё, точка внизу живота
  pain_lower_abdomen: svg(`<path d="M6 2h12v10c0 1-1 2-2 2H8c-1 0-2-1-2-2z" fill="${SKIN}"/>
    <path d="M5.5 13h13l-2.2 5.5c-.6 1.5-2.4 3-4.3 3s-3.7-1.5-4.3-3z" fill="${CLOTH}"/>${pain(12, 10.5)}`),
  // Спина со позвоночником, точка на пояснице
  back_pain: svg(`<path d="M7 3c1.5-1 8.5-1 10 0l1 9c.2 2-1 4-3 5H9c-2-1-3.2-3-3-5z" fill="${SKIN}"/>
    <path d="M12 3.5v13" stroke="${SKIN_DARK}" stroke-width="1.2" stroke-dasharray="1.6 1.2"/>
    <path d="M7.5 17h9l-.8 4.5h-7.4z" fill="${CLOTH}"/>${pain(12, 13.5)}`),
  // Грудь в бюстгальтере, точки на обеих сторонах
  breast_pain: svg(`<path d="M3 6c2-2 16-2 18 0v13H3z" fill="${SKIN}"/>
    <path d="M4 11c0-2.5 3.5-3.5 7.5-.5M20 11c0-2.5-3.5-3.5-7.5-.5" stroke="${CLOTH}" stroke-width="1.6" fill="none"/>
    <ellipse cx="7.6" cy="13.6" rx="3.8" ry="3" fill="${CLOTH}"/><ellipse cx="16.4" cy="13.6" rx="3.8" ry="3" fill="${CLOTH}"/>
    ${pain(7.6, 13.6, 1.8)}${pain(16.4, 13.6, 1.8)}`),
  // Голова с волосами, точка на виске
  headache: svg(`<circle cx="12" cy="13" r="7.5" fill="${SKIN}"/>
    <path d="M4.5 12c0-5 3.5-8 7.5-8s7.5 3 7.5 8c-2-2.5-5-3.5-7.5-3.5S6.5 9.5 4.5 12z" fill="${INK}"/>
    <path d="M12 21v2" stroke="${SKIN}" stroke-width="3"/>${pain(16.8, 9.5)}`),
  // Согнутая рука с бицепсом
  muscle_pain: svg(`<path d="M3 20c0-4 1-7 3-9l3-5c.8-1.4 2.6-1.6 3.4-.4.7 1-.1 2-1 2.8L10 10c2.5-.5 6 0 8 2.5 2 2.4 2 5.5 0 7.5z" fill="${SKIN}"/>
    <path d="M3 20h15" stroke="${CLOTH}" stroke-width="3" stroke-linecap="round"/>${pain(13.5, 13.5)}`),
  // Круглый живот с «воздухом»
  bloating: svg(`<path d="M7 2h10v4c3 2 4.5 5 4.5 8 0 4.5-4 8-9.5 8S2.5 18.5 2.5 14c0-3 1.5-6 4.5-8z" fill="${SKIN}"/>
    <circle cx="12" cy="14.5" r=".9" fill="${SKIN_DARK}"/>
    <path d="M5.5 11.5c1-.8 2.2-.8 3.2 0M15.3 11.5c1-.8 2.2-.8 3.2 0M7 17.5c1-.8 2.2-.8 3.2 0" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round"/>`),
  // Кишечник
  stool_issues: svg(`<path d="M5 5h14v4H8v3h11v4H8v3h11" stroke="${CLOTH}" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    ${pain(18.5, 12.5, 2.2)}`),
  // Лицо с прыщиками
  acne: svg(`<ellipse cx="12" cy="12.5" rx="7.5" ry="8.5" fill="${SKIN}"/>
    <path d="M9 10h.01M15 10h.01" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    <path d="M10 16.5c1.2.8 2.8.8 4 0" stroke="${INK}" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <circle cx="7.5" cy="13.5" r="1.1" fill="${RED}"/><circle cx="16.2" cy="14.2" r="1.1" fill="${RED}"/><circle cx="14" cy="6.8" r="1" fill="${RED}"/>`),
  // Почти пустая батарейка
  fatigue: svg(`<rect x="2.5" y="7" width="17" height="10" rx="2.5" fill="#fff" stroke="${INK}" stroke-width="1.6"/>
    <rect x="20" y="10" width="2" height="4" rx="1" fill="${INK}"/><rect x="4.5" y="9" width="3.5" height="6" rx="1" fill="${RED}"/>`),
  // Конфета
  sweet_craving: svg(`<path d="M7 12 2.5 8.5v7zM17 12l4.5-3.5v7z" fill="${CLOTH}"/>
    <circle cx="12" cy="12" r="5.5" fill="#f58fb0"/>
    <path d="M9.5 9.5c1.5 1 3.5 4 5 5M12 6.6c.3 2 1.8 6 4.8 7" stroke="#fff" stroke-width="1.1" fill="none" stroke-linecap="round"/>`),
};
