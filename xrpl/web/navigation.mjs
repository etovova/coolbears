const header = document.querySelector('header.nav');
const home = document.getElementById('top');
const homeLinks = document.querySelectorAll('a[data-home]');
const navigation = header.querySelector('nav');
const labels = {
  en: ['CoolBears home', 'Main navigation', 'Back to top'],
  ru: ['На главную CoolBears', 'Разделы сайта', 'Наверх'],
  zh: ['CoolBears 首页', '网站导航', '返回顶部']
};

function labelNavigation() {
  const [homeLabel, menuLabel, topLabel] = labels[document.documentElement.lang] || labels.en;
  for (const link of homeLinks) {
    link.title = homeLabel;
    link.setAttribute('aria-label', homeLabel);
  }
  navigation.setAttribute('aria-label', menuLabel);
  document.getElementById('backTop').setAttribute('aria-label', topLabel);
}

function measureHeader() {
  document.documentElement.style.setProperty('--header-offset', Math.ceil(header.getBoundingClientRect().height) + 'px');
}

for (const link of homeLinks) {
  link.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (location.pathname !== '/' || location.search) return;
    event.preventDefault();
    if (location.hash) history.pushState(null, '', '/');
    home.focus({preventScroll:true});
    window.scrollTo({top:0, behavior:'instant'});
  });
}

measureHeader();
new ResizeObserver(measureHeader).observe(header);
labelNavigation();
new MutationObserver(labelNavigation).observe(document.documentElement, {attributes:true, attributeFilter:['lang']});
