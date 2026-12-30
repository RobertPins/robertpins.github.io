// VHS layer helper.
// 1. Moves the tape noise: the #vhs filter's noise pattern changes
//    NOISE_FPS times a second.
// 2. The page itself is run through the SVG filter #vhs (see the markup at
//    the top of each page). Stills and video thumbnails should stay clean,
//    so this script draws untouched copies of them in .clean-layer, exactly
//    on top of the filtered originals, and keeps them lined up on scroll.

(function () {
  var NOISE_FPS = 12;   // 0 = still noise
  // Phones and tablets get still noise: every change re-runs the whole
  // VHS filter, which is too much work for them to do constantly.
  var touchOnly = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  var noise = document.querySelector("#vhs feTurbulence");
  var still = touchOnly || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!noise || still || NOISE_FPS <= 0) return;
  var seed = 1, last = 0;
  function tick(t) {
    if (!document.hidden && t - last >= 1000 / NOISE_FPS) {
      last = t;
      seed = seed % 997 + 1;
      noise.setAttribute("seed", seed);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

(function () {
  var scroller = document.querySelector(".vhs-scroll");
  var inner = document.querySelector(".clean-inner");
  if (!scroller || !inner) return;

  // let the arrow keys and space bar scroll the page straight away
  scroller.focus({ preventScroll: true });

  // On phones and tablets the subpages skip the filter (see site.css),
  // so the originals are already clean and no copies are needed.
  var touchOnly = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  if (touchOnly && document.body.classList.contains("page")) return;

  var pairs = [];

  function build() {
    document.querySelectorAll(".still, .video-card .thumb").forEach(function (el) {
      var copy = el.cloneNode(true);
      copy.classList.add("clean-copy");
      copy.setAttribute("aria-hidden", "true");
      copy.setAttribute("tabindex", "-1");
      copy.removeAttribute("aria-label");
      inner.appendChild(copy);
      pairs.push([el, copy]);

      // copies load only once the original has (the originals load lazily)
      var srcImg = el.tagName === "IMG" ? el : el.querySelector("img");
      var copyImg = copy.tagName === "IMG" ? copy : copy.querySelector("img");
      if (srcImg && copyImg) {
        copyImg.removeAttribute("loading");
        if (!(srcImg.complete && srcImg.naturalWidth)) {
          copyImg.removeAttribute("src");
          srcImg.addEventListener("load", function () {
            copyImg.src = srcImg.currentSrc || srcImg.src;
          });
        }
      }

      // mirror the hover and focus effects of the card underneath
      var host = el.closest(".still, .video-card");
      var on = function () { copy.classList.add("is-hover"); };
      var off = function () { copy.classList.remove("is-hover"); };
      host.addEventListener("mouseenter", on);
      host.addEventListener("mouseleave", off);
      host.addEventListener("focus", on);
      host.addEventListener("blur", off);
    });
    if (pairs.length) document.documentElement.classList.add("vhs-clean");
    place();
  }

  function place() {
    var base = scroller.getBoundingClientRect();
    var top = scroller.scrollTop;
    pairs.forEach(function (p) {
      var r = p[0].getBoundingClientRect();
      var s = p[1].style;
      s.left = (r.left - base.left) + "px";
      s.top = (r.top - base.top + top) + "px";
      s.width = r.width + "px";
      s.height = r.height + "px";
    });
    move();
  }

  function move() {
    inner.style.transform = "translateY(" + (-scroller.scrollTop) + "px)";
  }

  scroller.addEventListener("scroll", move, { passive: true });
  window.addEventListener("resize", place);
  window.addEventListener("load", place);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);

  build();
})();
