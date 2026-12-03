const dialog = document.querySelector('#lightbox');
const image = dialog.querySelector('img');
const caption = dialog.querySelector('#lightbox-caption');
const figure = caption.closest('figure');
const artStage = image.closest('.lightbox-art');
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

function paint(index, upgrade = true) {
  const items = groups.get(active.group);
  active.index = (index + items.length) % items.length;

  const item = items[active.index];
  const stamp = ++token;
  const source = active.index === active.source ? opener?.querySelector('img')?.currentSrc : '';
  const thumb = source || item.thumb;
  image.loading = 'eager';
  image.src = thumb;
  image.alt = item.alt;
  if (Number.isFinite(item.ratio) && item.ratio > 0) {
    image.style.setProperty('--art-ratio', item.ratio);
  } else {
    image.style.removeProperty('--art-ratio');
  }
  caption.textContent =
    `${String(active.index + 1).padStart(2, '0')} / ` +
    `${String(items.length).padStart(2, '0')} · ${item.title}`;

  const artwork = { full: item.full, thumb, stamp };
  if (upgrade) upgradeArtwork(artwork);
  return artwork;
}

function upgradeArtwork({ full, thumb, stamp }) {
  if (!full || new URL(full, document.baseURI).href === thumb) return;

  const original = new Image();
  original.src = full;
  original.decode().then(() => {
    if (stamp === token && dialog.open && !closingArt) image.src = full;
  }).catch(() => {
    // The preview stays available if the original fails to load.
  });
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

function artworkFrame(rest, frame) {
  const scale = Math.min(frame.width / rest.width, frame.height / rest.height);
  const x = frame.left - rest.left + (frame.width - rest.width * scale) / 2;
  const y = frame.top - rest.top + (frame.height - rest.height * scale) / 2;
  return { transformOrigin: 'top left', transform: `translate(${x}px, ${y}px) scale(${scale})` };
}

function zoomArt(from, to, { closing = false, finish } = {}) {
  const rest = artworkBounds(image);
  if (reduceMotion.matches || !from || !to || !rest) return false;

  const ratioChange = (from.width / from.height) / (to.width / to.height);
  if (Math.abs(ratioChange - 1) > 0.02) return false;

  const animation = image.animate([artworkFrame(rest, from), artworkFrame(rest, to)], {
    duration: closing ? 220 : 285,
    easing: 'cubic-bezier(.2,.72,.24,1)',
    fill: closing ? 'forwards' : 'backwards'
  });

  movingArt = animation;
  animation.onfinish = () => {
    if (movingArt !== animation) return;
    if (!closing) movingArt = null;
    finish?.();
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
    image.style.visibility = 'hidden';
    const artwork = paint(index, false);

    if (!dialog.open) {
      if (player && !player.hidden) dialog.append(player);
      dialog.showModal();
    }

    // Let the backdrop start from its transparent state.
    getComputedStyle(dialog, '::backdrop').backgroundColor;
    dialog.setAttribute('data-art-visible', '');

    const showPreview = () => {
      if (artwork.stamp !== token || !dialog.open || closingArt || leavingArtHistory) return;
      image.style.visibility = '';

      if (!zoomArt(from, artworkBounds(image), { finish: () => upgradeArtwork(artwork) })) {
        if (!reduceMotion.matches) image.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
        upgradeArtwork(artwork);
      }
    };

    image.decode().then(showPreview, showPreview);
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
  movingArt = null;
  image.style.visibility = '';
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
    const from = image.style.visibility === 'hidden' ? null : artworkBounds(image);
    const to = active.index === active.source ? artworkBounds(opener?.querySelector('img')) : null;
    movingArt?.cancel();
    movingArt = null;
    closingArt = true;
    dialog.removeAttribute('data-art-visible');
    if (reduceMotion.matches) {
      dialog.close();
    } else if (!zoomArt(from, to, { closing: true, finish: () => dialog.close() })) {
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
  pressedOutsideArt = event.target === dialog || event.target === figure || event.target === artStage;
});
dialog.addEventListener('click', event => {
  const outsideArt = event.target === dialog || event.target === figure || event.target === artStage;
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
