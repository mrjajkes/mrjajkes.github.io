const dialog = document.querySelector('#lightbox');
const image = dialog.querySelector('img');
const caption = dialog.querySelector('#lightbox-caption');
const figure = caption.closest('figure');
const player = dialog.hasAttribute('data-art-zoom') ? document.querySelector('#audio-player') : null;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const canMorph =
  typeof document.startViewTransition === 'function' && !reduceMotion.matches;

const groups = new Map();

let active = null;
let opener = null;
let token = 0;     // guards async full-size upgrades against fast navigation

export function register(name, items) {
  groups.set(name, items);
  if (dialog.hasAttribute('data-art-zoom') && history.state?.draftArtwork?.group === name) {
    restoreDraftArtwork(history.state.draftArtwork);
  }
}

function paint(index) {
  const items = groups.get(active.group);
  active.index = (index + items.length) % items.length;

  const item = items[active.index];
  const stamp = ++token;
  const source = active.index === active.source ? opener?.querySelector('img')?.currentSrc : '';
  const thumb = source || item.thumb;
  image.loading = 'eager';
  image.src = thumb;
  image.alt = item.alt;
  caption.textContent =
    `${String(active.index + 1).padStart(2, '0')} / ` +
    `${String(items.length).padStart(2, '0')} · ${item.title}`;

  if (item.full && new URL(item.full, document.baseURI).href !== thumb) {
    const hires = new Image();
    hires.decoding = 'async';
    hires.onload = () => {
      if (stamp === token) image.src = item.full;
    };
    hires.src = item.full;
  }
}

let draftZoom = false;
let movingArt;
let closingArt = false;
let leavingArtHistory = false;

function artworkBounds(art) {
  const box = art?.getBoundingClientRect();
  if (!art?.complete || !art.naturalWidth || !box.width || !box.height) return null;

  const scale = Math.min(box.width / art.naturalWidth, box.height / art.naturalHeight);
  const width = art.naturalWidth * scale;
  const height = art.naturalHeight * scale;
  return {
    left: box.left + (box.width - width) / 2,
    top: box.top + (box.height - height) / 2,
    width,
    height
  };
}

function zoomArt(from, to, onFinish) {
  if (reduceMotion.matches || !from || !to) return false;

  const widthScale = from.width / to.width;
  const heightScale = from.height / to.height;
  if (Math.abs(widthScale / heightScale - 1) > 0.02) return false;

  const scale = Math.min(widthScale, heightScale);
  const left = from.left + (from.width - to.width * scale) / 2;
  const top = from.top + (from.height - to.height * scale) / 2;

  const copy = image.cloneNode();
  copy.alt = '';
  copy.className = 'art-zoom-copy';
  Object.assign(copy.style, {
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`
  });
  dialog.append(copy);
  image.style.visibility = 'hidden';

  const animation = copy.animate([
    { transform: `translate(${left - to.left}px, ${top - to.top}px) scale(${scale})` },
    { transform: 'none' }
  ], { duration: onFinish ? 280 : 390, easing: 'cubic-bezier(.2,.72,.24,1)' });
  movingArt = animation;

  const cleanup = () => {
    copy.remove();
    if (movingArt === animation) {
      movingArt = null;
      image.style.visibility = '';
    }
  };
  animation.oncancel = cleanup;
  animation.onfinish = () => {
    cleanup();
    onFinish?.();
  };
  return true;
}

export function open(groupName, index, trigger, restoring = false) {
  const items = groups.get(groupName);
  if (!items || !items.length) return;

  const source = restoring ? history.state?.draftArtwork?.source ?? index : index;
  active = { group: groupName, index, source };
  opener = trigger ?? null;
  draftZoom = dialog.hasAttribute('data-art-zoom');

  if (draftZoom) {
    if (!restoring) {
      const state = { ...history.state, draftArtwork: { group: groupName, index, source: index } };
      if (history.state?.draftArtwork) history.replaceState(state, '');
      else history.pushState(state, '');
    }
    const from = source === index ? artworkBounds(trigger?.querySelector('img')) : null;
    paint(index);
    if (!dialog.open) {
      if (player && !player.hidden) dialog.append(player);
      dialog.showModal();
    }
    const to = artworkBounds(image);
    dialog.setAttribute('data-art-visible', '');
    if (!zoomArt(from, to) && !reduceMotion.matches) {
      image.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 230 });
    }
    return;
  }

  if (!canMorph || !trigger) {
    paint(index);
    if (!dialog.open) dialog.showModal();
    return;
  }
  trigger.style.viewTransitionName = 'art-morph';

  const transition = document.startViewTransition(() => {
    trigger.style.viewTransitionName = '';
    image.style.viewTransitionName = 'art-morph';
    paint(index);
    if (!dialog.open) dialog.showModal();
  });

  transition.finished.finally(() => {
    image.style.viewTransitionName = '';
    trigger.style.viewTransitionName = '';
  });
}

function step(delta) {
  if (closingArt || leavingArtHistory) return;
  movingArt?.cancel();
  paint(active.index + delta);
  const entry = history.state?.draftArtwork;
  if (draftZoom && entry) {
    history.replaceState({ ...history.state, draftArtwork: { ...entry, index: active.index } }, '');
  }
}

function close() {
  if (draftZoom) {
    if (closingArt || leavingArtHistory) return;
    if (history.state?.draftArtwork) {
      leavingArtHistory = true;
      history.back();
      return;
    }
    const from = artworkBounds(movingArt?.effect.target ?? image);
    const to = active.index === active.source ? artworkBounds(opener?.querySelector('img')) : null;
    movingArt?.cancel();
    movingArt = null;
    image.style.visibility = '';
    closingArt = true;
    dialog.removeAttribute('data-art-visible');
    if (reduceMotion.matches) {
      dialog.close();
    } else if (!zoomArt(from, to, () => dialog.close())) {
      movingArt = image.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' });
      movingArt.onfinish = () => dialog.close();
    }
    return;
  }

  if (!canMorph || !opener) {
    dialog.close();
    return;
  }

  const trigger = opener;
  image.style.viewTransitionName = 'art-morph';

  const transition = document.startViewTransition(() => {
    image.style.viewTransitionName = '';
    trigger.style.viewTransitionName = 'art-morph';
    dialog.close();
  });

  transition.finished.finally(() => {
    trigger.style.viewTransitionName = '';
  });
}

function restoreDraftArtwork(entry) {
  if (!entry || dialog.open || !groups.has(entry.group)) return;
  const selector = entry.group === 'works' ? '#works .tile' : '#feed-grid button.tile';
  const trigger = document.querySelectorAll(selector)[entry.source];
  if (trigger?.getClientRects().length) open(entry.group, entry.index, trigger, true);
}

if (dialog.hasAttribute('data-art-zoom')) {
  window.addEventListener('popstate', event => {
    leavingArtHistory = false;
    const entry = event.state?.draftArtwork;
    if (entry) restoreDraftArtwork(entry);
    else if (draftZoom && dialog.open) close();
  });
}

dialog.querySelector('.previous').addEventListener('click', () => step(-1));
dialog.querySelector('.next').addEventListener('click', () => step(1));
dialog.querySelector('.lightbox-close').addEventListener('click', close);
let pressedOutsideArt = false;
dialog.addEventListener('pointerdown', event => {
  pressedOutsideArt = event.target === dialog || event.target === figure;
});
dialog.addEventListener('click', event => {
  const outsideArt = event.target === dialog || event.target === figure;
  if (draftZoom ? pressedOutsideArt && outsideArt : event.target === dialog) close();
  pressedOutsideArt = false;
});

dialog.addEventListener('keydown', event => {
  if (player?.contains(event.target)) return;
  if (event.key === 'ArrowLeft') step(-1);
  if (event.key === 'ArrowRight') step(1);
});
dialog.addEventListener('cancel', event => {
  if (!draftZoom) return;
  event.preventDefault();
  close();
});
dialog.addEventListener('close', () => {
  token++; // cancel any in-flight full-size upgrade
  if (draftZoom) {
    movingArt?.cancel();
    movingArt = null;
    closingArt = false;
    dialog.removeAttribute('data-art-visible');
    image.style.visibility = '';
    if (dialog.contains(player)) dialog.before(player);
    if (opener?.offsetParent) opener.focus({ preventScroll: true });
  } else {
    opener?.focus();
  }
});

let touchStart = null;

dialog.addEventListener(
  'touchstart',
  event => {
    touchStart = player?.contains(event.target) ? null : event.touches[0]?.clientX ?? null;
  },
  { passive: true }
);

dialog.addEventListener(
  'touchend',
  event => {
    if (touchStart === null) return;
    const distance = (event.changedTouches[0]?.clientX ?? touchStart) - touchStart;
    if (Math.abs(distance) > 45) step(distance < 0 ? 1 : -1);
    touchStart = null;
  },
  { passive: true }
);
