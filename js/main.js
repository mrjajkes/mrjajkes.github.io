import { register, open } from './lightbox.js?v=4';

const tiles = [...document.querySelectorAll('#works .tile')];

register(
  'works',
  tiles.map(tile => ({
    thumb: tile.querySelector('img').src,
    full: tile.dataset.image,
    alt: tile.querySelector('img').alt,
    title: tile.dataset.title
  }))
);

tiles.forEach((tile, index) => {
  tile.addEventListener('click', () => open('works', index, tile));
});


const revealed = new WeakSet();

const revealObserver = new IntersectionObserver(
  entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting || revealed.has(entry.target)) continue;
      revealed.add(entry.target);
      entry.target.classList.add('in');
      revealObserver.unobserve(entry.target);
    }
  },
  { rootMargin: '0px 0px -8% 0px', threshold: 0.05 }
);

export function observeReveals(root = document) {
  const targets = [...root.querySelectorAll('.reveal')];
  targets.forEach((el, i) => {
    if (!el.style.getPropertyValue('--i')) {
      el.style.setProperty('--i', String(i % 8));
    }
    revealObserver.observe(el);
  });
}

observeReveals();
