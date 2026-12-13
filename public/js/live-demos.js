'use strict';

(function initLiveDemos() {
  const demos = [];
  let active;
  for (const card of document.querySelectorAll('[data-live-demo]')) {
    const video = card.querySelector('video');
    const play = card.querySelector('[data-demo-play]');
    const status = card.querySelector('[data-demo-status]');
    const fallback = card.querySelector('[data-demo-fallback]');
    const source = card.dataset.videoSrc;
    if (!video || !play || !status || !fallback || !source) continue;

    const demo = {
      video,
      reset: function reset(restoreFocus) {
        video.pause();
        if (video.readyState) video.currentTime = 0;
        video.controls = false;
        play.hidden = false;
        card.removeAttribute('data-playing');
        if (restoreFocus) play.focus({ preventScroll: true });
        if (active === demo) active = undefined;
      },
    };
    demos.push(demo);
    play.hidden = false;
    fallback.hidden = true;

    play.addEventListener('click', async () => {
      if (active && active !== demo) active.reset(false);
      active = demo;
      status.textContent = '';
      fallback.hidden = true;
      if (!video.hasAttribute('src')) video.src = source;
      // Leave supported native controls available, including pause and seek.
      video.controls = true;
      card.setAttribute('data-playing', '');
      play.hidden = true;
      video.focus({ preventScroll: true });
      try {
        await video.play();
      } catch {
        // A newer choice can interrupt a pending play. That is not an error.
        if (active !== demo) return;
        demo.reset(document.activeElement === video);
        status.textContent = 'This preview could not play here.';
        fallback.hidden = false;
      }
    });
    video.addEventListener('ended', () => demo.reset(document.activeElement === video));
    video.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && active === demo) {
        event.preventDefault();
        demo.reset(true);
      }
    });
  }
  window.addEventListener('pagehide', () => {
    for (const demo of demos) demo.reset(false);
  });
})();
