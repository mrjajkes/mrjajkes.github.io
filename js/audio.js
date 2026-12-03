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
  let scrub = null;
  let scrubPosition = null;
  let seekPosition = null;
  let seekTimer;
  let resumeAfterScrub = false;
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

  const isPlaying = () => resumeAfterScrub || !audio.paused;

  const updateState = () => {
    const playing = isPlaying();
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
    player.dispatchEvent(new Event('playbackchange'));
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
      : activeTrack && !isPlaying() ? 'Paused' : '';
    if (status.textContent !== text) status.textContent = text;
  };

  const updateBuffering = () => {
    const busy = activeTrack && scrub?.track !== activeTrack && !failed &&
      (seekPosition !== null || audio.seeking || (isPlaying() && audio.readyState < audio.HAVE_FUTURE_DATA));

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
    if (scrub?.track === activeTrack) return;

    if (seekPosition !== null) {
      const duration = trackDuration();
      if (!duration || audio.error) return;

      const target = duration * seekPosition / 100;
      const ranges = audio.seekable;
      for (let i = 0; i < ranges.length; i++) {
        const start = ranges.start(i);
        const end = ranges.end(i);
        if (target + 0.1 < start || target - 0.1 > end) continue;

        audio.currentTime = Math.min(end, Math.max(start, target));
        seekPosition = null;
        break;
      }
      if (seekPosition !== null) return;
    }

    if (resumeAfterScrub) {
      resumeAfterScrub = false;
      if (!failed) void play();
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
    clearTimeout(seekTimer);
    scrubPosition = null;
    seekPosition = null;
    resumeAfterScrub = false;
    audio.src = track.dataset.audio;
    title.textContent = track.dataset.title;
    player.hidden = false;
    updateProgress();
    return play();
  };

  const togglePlayback = () => {
    if (!activeTrack) return;
    if (scrub?.track === activeTrack || resumeAfterScrub) {
      resumeAfterScrub = !resumeAfterScrub && !failed;
      updateState();
      updateBuffering();
      return;
    }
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

  progress.addEventListener('pointerdown', event => {
    if (!activeTrack || scrub || event.button !== 0) return;
    clearTimeout(seekTimer);
    scrub = { id: event.pointerId, track: activeTrack };
    scrubPosition = null;
    resumeAfterScrub = isPlaying() && !audio.ended && !failed;
    if (resumeAfterScrub) audio.pause();
    updateBuffering();
  });

  progress.addEventListener('input', () => {
    if (!scrub || scrub.track === activeTrack) scrubPosition = Number(progress.value);
    updateProgress();
  });

  const seekToPreview = () => {
    seekPosition = scrubPosition ?? seekPosition;
    scrubPosition = null;
    commitSeek();
    updateProgress();
    updateBuffering();
  };

  progress.addEventListener('change', () => {
    if (scrub || scrubPosition === null) return;
    // Key repeat should move the preview immediately and seek once after the last step.
    clearTimeout(seekTimer);
    seekTimer = setTimeout(seekToPreview, 100);
  });

  const endScrub = event => {
    if (!scrub || (event.type !== 'blur' && event.pointerId !== scrub.id)) return;
    const sameTrack = scrub.track === activeTrack;
    scrub = null;
    if (!sameTrack) return;
    if (event.type !== 'pointerup') scrubPosition = null;
    seekToPreview();
  };
  window.addEventListener('pointerup', endScrub);
  window.addEventListener('pointercancel', endScrub);
  window.addEventListener('blur', endScrub);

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

  for (const event of ['play', 'pause', 'loadstart']) {
    audio.addEventListener(event, () => {
      updateState();
      updateBuffering();
    });
  }
  for (const event of ['waiting', 'playing', 'seeking', 'seeked', 'stalled']) {
    audio.addEventListener(event, updateBuffering);
  }
  audio.addEventListener('error', () => {
    if (!audio.error) return;
    failed = true;
    resumeAfterScrub = false;
    updateState();
    updateBuffering();
  });
  audio.addEventListener('ended', () => {
    if (!audio.ended || scrub?.track === activeTrack) return;
    const nextTrack = activeTrack?.closest('li')?.nextElementSibling?.querySelector('.track[data-audio]');
    if (nextTrack) {
      void playTrack(nextTrack);
    } else {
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
