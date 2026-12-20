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
  let points = 0;
  let shooting = false;
  function place(x, y, spin = 0, scale = 1) {
    ball.style.left = x * 100 + '%';
    ball.style.top = y * 100 + '%';
    ball.style.transform = 'translate(-50%,-50%) rotate(' + spin + 'deg) scale(' + scale + ')';
  }
  const reset = document.querySelector('#reset-score');
  reset.addEventListener('click', () => {
    if (shooting || !points) return;
    points = 0;
    score.textContent = '00';
    status.textContent = 'Score reset to zero.';
    button.focus({preventScroll: true});
    reset.disabled = true;
  });
  function addPoint() {
    points += 1;
    score.textContent = String(points).padStart(2, '0');
    status.textContent = 'Free throw made. ' + points + (points === 1 ? ' point.' : ' points.');
  }
  const net = document.querySelector('.hoop-net');
  function finish() {
    net.style.transform = '';
    place(...start);
    shooting = false;
    reset.disabled = points === 0;
    button.removeAttribute('aria-disabled');
  }
  function shoot() {
    if (shooting) return;
    shooting = true;
    reset.disabled = true;
    button.setAttribute('aria-disabled', 'true');
    if (reducedMotion.matches) {
      addPoint();
      finish();
      return;
    }
    const launched = performance.now();
    let scored = false;
    // Match velocity on both sides of the rim, then accelerate to the floor.
    const flight = .96;
    const drop = .29;
    const arrivalSpeed = (goal[1] - start[1] + .80) / flight;
    const travel = floor[1] - goal[1];
    const netHeight = 34 / 865;
    // Coordinates are projected from the camera used to render the miniature court.
    function frame(now) {
      if (reducedMotion.matches) {
        if (!scored) addPoint();
        finish();
        return;
      }
      const t = Math.max(0, now - launched) / 1000;
      const elapsed = t - flight;
      if (elapsed < 0) {
        const k = t / flight;
        const ease = k * (2 - k);
        place(start[0] + (goal[0] - start[0]) * ease,
          start[1] + (goal[1] - start[1]) * k - .80 * k * (1 - k),
          300 * k, 1 - .25 * ease);
      } else {
        const u = Math.min(1, elapsed / drop);
        const down = arrivalSpeed * drop * u * (1 - u) + travel * u * u;
        if (!scored && down >= netHeight) {
          scored = true;
          addPoint();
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
  button.addEventListener('keydown', event => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  });
  button.addEventListener('click', shoot);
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
