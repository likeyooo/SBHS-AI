const revealTargets = [
  '.hero', '.heading', '.card-slot', '.empty', '.house-facts',
  '.rows > .item', '.settings > *', '.finding', '.photo-grid > figure',
  '.report-part', '.comparison > section'
].join(', ');

const threshold = 0.15;

function observeEntrance(root, Observer) {
  if (!Observer) return;
  const observer = new Observer(entries => {
    const groups = new Map();
    for (const {target, isIntersecting, intersectionRatio, boundingClientRect, rootBounds} of entries) {
      if (!target.classList.contains('reveal-pending')) continue;
      // Exceptionally long reports may never reach a 15% intersection.
      const tooTall = rootBounds && boundingClientRect.height * threshold > rootBounds.height;
      if (!tooTall && (!isIntersecting || intersectionRatio < threshold)) continue;
      observer.unobserve(target);
      target.classList.remove('reveal-pending');
      if (tooTall) continue;
      const parent = target.parentElement;
      const index = groups.get(parent) || 0;
      groups.set(parent, index + 1);
      target.style.setProperty('--reveal-delay', (index * 80) + 'ms');
      target.classList.add('revealing');
    }
  }, {threshold});
  for (const node of root.querySelectorAll(revealTargets)) {
    // A group animates as one card. Its links remain usable while it arrives.
    if (node.parentElement.closest('.card-slot')) continue;
    node.classList.add('reveal-pending');
    observer.observe(node);
  }
  return observer;
}

export function installMotion(root, header, view = window) {
  const reduce = view.matchMedia('(prefers-reduced-motion: reduce)');
  let observer;

  function pin() {
    header.classList.toggle('is-compact', view.scrollY > 80);
  }
  pin();
  view.addEventListener('scroll', pin, {passive:true});

  function finish(node) {
    observer?.unobserve(node);
    node.classList.remove('reveal-pending', 'revealing');
    node.style.removeProperty('--reveal-delay');
  }
  function clear(container) {
    for (const node of container.querySelectorAll('.reveal-pending, .revealing')) finish(node);
  }
  root.addEventListener('animationend', event => {
    if (event.animationName === 'reveal') finish(event.target);
  });
  root.addEventListener('focusin', event => {
    const node = event.target.closest('.reveal-pending, .revealing');
    if (node) finish(node);
  });
  reduce.addEventListener?.('change', () => {
    if (reduce.matches) clear(root);
  });

  function mount() {
    pin();
    observer?.disconnect();
    observer = reduce.matches ? undefined : observeEntrance(root, view.IntersectionObserver);
  }
  return { mount, clear };
}
