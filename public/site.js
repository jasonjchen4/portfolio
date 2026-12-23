document.documentElement.classList.add('js');

const menuToggle = document.querySelector('.mobile-toggle');
const menu = document.querySelector('#main-nav');
function setMenu(open) {
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
}
menuToggle.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
function dismissOutsideMenu(event) {
  if (menuToggle.getAttribute('aria-expanded') === 'true' &&
      !menu.contains(event.target) && !menuToggle.contains(event.target)) {
    setMenu(false);
  }
}
document.addEventListener('click', dismissOutsideMenu);
document.addEventListener('focusin', dismissOutsideMenu);
menu.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || menuToggle.getAttribute('aria-expanded') !== 'true') return;
  setMenu(false);
  if (link.hasAttribute('download')) menuToggle.focus({ preventScroll: true });
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menuToggle.focus();
  }
});
window.matchMedia('(min-width: 781px)').addEventListener('change', () => setMenu(false));

async function prepareCourt() {
  const button = document.querySelector('#shoot');
  if (!button) return;
  const response = await fetch('/assets/court-anchors.json');
  if (!response.ok) return;
  const { start, goal, floor } = await response.json();
  const ball = document.querySelector('.game-ball');
  const score = document.querySelector('#points');
  const status = document.querySelector('#game-status');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const hint = document.querySelector('#shot-hint');
  const marker = document.querySelector('#shot-marker');
  const streak = document.querySelector('#streak');
  const label = button.querySelector('span');
  const reset = document.querySelector('#reset-score');
  const net = document.querySelector('.hoop-net');
  let points = 0;
  let run = 0;
  let state = 'idle';
  let started, input, tick;
  const format = n => String(n).padStart(2, '0');

  function renderScore() {
    score.textContent = format(points);
    streak.textContent = format(run);
  }

  function clearMeter() {
    marker.style.left = '0%';
    hint.textContent = 'Release in green';
  }

  reset.addEventListener('click', () => {
    if (state !== 'idle') return;
    points = run = 0;
    renderScore();
    clearMeter();
    status.textContent = 'Score and streak reset.';
    button.focus({preventScroll: true});
    reset.disabled = true;
  });

  // The marker sweeps back and forth so a missed window can be retried.
  function power(now) {
    const phase = Math.max(0, now - started) / 1000;
    return 1 - Math.abs(1 - phase % 2);
  }

  function aim(now) {
    if (now - started > 10000) return cancel();
    marker.style.left = power(now) * 100 + '%';
    tick = requestAnimationFrame(aim);
  }

  function press(key) {
    if (state === 'aiming' && input === null) return release();
    if (state !== 'idle') return;
    state = 'aiming';
    input = key;
    started = performance.now();
    reset.disabled = true;
    clearMeter();
    label.textContent = 'Release';
    aim(started);
  }

  function lift(key) {
    if (state !== 'aiming' || key !== input) return;
    if (performance.now() - started < 180) {
      input = null;
      label.textContent = 'Shoot';
      hint.textContent = 'Tap in green';
    } else {
      release();
    }
  }

  function cancel() {
    if (state !== 'aiming') return;
    cancelAnimationFrame(tick);
    clearMeter();
    finish();
  }

  function release() {
    cancelAnimationFrame(tick);
    const strength = power(performance.now());
    // Fade in place so the reset never sweeps across the meter.
    marker.style.left = strength * 100 + '%';
    marker.style.opacity = '0';
    if (!reducedMotion.matches) {
      marker.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-out' });
    }
    const error = strength - .72;
    const made = strength >= .60 && strength <= .84;
    state = 'flight';
    button.setAttribute('aria-disabled', 'true');
    label.textContent = 'In flight';
    hint.textContent = 'Free throw';
    function record() {
      if (made) points++;
      run = made ? run + 1 : 0;
      renderScore();
      hint.textContent = made ? (Math.abs(error) < .04 ? 'Swish!' : 'Made!') :
        (error < 0 ? 'Too short' : 'Too strong');
      status.textContent = hint.textContent + ' Points: ' + points + '. Streak: ' + run + '.';
    }
    shoot(error, made, record);
  }

  function place(x, y, spin = 0, scale = 1) {
    ball.style.left = x * 100 + '%';
    ball.style.top = y * 100 + '%';
    ball.style.transform = 'translate(-50%,-50%) rotate(' + spin + 'deg) scale(' + scale + ')';
  }
  function finish() {
    marker.style.left = '0%';
    marker.style.opacity = '1';
    if (state === 'flight' && !reducedMotion.matches) {
      marker.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    }
    net.style.transform = '';
    place(...start);
    state = 'idle';
    label.textContent = 'Hold to shoot';
    reset.disabled = false;
    button.removeAttribute('aria-disabled');
  }
  function shoot(error, made, record) {
    const side = Math.sign(error);
    const offset = made ? error * .03 : side * .015;
    const launched = performance.now();
    let recorded = false;
    // Match velocity on both sides of the rim, then accelerate to the floor.
    const flight = .96;
    const drop = .29;
    const arrivalSpeed = (goal[1] - start[1] + .80) / flight;
    const travel = floor[1] - goal[1];
    const netHeight = 34 / 865;
    // Coordinates are projected from the camera used to render the miniature court.
    function frame(now) {
      if (reducedMotion.matches) {
        if (!recorded) record();
        finish();
        return;
      }
      const t = Math.max(0, now - launched) / 1000;
      const elapsed = t - flight;
      if (elapsed < 0) {
        const k = t / flight;
        const ease = k * (2 - k);
        place(start[0] + (goal[0] + offset - start[0]) * ease,
          start[1] + (goal[1] - start[1]) * k - .80 * k * (1 - k),
          300 * k, 1 - .25 * ease);
      } else if (!made) {
        // Clip the near or far rim, then rebound away from the basket.
        if (!recorded) {
          recorded = true;
          record();
        }
        const u = Math.min(1, elapsed / .52);
        const x = goal[0] + offset + side * (.065 + .05 * Math.abs(error)) * u;
        const y = goal[1] + (travel - side * .025) * u * u - .26 * u * (1 - u);
        place(x, y, 300 - 165 * u, .75);
        if (u === 1) return finish();
      } else {
        const u = Math.min(1, elapsed / drop);
        const down = arrivalSpeed * drop * u * (1 - u) + travel * u * u;
        if (!recorded && down >= netHeight) {
          recorded = true;
          record();
        }
        // Stretch down the centerline, with the knots fixed to the rim.
        const phase = Math.min(1, elapsed / .115);
        const release = Math.max(0, elapsed - .115);
        const pull = phase * phase * (3 - 2 * phase)
          * Math.exp(-10 * release) * (Math.cos(19 * release) + 10 / 19 * Math.sin(19 * release));
        net.style.transform = 'scaleY(' + (1 + .38 * pull) + ')';
        if (u < 1) {
          place(goal[0] + (floor[0] - goal[0]) * u * u, goal[1] + down,
            300 + 65 * u + 25.625 * u * (1 - u), .75);
        } else if (t < 1.76) {
          const k = (t - 1.25) / 0.51;
          place(floor[0] + .018 * k, floor[1] - .26 * k * (1 - k), 365 + 110 * k, .75);
        } else {
          finish();
          return;
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  place(...start);
  ball.hidden = false;
  document.querySelector('.arena-bar').hidden = false;
  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    press(event.pointerId);
  });
  button.addEventListener('pointerup', event => lift(event.pointerId));
  button.addEventListener('pointercancel', cancel);
  button.addEventListener('contextmenu', event => event.preventDefault());
  button.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel();
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) press(event.key);
  });
  button.addEventListener('keyup', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    lift(event.key);
  });
  // Assistive technology can activate the button without a pointer or key.
  button.addEventListener('click', event => {
    if (event.detail !== 0) return;
    press('click');
    lift('click');
  });
  button.addEventListener('blur', cancel);
  window.addEventListener('blur', cancel);
}
prepareCourt().catch(() => {
  // The project links and portfolio stay usable if the court asset is unavailable.
});

const viewer = document.querySelector('.viewer');
const photo = document.querySelector('#large-photo');
const caption = document.querySelector('#image-label');
const original = document.querySelector('#original');
let gallery;
let currentPhoto;

function showPhoto(index) {
  currentPhoto = (index + gallery.length) % gallery.length;
  const link = gallery[currentPhoto];
  photo.src = link.querySelector("img").src;
  photo.alt = link.querySelector('img').alt;
  original.href = photo.src;
  const description = link.closest('figure').querySelector('figcaption').textContent;
  caption.textContent = (currentPhoto + 1) + ' of ' + gallery.length + ' · ' + description;
}

if (typeof viewer.showModal === 'function') {
  for (const group of document.querySelectorAll('.photos')) {
    const links = Array.from(group.querySelectorAll('a'));
    links.forEach((link, index) => {
      const key = 'photo-' + link.querySelector('img').src.split('/').pop().split('.')[0];
      link.id = key;
      link.href = '#' + key;
      if (location.hash === link.hash) {
        gallery = links;
        showPhoto(index);
        viewer.showModal();
      }
    });
  }
  viewer.addEventListener('close', () => {
    const link = gallery[currentPhoto];
    history.replaceState(null, '', location.pathname + location.search);
    link.scrollIntoView({block: 'center', behavior: 'instant'});
    link.focus({preventScroll: true});
  });
}
document.querySelector('#close-viewer').onclick = () => viewer.close();
document.querySelector('#previous').onclick = () => showPhoto(currentPhoto - 1);
document.querySelector('#next').onclick = () => showPhoto(currentPhoto + 1);
viewer.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  showPhoto(currentPhoto + (event.key === 'ArrowLeft' ? -1 : 1));
});
viewer.addEventListener('click', event => {
  if (event.target === viewer) viewer.close();
});

const sectionLinks = [...menu.querySelectorAll('a[href^="#"]')];
const destinations = sectionLinks.map(link => document.querySelector(link.hash));
function updateNavigation() {
  const end = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const active = end ? destinations.length - 1 :
    destinations.findLastIndex(section => section.getBoundingClientRect().top <= 110);
  sectionLinks.forEach((link, index) => {
    if (index === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', updateNavigation, { passive: true });
window.addEventListener('resize', updateNavigation);
updateNavigation();

function setupEmailPanel() {
  const panel = document.getElementById('email-panel');
  if (!panel || typeof panel.showModal !== 'function') return;
  const address = panel.querySelector('input');
  const feedback = panel.querySelector('[role=status]');
  for (const link of document.querySelectorAll('[data-email]')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      feedback.textContent = '';
      panel.showModal();
    });
  }
  address.addEventListener('click', () => address.select());
  panel.querySelector('#copy-address').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address.value);
      feedback.textContent = 'Email address copied.';
    } catch {
      address.focus();
      address.select();
      feedback.textContent = 'Address selected. Use your device’s Copy command.';
    }
  });
  panel.addEventListener('click', event => {
    if (event.target !== panel) return;
    const box = panel.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) panel.close();
  });
}
setupEmailPanel();
