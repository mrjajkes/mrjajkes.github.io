const tiles = [...document.querySelectorAll('#works .tile')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const compactMotion = matchMedia('(max-width: 680px), (pointer: coarse)');
const directions = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1]
};

document.querySelector('.works-page').addEventListener('keydown', event => {
  const tile = event.target.closest('.tile');
  if (!tile || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  if (event.key === 'Enter' && tile.hasAttribute('data-key-focus')) {
    event.preventDefault();
    if (!event.repeat) tile.click();
    return;
  }

  const direction = directions[event.key];
  if (!direction) return;

  const [x, y] = direction;
  const from = tile.getBoundingClientRect();
  let nearest = null;
  let best = Infinity;

  for (const candidate of tiles) {
    const to = candidate.getBoundingClientRect();
    const dx = to.left - from.left + (to.width - from.width) / 2;
    const dy = to.top - from.top + (to.height - from.height) / 2;
    const forward = dx * x + dy * y;
    const across = Math.abs(dx * y + dy * x);
    if (forward <= 1 || across > forward * 1.6) continue;

    const score = forward + across * 1.5;
    if (score < best) {
      best = score;
      nearest = candidate;
    }
  }

  if (!nearest) return;
  event.preventDefault();
  delete tile.dataset.keyFocus;
  nearest.focus({ preventScroll: true });
  nearest.dataset.keyFocus = '';
  nearest.addEventListener('blur', () => delete nearest.dataset.keyFocus, { once: true });
  nearest.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
});

for (const tile of tiles) {
  const img = tile.querySelector('img');
  if (img.complete) continue;
  tile.toggleAttribute('data-image-loading', true);
  const ready = () => tile.removeAttribute('data-image-loading');
  img.addEventListener('load', ready, { once: true });
  img.addEventListener('error', ready, { once: true });
}

const collectionEntrance = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    collectionEntrance.unobserve(entry.target);
    if (reducedMotion.matches || document.documentElement.hasAttribute('data-entering')) continue;

    const compact = compactMotion.matches;
    const group = entry.target;
    group.animate([
      { opacity: compact ? 0.72 : 0.55, transform: compact ? 'none' : 'translateY(8px)' },
      { opacity: 1, transform: 'none' }
    ], { duration: compact ? 230 : 300, easing: 'cubic-bezier(.2,.72,.24,1)' });
  }
}, { threshold: 0.08 });

document.querySelectorAll('.works-group').forEach(group => collectionEntrance.observe(group));
