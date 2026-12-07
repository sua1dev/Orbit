'use strict';
const options = new URLSearchParams(location.search);
document.documentElement.dataset.theme = options.get('theme') === 'dark' ? 'dark' : 'light';
document.getElementById('host').textContent = options.get('host') || '웹페이지';
document.getElementById('stay').addEventListener('click', () => window.siteDecision.choose(false));
document.getElementById('leave').addEventListener('click', () => window.siteDecision.choose(true));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.preventDefault(); window.siteDecision.choose(false); }
  if (event.key === 'Tab') {
    event.preventDefault();
    document.getElementById(document.activeElement.id === 'stay' ? 'leave' : 'stay').focus();
  }
});
