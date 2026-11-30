// The following code was written by Claude Chat.

/**
 * Lightbox: click a thumbnail to view the full-size image in an overlay,
 * with optional gallery navigation between grouped images.
 *
 * Single image (no navigation):
 *
 *   <a href="photos/beach-2400.jpg" data-lightbox>
 *     <img src="photos/beach-480.jpg" alt="Waves rolling onto a beach">
 *   </a>
 *
 * Gallery (every link sharing the same group name is navigable together,
 * in document order):
 *
 *   <a href="photos/beach-2400.jpg" data-lightbox="holiday"> ... </a>
 *   <a href="photos/forest-2400.jpg" data-lightbox="holiday"> ... </a>
 *
 * Navigation: Previous/Next buttons, Left/Right arrow keys, or swipe on touch
 * screens. Without JavaScript the links simply open the full image.
 */
(() => {
  "use strict";

  // <dialog> is supported by all current browsers; bail out quietly otherwise.
  if (typeof HTMLDialogElement !== "function") {
    return;
  }

  const TRIGGER_SELECTOR = "a[data-lightbox]";
  const SWIPE_MIN_DISTANCE = 50; // px
  const WRAP_AROUND = true;      // last -> first and first -> last

  // ---- Build the overlay once ------------------------------------------------
  const dialog = document.createElement("dialog");
  dialog.className = "lightbox";
  dialog.setAttribute("aria-label", "Image viewer");
  dialog.dataset.state = "loading";
  dialog.innerHTML = `
    <button class="lightbox__close" type="button" aria-label="Close image viewer">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
        <path d="M5 5l14 14M19 5L5 19"/>
      </svg>
    </button>
    <button class="lightbox__nav lightbox__nav--prev" type="button" aria-label="Previous image">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M15 4l-8 8 8 8"/>
      </svg>
    </button>
    <button class="lightbox__nav lightbox__nav--next" type="button" aria-label="Next image">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
           stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M9 4l8 8-8 8"/>
      </svg>
    </button>
    <img class="lightbox__image" alt="">
    <p class="lightbox__counter" aria-live="polite"></p>
    <p class="lightbox__status" role="status">Sorry, this image could not be loaded.</p>
  `;
  document.body.appendChild(dialog);

  const image = dialog.querySelector(".lightbox__image");
  const counter = dialog.querySelector(".lightbox__counter");
  const prevButton = dialog.querySelector(".lightbox__nav--prev");
  const nextButton = dialog.querySelector(".lightbox__nav--next");

  let group = [];         // trigger links in the current gallery
  let index = 0;          // position of the displayed image within `group`
  let savedScrollY = 0;   // page scroll position while the lightbox is open
  let ignoreNextClick = false; // set after a swipe so it doesn't close the lightbox
  let swapTimer = null;   // pending image swap while the old image fades out

  // Keep in sync with the opacity transition duration on .lightbox__image in the CSS.
  // Users who prefer reduced motion get an instant swap.
  const FADE_MS = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 150;

  // ---- Scroll lock -----------------------------------------------------------
  // <dialog>.showModal() makes the page behind inert (no clicks, no focus), but
  // wheel/touch scrolling can still move it. Pinning <body> with position:fixed
  // freezes the page at its current scroll position, including on iOS Safari
  // (where overflow:hidden alone is unreliable).
  function lockScroll() {
    savedScrollY = window.scrollY;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    const body = document.body;
    body.style.position = "fixed";
    body.style.top = `-${savedScrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    // Stop the layout jumping sideways when the scrollbar disappears.
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }
  }

  function unlockScroll() {
    const body = document.body;
    body.style.position = "";
    body.style.top = "";
    body.style.left = "";
    body.style.right = "";
    body.style.width = "";
    body.style.paddingRight = "";
    // "instant" overrides any `scroll-behavior: smooth` set in the site's CSS.
    window.scrollTo({ top: savedScrollY, left: 0, behavior: "instant" });
  }

  // ---- Gallery helpers -------------------------------------------------------
  function getGroup(trigger) {
    const name = trigger.dataset.lightbox;
    if (!name) {
      return [trigger]; // no group name: a standalone image
    }
    return Array.from(document.querySelectorAll(TRIGGER_SELECTOR)).filter(
      (el) => el.dataset.lightbox === name
    );
  }

  function preloadImage(trigger) {
    if (trigger) {
      new Image().src = trigger.href;
    }
  }

  function wrap(i) {
    return (i + group.length) % group.length;
  }

  // ---- Show an image from the current group ----------------------------------
  // With animate = true (used when navigating), the current image fades out first,
  // then the source is swapped and the new image fades in once it has loaded.
  function show(newIndex, animate = false) {
    index = newIndex;
    const trigger = group[index];
    const thumbnail = trigger.querySelector("img");

    dialog.dataset.state = "loading"; // starts the fade-out (opacity 0)

    const swap = () => {
      image.alt = thumbnail ? thumbnail.alt : "";
      image.src = trigger.href; // the full-size image; its "load" event fades it in
    };
    clearTimeout(swapTimer); // handles rapid clicks on the arrows
    if (animate && FADE_MS) {
      swapTimer = setTimeout(swap, FADE_MS);
    } else {
      swap();
    }

    counter.textContent = group.length > 1 ? `${index + 1} / ${group.length}` : "";

    if (group.length > 1) {
      // Warm the cache for the neighbours so navigation feels instant.
      preloadImage(group[wrap(index + 1)]);
      preloadImage(group[wrap(index - 1)]);
      if (!WRAP_AROUND) {
        prevButton.disabled = index === 0;
        nextButton.disabled = index === group.length - 1;
      }
    }
  }

  function step(delta) {
    if (group.length < 2) {
      return;
    }
    const target = index + delta;
    if (!WRAP_AROUND && (target < 0 || target >= group.length)) {
      return;
    }
    show(wrap(target), true);
  }

  // ---- Open / close ----------------------------------------------------------
  function open(trigger) {
    group = getGroup(trigger);
    const isGallery = group.length > 1;
    dialog.toggleAttribute("data-gallery", isGallery);
    prevButton.disabled = false;
    nextButton.disabled = false;
    dialog.removeAttribute("data-controls-hidden"); // always start with the controls visible

    show(group.indexOf(trigger));
    lockScroll();
    dialog.showModal(); // top layer, focus trap, Esc to close, inert background
  }

  // Runs for every way of closing (X button, outside click, Esc key).
  dialog.addEventListener("close", () => {
    clearTimeout(swapTimer); // don't swap in an image after the lightbox has closed
    unlockScroll();
    image.removeAttribute("src"); // stop any in-flight download, free memory
    // Return focus to the thumbnail of the image that was being viewed last.
    const current = group[index];
    if (current) {
      current.focus({ preventScroll: true });
    }
  });

  // ---- Image loading state ---------------------------------------------------
  image.addEventListener("load", () => { dialog.dataset.state = "ready"; });
  image.addEventListener("error", () => {
    // Ignore the "error" that fires when we clear src on close.
    if (dialog.open) {
      dialog.dataset.state = "error";
    }
  });

  // ---- Clicks inside the dialog ----------------------------------------------
  dialog.addEventListener("click", (event) => {
    if (ignoreNextClick) {
      ignoreNextClick = false;
      return;
    }
    if (event.target.closest(".lightbox__nav")) {
      step(event.target.closest(".lightbox__nav") === nextButton ? 1 : -1);
      return;
    }
    if (event.target === image) {
      // Tap the image to hide the controls; tap it again to bring them back.
      dialog.toggleAttribute("data-controls-hidden");
    } else {
      // The dialog fills the viewport, so any click that is not on the image or a
      // navigation button (the X button, the dark margins, the backdrop) closes it.
      dialog.close();
    }
  });

  // ---- Keyboard: Left / Right arrows -----------------------------------------
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Tab") {
      // Keyboard users need the controls back, since hidden buttons can't take focus.
      dialog.removeAttribute("data-controls-hidden");
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    }
  });

  // ---- Touch: swipe left / right ---------------------------------------------
  let swipeStart = null;

  dialog.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" || !event.isPrimary) {
      return;
    }
    swipeStart = { x: event.clientX, y: event.clientY };
  });

  dialog.addEventListener("pointerup", (event) => {
    if (!swipeStart || event.pointerType !== "touch") {
      return;
    }
    const dx = event.clientX - swipeStart.x;
    const dy = event.clientY - swipeStart.y;
    swipeStart = null;

    // Mostly-horizontal drag of sufficient length counts as a swipe.
    if (Math.abs(dx) >= SWIPE_MIN_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5) {
      ignoreNextClick = true; // the finger lift may also generate a click
      setTimeout(() => { ignoreNextClick = false; }, 0);
      step(dx < 0 ? 1 : -1); // swipe left = next, swipe right = previous
    }
  });

  dialog.addEventListener("pointercancel", () => { swipeStart = null; });

  // ---- Opening by clicking a thumbnail (event delegation) ---------------------
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest(TRIGGER_SELECTOR);
    if (!trigger) {
      return;
    }

    // Let "open in new tab" style clicks behave normally.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    open(trigger);
  });

  // ---- Optional: start downloading the full image when a thumbnail is hovered
  //      or focused so it appears faster on click.
  const preloaded = new Set();
  function preloadOnIntent(event) {
    const trigger = event.target.closest?.(TRIGGER_SELECTOR);
    if (!trigger || preloaded.has(trigger.href)) {
      return;
    }
    preloaded.add(trigger.href);
    preloadImage(trigger);
  }
  document.addEventListener("pointerover", preloadOnIntent);
  document.addEventListener("focusin", preloadOnIntent);
})();