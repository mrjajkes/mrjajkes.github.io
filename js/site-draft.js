import './main.js?v=6';

const menu = document.querySelector('.draft-menu');
const links = [...menu.querySelectorAll('a')];
const pages = links.map(link => document.querySelector(link.hash));
const music = document.querySelector('#music');
const library = document.querySelector('#album-library');
const libraryFeature = library.querySelector('.library-lead');
const libraryShelves = library.querySelector('.library-shelves');
const siteRoot = document.documentElement;
const albums = [...music.querySelectorAll('.album-detail')];
const choices = [...music.querySelectorAll('button.album-choice')];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const compactMotion = matchMedia('(max-width: 680px), (pointer: coarse)');
const positions = new Map();
const updatesGrid = document.querySelector('#info #feed-grid');
const updatesObserver = updatesGrid && 'IntersectionObserver' in window
  ? new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    updatesGrid.removeAttribute('data-dimmed');
    observer.disconnect();
  }, { rootMargin: `0px 0px -${Math.round(innerHeight * 0.35)}px 0px` })
  : null;
let activePage;
let activeAlbum;
let activeChoice;
let openingChoice;
let lastHash;
let libraryPosition = 0;
let libraryEntranceStarted = false;
let pageAnimation;
let coverAnimation;
let detailAnimation;

history.scrollRestoration = 'manual';

function decodeVisibleImages(container) {
  const openingImages = [...container.querySelectorAll('img')].filter(image => {
    const rect = image.getBoundingClientRect();
    return rect.width && rect.bottom > 0 && rect.top < innerHeight;
  }).slice(0, compactMotion.matches ? 3 : 4);

  return Promise.allSettled(openingImages.map(image => {
    image.loading = 'eager';
    return image.decode();
  }));
}

function after(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function revealMusicLibrary() {
  if (libraryEntranceStarted) return;
  libraryEntranceStarted = true;

  const animate = !reduceMotion.matches;
  const shelvesReady = animate
    ? Promise.race([decodeVisibleImages(libraryShelves), after(420)])
    : null;

  if (animate) await Promise.race([decodeVisibleImages(libraryFeature), after(300)]);
  library.removeAttribute('data-awaiting-feature');
  if (activePage === music && !activeAlbum) siteRoot.removeAttribute('data-entering');

  if (animate) await Promise.all([shelvesReady, after(150)]);
  library.removeAttribute('data-awaiting-shelves');
}

function scrollToPosition(top) {
  window.scrollTo({ top, behavior: 'instant' });
}

function choiceCover(choice) {
  return choice?.querySelector('img') ?? choice?.closest('.library-lead')?.querySelector('.library-lead-cover');
}

function resizeCover(from, image) {
  if (!from?.width || !image || reduceMotion.matches || from.bottom <= 0 || from.top >= innerHeight) return;
  const to = image.getBoundingClientRect();
  if (!to.width) return;

  const x = from.left + from.width / 2 - (to.left + to.width / 2);
  const y = from.top + from.height / 2 - (to.top + to.height / 2);
  coverAnimation = image.animate([
    { transformOrigin: 'center', transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})` },
    { transformOrigin: 'center', transform: 'none' }
  ], { duration: compactMotion.matches ? 170 : 260, easing: 'cubic-bezier(.2,.72,.24,1)' });
}

function syncRoute() {
  const hash = location.hash;
  if (hash === lastHash) return;
  lastHash = hash;

  const anchor = document.getElementById(hash.slice(1) === 'sound' ? 'music' : hash.slice(1));
  const nextPage = anchor?.closest('.draft-page') ?? pages[0];
  const nextAlbum = albums.includes(anchor) ? anchor : null;
  const changedPage = activePage !== nextPage;
  const nextChoice = openingChoice ?? choices.find(choice => choice.getAttribute('aria-controls') === nextAlbum?.id);
  const previousChoice = activeChoice;
  openingChoice = null;
  const movedAlbum = nextAlbum !== activeAlbum;
  const restoreFocus = activePage?.contains(document.activeElement);
  let fromCover;

  if (activePage && changedPage) {
    positions.set(activePage, activePage === music && activeAlbum ? libraryPosition : scrollY);
    pageAnimation?.cancel();
    document.querySelector('#lightbox[open]')?.close();
  }

  if (activePage === music && nextPage === music && movedAlbum) {
    if (!activeAlbum && nextAlbum) {
      libraryPosition = scrollY;
      fromCover = choiceCover(nextChoice)?.getBoundingClientRect();
    } else if (activeAlbum && !nextAlbum) {
      fromCover = activeAlbum.querySelector('.album-cover').getBoundingClientRect();
    }
  }

  if (movedAlbum || changedPage) {
    coverAnimation?.cancel();
    detailAnimation?.cancel();
  }

  for (const [index, page] of pages.entries()) {
    page.hidden = page !== nextPage;
    if (page === nextPage) links[index].setAttribute('aria-current', 'page');
    else links[index].removeAttribute('aria-current');
  }

  library.hidden = Boolean(nextAlbum);
  for (const album of albums) {
    album.hidden = album !== nextAlbum;
  }
  for (const choice of choices) {
    choice.setAttribute('aria-expanded', String(choice.getAttribute('aria-controls') === nextAlbum?.id));
  }
  document.body.dataset.page = nextPage.id;
  document.body.style.setProperty('--album-tint', nextAlbum?.dataset.tint ?? 'var(--void)');

  if (nextAlbum) {
    if (movedAlbum || changedPage) scrollToPosition(0);
  } else if (nextPage === music && movedAlbum && !changedPage) {
    scrollToPosition(libraryPosition);
  } else if (anchor && anchor !== nextPage) {
    anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
  } else if (changedPage) {
    scrollToPosition(positions.get(nextPage) ?? 0);
  }

  if (changedPage && activePage && !reduceMotion.matches) {
    const direction = Math.sign(pages.indexOf(nextPage) - pages.indexOf(activePage));
    const compact = compactMotion.matches;
    pageAnimation = nextPage.animate([
      { opacity: compact ? 0.64 : 0.84, transform: compact ? 'none' : `translateX(${direction * 10}px)` },
      { opacity: 1, transform: 'none' }
    ], { duration: 200, easing: 'cubic-bezier(.2,.75,.25,1)' });
  }

  if (nextAlbum && movedAlbum) {
    nextAlbum.querySelector('.album-back').focus({ preventScroll: true });
    resizeCover(fromCover, nextAlbum.querySelector('.album-cover'));
    if (!changedPage && !reduceMotion.matches) {
      const compact = compactMotion.matches;
      const details = nextAlbum.querySelector(compact ? '.album-layout' : '.album-content');
      detailAnimation = details.animate([
        { opacity: compact ? 0.64 : 0.75, transform: compact ? 'none' : 'translateX(8px)' },
        { opacity: 1, transform: 'none' }
      ], { duration: 200, easing: 'ease-out' });
    }
  } else if (previousChoice && nextPage === music && movedAlbum) {
    previousChoice.focus({ preventScroll: true });
    resizeCover(fromCover, choiceCover(previousChoice));
    if (!changedPage && !reduceMotion.matches && !library.hasAttribute('data-awaiting-shelves')) {
      const compact = compactMotion.matches;
      const incoming = compact ? library : libraryShelves;
      detailAnimation = incoming.animate([
        { opacity: compact ? 0.64 : 0.82 },
        { opacity: 1 }
      ], { duration: 200, easing: 'ease-out' });
    }
  } else if (changedPage && restoreFocus) {
    links[pages.indexOf(nextPage)].focus({ preventScroll: true });
  }

  activePage = nextPage;
  activeAlbum = nextAlbum;
  activeChoice = nextChoice;
  syncCielvernCity();

  if (activePage === music && !activeAlbum) void revealMusicLibrary();

  if (changedPage) {
    updatesObserver?.disconnect();
    if (nextPage.id === 'info') {
      if (updatesObserver) {
        updatesGrid.setAttribute('data-dimmed', '');
        updatesObserver.observe(updatesGrid);
      }
      import('./bluesky.js?v=7').catch(() => {
        updatesGrid.textContent = 'Updates are unavailable.';
        updatesGrid.setAttribute('aria-busy', 'false');
      });
    }
  }
}

function navigate(hash, state = null) {
  if (hash === location.hash) return;
  history.pushState(state, '', hash);
  syncRoute();
}

menu.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;

  event.preventDefault();
  if (link.hash !== `#${activePage?.id}` || activeAlbum) navigate(link.hash);
});

music.addEventListener('click', event => {
  const choice = event.target.closest('button.album-choice');
  if (choice) {
    openingChoice = choice;
    navigate(`#${choice.getAttribute('aria-controls')}`, { fromLibrary: true });
  }

  if (event.target.closest('.album-back')) {
    if (history.state?.fromLibrary) history.back();
    else {
      history.replaceState(null, '', '#music');
      syncRoute();
    }
  }
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || !activeAlbum || document.querySelector('#lightbox[open]')) return;
  event.preventDefault();
  activeAlbum.querySelector('.album-back').click();
});

const audio = document.querySelector('#catalog-audio');
const player = document.querySelector('#audio-player');
const playerCover = document.querySelector('#audio-cover');
const playerRelease = document.querySelector('#audio-release');
const tracksBySource = new Map(
  [...music.querySelectorAll('.track[data-audio]')].map(track => [
    new URL(track.dataset.audio, document.baseURI).href, track
  ])
);
const cielvernAlbum = document.querySelector('#album-cielvern');
const cielvernCity = document.querySelector('.cielvern-city');
const cielvernControl = music.querySelector('.library-play');
const cielvernPlaySymbol = cielvernControl.querySelector('.library-play-symbol');
const cielvernPauseSymbol = cielvernControl.querySelector('.library-pause-symbol');
const cielvernFirstTrack = cielvernAlbum.querySelector('.track[data-audio]');
let cityLoading;

function syncCielvernCity() {
  if (activeAlbum !== cielvernAlbum) return;
  cielvernCity.hidden = false;

  cityLoading ??= Promise.all([...cielvernCity.children].map(async layer => {
    const image = new Image();
    image.src = layer.dataset.art;
    await image.decode();
    layer.style.setProperty('--city-art', `url("${image.src}")`);
  })).then(() => {
    cielvernCity.setAttribute('data-ready', '');
  }).catch(() => {
    cityLoading = undefined;
  });

  if (!audio.paused && audio.readyState >= audio.HAVE_FUTURE_DATA &&
      cielvernAlbum.contains(tracksBySource.get(audio.currentSrc))) {
    cielvernCity.setAttribute('data-revealed', '');
  }
}

audio.addEventListener('playing', syncCielvernCity);

cielvernControl.addEventListener('click', () => {
  const track = tracksBySource.get(audio.src);
  const current = !audio.ended && cielvernAlbum.contains(track);

  if (current && track.getAttribute('aria-pressed') === 'true') {
    track.click();
    return;
  }

  (current ? track : cielvernFirstTrack).click();
  openingChoice = cielvernControl;
  navigate(`#${cielvernAlbum.id}`, { fromLibrary: true });
});

function syncCielvernControl() {
  const track = tracksBySource.get(audio.src);
  const current = !audio.ended && cielvernAlbum.contains(track);
  const playing = current && track.getAttribute('aria-pressed') === 'true';
  cielvernPlaySymbol.toggleAttribute('hidden', playing);
  cielvernPauseSymbol.toggleAttribute('hidden', !playing);
  cielvernControl.setAttribute('aria-label',
    playing ? 'Pause Cielvern' : current ? 'Resume Cielvern' : 'Play Cielvern from the first track');
}

player.addEventListener('playbackchange', syncCielvernControl);

let playingTrack;
const skipButtons = [...player.querySelectorAll('.audio-skip')];

function adjacentTrack(direction) {
  const item = playingTrack?.closest('li');
  const sibling = direction === 'previous' ? item?.previousElementSibling : item?.nextElementSibling;
  return sibling?.querySelector('.track[data-audio]');
}

for (const button of skipButtons) {
  button.addEventListener('click', () => adjacentTrack(button.dataset.skip)?.click());
}

function updatePlayback() {
  const track = tracksBySource.get(audio.src);
  if (!track) return;

  if (track !== playingTrack) {
    playingTrack?.removeAttribute('data-current-track');
    playingTrack = track;
    track.setAttribute('data-current-track', '');
    for (const button of skipButtons) button.disabled = !adjacentTrack(button.dataset.skip);
    const album = track.closest('.album-detail');
    playerCover.src = album.querySelector('.album-cover').src;
    playerRelease.href = `#${album.id}`;
    playerRelease.setAttribute('aria-label', `${track.dataset.title}, open release`);
    player.style.setProperty('--playing-tint', album.dataset.tint);
  }
}

for (const event of ['loadstart', 'play']) {
  audio.addEventListener(event, updatePlayback);
}

playerRelease.addEventListener('click', event => {
  if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  navigate(playerRelease.hash, activePage === music && !activeAlbum ? { fromLibrary: true } : null);
});

window.addEventListener('popstate', syncRoute);
window.addEventListener('hashchange', syncRoute);
reduceMotion.addEventListener('change', () => {
  pageAnimation?.cancel();
  coverAnimation?.cancel();
  detailAnimation?.cancel();
});
syncRoute();

if (siteRoot.hasAttribute('data-entering') && (activePage !== music || activeAlbum)) {
  decodeVisibleImages(activeAlbum ?? activePage).then(() => siteRoot.removeAttribute('data-entering'));
}
