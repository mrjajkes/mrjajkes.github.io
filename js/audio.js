const audio = document.querySelector('#catalog-audio');
const player = document.querySelector('#audio-player');
const toggle = player?.querySelector('.audio-toggle');
const toggleIcon = toggle?.querySelector('span');
const title = document.querySelector('#audio-title');
const status = document.querySelector('#audio-status');
const progress = document.querySelector('#audio-progress');
const volume = document.querySelector('#audio-volume');
const mute = document.querySelector('#audio-mute');
const volumeOn = mute?.querySelector('.volume-on');
const volumeOff = mute?.querySelector('.volume-off');
const time = document.querySelector('#audio-time');
const tracks = [...document.querySelectorAll('.track[data-audio]')];

const playIcon = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.25v9.5l7.25-4.75L5 3.25Z" fill="currentColor"/></svg>';
const pauseIcon = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3.25h3v9.5H4v-9.5Zm5 0h3v9.5H9v-9.5Z" fill="currentColor"/></svg>';

const setPlaybackIcon = (element, playing) => {
  element.innerHTML = playing ? pauseIcon : playIcon;
};

if (audio && player && toggle && toggleIcon && title && status && progress && volume &&
    mute && volumeOn && volumeOff && time) {
  let activeTrack = null;
  let playRequest = 0;
  let scrubPosition = null;
  let seekPosition = null;
  let waiting = false;
  let failed = false;
  let bufferingTimer;

  let storedVolume = null;
  try {
    storedVolume = localStorage.getItem('mrjajkes-volume');
  } catch {
    // Playback still works with storage disabled.
  }
  const savedVolume = Number(storedVolume);
  audio.volume = storedVolume !== null && Number.isFinite(savedVolume) && savedVolume >= 0 && savedVolume <= 1
    ? savedVolume
    : Number(volume.value);
  volume.value = String(audio.volume);

  const formatTime = seconds => {
    if (!Number.isFinite(seconds)) return '0:00';
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  };

  const updateState = () => {
    const playing = !audio.paused;
    const label = playing ? 'Pause current track' : 'Play current track';
    if (toggle.getAttribute('aria-label') !== label || !toggleIcon.querySelector('svg')) {
      setPlaybackIcon(toggleIcon, playing);
      toggle.setAttribute('aria-label', label);
    }

    for (const track of tracks) {
      const current = track === activeTrack && playing;
      if (track.getAttribute('aria-pressed') === String(current)) continue;
      track.setAttribute('aria-pressed', String(current));
      setPlaybackIcon(track.querySelector('.track-action'), current);
    }
  };

  const updateVolume = () => {
    const muted = audio.muted || audio.volume === 0;
    mute.setAttribute('aria-pressed', String(muted));
    mute.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
    volumeOn.hidden = muted;
    volumeOff.hidden = !muted;
    volume.value = String(audio.volume);
    volume.style.setProperty('--range-fill', `${muted ? 0 : audio.volume * 100}%`);
  };

  const trackDuration = () =>
    audio.currentSrc === audio.src && Number.isFinite(audio.duration) ? audio.duration : 0;

  const updateProgress = () => {
    const duration = trackDuration();
    const requested = scrubPosition ?? seekPosition;
    const elapsed = requested === null ? (duration ? audio.currentTime : 0) : duration * requested / 100;
    const percent = requested ?? (duration ? elapsed / duration * 100 : 0);
    const position = String(Math.round(percent * 10) / 10);
    const fill = `${position}%`;
    const clock = `${formatTime(elapsed)} / ${formatTime(duration)}`;

    if (progress.value !== position) progress.value = position;
    if (progress.style.getPropertyValue('--range-fill') !== fill) {
      progress.style.setProperty('--range-fill', fill);
    }
    if (time.value !== clock) time.value = clock;
  };

  const updateStatus = () => {
    const text = failed ? 'Press play to retry'
      : player.hasAttribute('data-buffering') ? 'Loading'
      : audio.ended ? 'Finished'
      : activeTrack && audio.paused ? 'Paused' : '';
    if (status.textContent !== text) status.textContent = text;
  };

  const updateBuffering = () => {
    const busy = activeTrack && !failed && (seekPosition !== null || audio.seeking ||
      (!audio.paused && (waiting || audio.readyState < audio.HAVE_FUTURE_DATA)));

    if (!busy) {
      clearTimeout(bufferingTimer);
      bufferingTimer = undefined;
      player.removeAttribute('data-buffering');
    } else if (bufferingTimer === undefined && !player.hasAttribute('data-buffering')) {
      bufferingTimer = setTimeout(() => {
        bufferingTimer = undefined;
        player.setAttribute('data-buffering', '');
        updateStatus();
      }, 240);
    }
    updateStatus();
  };

  const commitSeek = () => {
    const duration = trackDuration();
    if (seekPosition === null || !duration || audio.error) return;

    const target = duration * seekPosition / 100;
    for (let i = 0; i < audio.seekable.length; i++) {
      if (target + 0.1 < audio.seekable.start(i) || target - 0.1 > audio.seekable.end(i)) continue;
      audio.currentTime = Math.min(audio.seekable.end(i), Math.max(audio.seekable.start(i), target));
      seekPosition = null;
      break;
    }
  };

  const play = async () => {
    const request = ++playRequest;
    failed = false;
    if (audio.error) {
      seekPosition ??= Number(progress.value) || null;
      audio.load();
    }

    try {
      const started = audio.play();
      updateState();
      updateBuffering();
      await started;
    } catch (error) {
      if (request !== playRequest || error.name === 'AbortError') return;
      failed = true;
      updateState();
      updateBuffering();
    }
  };

  const playTrack = track => {
    activeTrack = track;
    scrubPosition = null;
    seekPosition = null;
    waiting = false;
    audio.src = track.dataset.audio;
    title.textContent = track.dataset.title;
    player.hidden = false;
    updateProgress();
    return play();
  };

  const togglePlayback = () => {
    if (!activeTrack) return;
    if (audio.paused || audio.error || failed) {
      void play();
    } else {
      playRequest++;
      audio.pause();
    }
  };

  for (const track of tracks) {
    track.addEventListener('click', () => {
      if (track === activeTrack) togglePlayback();
      else void playTrack(track);
    });
  }

  toggle.addEventListener('click', togglePlayback);

  progress.addEventListener('input', () => {
    scrubPosition = Number(progress.value);
    updateProgress();
  });

  progress.addEventListener('change', () => {
    seekPosition = Number(progress.value);
    scrubPosition = null;
    commitSeek();
    updateProgress();
    updateBuffering();
  });

  progress.addEventListener('pointercancel', () => {
    scrubPosition = null;
    updateProgress();
  });

  volume.addEventListener('input', () => {
    audio.volume = Number(volume.value);
    if (audio.volume > 0) audio.muted = false;
    try {
      localStorage.setItem('mrjajkes-volume', volume.value);
    } catch {
      // Keep using the volume set for this page.
    }
  });

  mute.addEventListener('click', () => {
    audio.muted = !audio.muted;
  });

  for (const event of ['play', 'pause', 'loadstart', 'seeking', 'seeked', 'stalled']) {
    audio.addEventListener(event, () => {
      updateState();
      updateBuffering();
    });
  }
  audio.addEventListener('waiting', () => {
    waiting = !audio.paused;
    updateBuffering();
  });
  audio.addEventListener('playing', () => {
    waiting = false;
    updateBuffering();
  });
  audio.addEventListener('error', () => {
    if (!audio.error) return;
    failed = true;
    updateState();
    updateBuffering();
  });
  audio.addEventListener('ended', () => {
    if (!audio.ended) return;
    const nextTrack = activeTrack?.closest('li')?.nextElementSibling?.querySelector('.track[data-audio]');
    if (nextTrack) {
      void playTrack(nextTrack);
    } else {
      waiting = false;
      seekPosition = null;
      updateState();
      updateBuffering();
    }
  });
  audio.addEventListener('volumechange', updateVolume);
  for (const event of ['loadedmetadata', 'progress', 'canplay']) {
    audio.addEventListener(event, () => {
      commitSeek();
      updateProgress();
      updateBuffering();
    });
  }
  audio.addEventListener('timeupdate', updateProgress);

  updateState();
  updateProgress();
  updateVolume();
}
