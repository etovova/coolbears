import translations, {translatePage} from './translations.mjs';
import {mountRanking} from './rarity.mjs';

const languageKey = 'coolbears.xrpl.language';
let language = navigator.language.slice(0, 2);
try { language = JSON.parse(localStorage.getItem(languageKey)) || language; } catch {}
if (!Object.hasOwn(translations, language)) language = 'en';
let translateRanking;
translatePage(language);
for (const button of document.querySelectorAll('[data-lang]')) {
  button.addEventListener('click', () => {
    language = button.dataset.lang;
    try { localStorage.setItem(languageKey, JSON.stringify(language)); } catch {}
    translatePage(language);
    translateRanking?.(language);
  });
}

const backTop = document.getElementById('backTop');
const showBackTop = () => backTop.classList.toggle('show', scrollY > 400);
showBackTop();
addEventListener('scroll', showBackTop, {passive:true});

async function loadRanking() {
  let retryMs = 60000;
  try {
    const response = await fetch('/xrpl/api/top50', {cache:'no-store'});
    if (response.ok) {
      const data = await response.json();
      if (data.revealed) {
        translateRanking = mountRanking(data.rows, language);
        return;
      }
      const seconds = Number(response.headers.get('Retry-After'));
      if (seconds > 0) retryMs = Math.min(seconds * 1000, 2147480000);
    }
  } catch {}
  setTimeout(loadRanking, retryMs);
}
loadRanking();
