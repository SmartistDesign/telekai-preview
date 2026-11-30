/* TeleKai AI — project pages: showcase videos, the cover loop and the soundtrack player. */
(function () {
  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
  var attempt = function (media) { var p = media.play(); if (p && p.catch) p.catch(function () {}); };

  // Showcase videos: until playback starts the poster carries one clear play button; the native controls return with the first play.
  each(document.querySelectorAll(".pj-video"), function (box) {
    var video = box.querySelector("video");
    var button = box.querySelector(".pj-play");
    if (!video || !button) return;
    video.controls = false;
    box.classList.add("is-ready");
    function started() {
      box.classList.add("is-started");
      video.controls = true;
    }
    button.addEventListener("click", function () {
      started();
      attempt(video);
      video.focus();
    });
    video.addEventListener("play", started);
  });

  // Cover loop: visitors who ask for reduced motion get a still frame with controls instead.
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    each(document.querySelectorAll(".pj-cover video"), function (video) {
      video.removeAttribute("autoplay");
      video.pause();
      video.controls = true;
    });
  }

  // Soundtrack player: one audio element, a track list, and a waveform that doubles as the progress bar.
  each(document.querySelectorAll("[data-audio]"), function (box) {
    var audio = box.querySelector("[data-audio-el]");
    var tracks = Array.prototype.slice.call(box.querySelectorAll("[data-audio-track]"));
    var toggle = box.querySelector("[data-audio-toggle]");
    var wave = box.querySelector("[data-audio-wave]");
    var seek = box.querySelector("[data-audio-seek]");
    var title = box.querySelector("[data-audio-title]");
    var current = box.querySelector("[data-audio-current]");
    var total = box.querySelector("[data-audio-total]");
    if (!audio || !tracks.length || !toggle || !wave || !seek) return;
    var index = 0, bars = [], width = 0;
    var whole = {};   // track file -> a fully downloaded copy, kept only when the server cannot serve byte ranges

    function clock(seconds) {
      seconds = Math.max(0, Math.floor(seconds || 0));
      return Math.floor(seconds / 60) + ":" + ("0" + (seconds % 60)).slice(-2);
    }
    function length() {
      return isFinite(audio.duration) && audio.duration > 0 ? audio.duration : +tracks[index].getAttribute("data-seconds");
    }
    // As many bars as fit at about 4px each; narrower players average neighbouring steps.
    function draw() {
      var peaks = tracks[index].getAttribute("data-peaks") || "";
      var count = Math.max(12, Math.min(peaks.length, Math.floor(wave.clientWidth / 4) || peaks.length));
      wave.textContent = "";
      bars = [];
      for (var i = 0; i < count; i++) {
        var from = Math.floor(i * peaks.length / count), to = Math.max(from + 1, Math.floor((i + 1) * peaks.length / count)), sum = 0;
        for (var k = from; k < to; k++) sum += parseInt(peaks.charAt(k), 36) || 0;
        var bar = document.createElement("i");
        bar.style.height = Math.max(8, Math.round(sum / (to - from) / 35 * 100)) + "%";
        wave.appendChild(bar);
        bars.push(bar);
      }
      width = wave.clientWidth;
    }
    function paint() {
      var time = audio.currentTime || 0, done = length() ? time / length() : 0;
      for (var i = 0; i < bars.length; i++) bars[i].className = (i + 0.5) / bars.length <= done ? "is-on" : "";
      current.textContent = clock(time);
      seek.value = Math.floor(time);
      seek.setAttribute("aria-valuetext", clock(time) + " of " + clock(Math.round(length())));
    }
    // Seeking needs byte ranges. Where a server does not offer them, keep the whole file so the waveform still seeks.
    function prepare(file) {
      if (file in whole || !window.fetch || !window.URL) return;
      whole[file] = null;
      // no-store: a second request for a file the player is already streaming must not wait on the cache
      fetch(file, { cache: "no-store", headers: { Range: "bytes=0-0" } }).then(function (response) {
        return response.status === 206 || !response.ok ? null : response.blob();
      }).then(function (blob) {
        if (blob) whole[file] = URL.createObjectURL(blob);
      }).catch(function () {});
    }
    function reachable(time) {
      for (var i = 0; i < audio.seekable.length; i++) {
        if (time >= audio.seekable.start(i) && time <= audio.seekable.end(i)) return true;
      }
      return false;
    }
    function jump(time) {
      var file = tracks[index].getAttribute("data-src");
      if (audio.readyState === 0 || reachable(time)) {
        try { audio.currentTime = time; } catch (error) {}
      } else if (whole[file] && audio.getAttribute("src") !== whole[file]) {
        var resume = !audio.paused;
        var settle = function () {
          audio.removeEventListener("loadedmetadata", settle);
          audio.currentTime = time;
          if (resume) attempt(audio);
        };
        audio.addEventListener("loadedmetadata", settle);
        audio.setAttribute("src", whole[file]);
        audio.load();
      }
    }
    function select(next, play) {
      index = (next + tracks.length) % tracks.length;
      var track = tracks[index];
      tracks.forEach(function (t, k) { t.setAttribute("aria-pressed", k === index ? "true" : "false"); });
      title.textContent = track.querySelector(".pj-track-name").textContent;
      seek.max = track.getAttribute("data-seconds");
      total.textContent = clock(+track.getAttribute("data-seconds"));
      var file = track.getAttribute("data-src"), source = whole[file] || file;
      if (audio.getAttribute("src") !== source) audio.setAttribute("src", source);
      draw();
      paint();
      if (play) attempt(audio);
    }

    toggle.addEventListener("click", function () { if (audio.paused) attempt(audio); else audio.pause(); });
    tracks.forEach(function (track, i) {
      track.addEventListener("click", function () {
        if (i === index) { if (audio.paused) attempt(audio); else audio.pause(); }
        else select(i, true);
      });
    });
    seek.addEventListener("input", function () {
      jump(+seek.value);
      paint();
    });
    audio.addEventListener("timeupdate", paint);
    audio.addEventListener("loadedmetadata", function () {
      seek.max = Math.floor(length());
      total.textContent = clock(Math.round(length()));
    });
    audio.addEventListener("play", function () {
      box.classList.add("is-playing");
      toggle.setAttribute("aria-label", "Pause");
      prepare(tracks[index].getAttribute("data-src"));
    });
    audio.addEventListener("pause", function () { box.classList.remove("is-playing"); toggle.setAttribute("aria-label", "Play"); });
    audio.addEventListener("ended", function () {
      if (index < tracks.length - 1) select(index + 1, true); else select(0, false);
    });
    window.addEventListener("resize", function () { if (wave.clientWidth !== width) { draw(); paint(); } });
    select(0, false);
  });

  // Only one thing makes sound at a time: music stops for a video, and a video stops for music.
  document.addEventListener("play", function (event) {
    var media = event.target;
    if (media.tagName === "VIDEO" && !media.muted) each(document.querySelectorAll("audio"), function (a) { a.pause(); });
    if (media.tagName === "AUDIO") each(document.querySelectorAll("video"), function (v) { if (!v.muted) v.pause(); });
  }, true);
})();
