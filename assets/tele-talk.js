// Tele-Talk front end: form → OpenAI Realtime voice session over WebRTC → saved transcript.
// The OpenAI API key never reaches this file. The server hands back a short-lived
// client secret for one session (see server.mjs).
(function () {
  "use strict";

  // ---------- copy ----------
  var T = {
    eyebrow: "Contact Us", h1a: "Talking.", h1b: "Made simple.",
    lede: "Talk to our AI assistant /Tele-Talk anytime. It walks through your workflow or business with you, points out where AI can help, and our team follows up by email with a written summary.",
    t1: "No pitch", t2: "No charge", t3: "Just chat",
    name: "Name", company: "Company", email: "Email", message: "Message", messagePh: "What would you like to talk about?",
    consent: "I agree that the transcript of this conversation is stored for the TeleKai team's follow-up.",
    start: "Start Tele-Talk", micNote: "Your browser will ask for microphone access. Headphones give the best result.",
    typePh: "Or type a message", send: "Send", mute: "Mute mic", unmute: "Unmute mic", end: "Finish & save",
    saved: "The transcript is saved for the TeleKai team's follow-up.",
    length: "Length", turns: "Turns", again: "Start a new conversation", mail: "Email us instead",
    aiNote: "Tele-Talk is an AI assistant. It can make mistakes; our team confirms everything by email.",
    you: "You", bot: "Tele-Talk",
    errLead: "Please add your name and a valid email.", errConsent: "Please allow transcript storage before starting Tele-Talk.",
    sCreating: ["Connecting", "Creating session"], sMic: ["Connecting", "Requesting microphone"], sLink: ["Connecting", "Opening the voice line"],
    sListening: ["Listening", "Go ahead, I'm listening"], sSpeaking: ["Tele-Talk is speaking", "Jump in any time"],
    sThinking: ["Thinking", "One moment"], sMuted: ["Microphone muted", "Unmute to keep talking"], sEnded: ["Conversation ended", "Saving"],
    micDenied: "Microphone access was blocked. Allow the microphone for this page in your browser's address bar, then try again.",
    micMissing: "No microphone was found. Plug one in or check your sound settings, then try again.",
    insecure: "The microphone only works on https or on http://localhost. Open this page at http://localhost instead of an IP address.",
    noWebrtc: "This browser cannot run live voice. Please use a current version of Chrome, Edge, Safari or Firefox.",
    lineFailed: "The voice line could not be opened.", lineLost: "The voice connection dropped. What was said so far is saved.",
    timeWarn: "One minute left in this conversation.", timeUp: "Time limit reached. The conversation is saved.",
    backendDown: "The knowledge backend is not available, so answers about TeleKai may be limited.",
    backendFailed: "Tele-Talk could not look that up just now. Please ask again or put it another way.",
    backendSlow: "That lookup is taking too long. Please ask again.",
    typedFailed: "Your typed message was not delivered. It is back in the box so you can send it again.",
    liveProblem: "Tele-Talk reported a problem",
    offline: "Live voice is not available on this copy of the site right now. Please email us at ai@telekai.com and we will reply directly.",
    notReady: "Live voice is being set up and is not ready yet. Please email us at ai@telekai.com.",
    notDelivered: "[not delivered] ",
    heard: "(speech not transcribed)", previewNote: "Interface preview. No voice connection.",
    previewOffer: "Preview the interface without voice",
    doneTitle: "Thank you. The conversation is saved.", doneText: "Our team will read it and reply by email with a written summary and next steps.",
    doneEmptyTitle: "The session is closed.", doneEmptyText: "Nothing was recorded this time. You can start again whenever you like.",
    retrySave: "Retry save", saveFailed: "We could not confirm that the conversation was saved. Please retry before leaving this page.",
    sSaveFailed: ["Conversation ended", "Save not confirmed"],
    donePreviewTitle: "Interface preview complete.", donePreviewText: "This was a simulated conversation with no live voice connection.",
  };

  var $ = function (sel) { return document.querySelector(sel); };
  var el = function (name) { return document.querySelector('[data-el="' + name + '"]'); };
  var views = { form: $('[data-view="form"]'), live: $('[data-view="live"]'), done: $('[data-view="done"]') };
  var form = views.form;
  // This maintained website client always uses English, including session creation.
  var root = document.querySelector("[data-tt-root]") || document.documentElement;
  var API = (window.TELETALK_API_BASE || "").replace(/\/+$/, "");
  var previewRequested = /[?&]preview=1/.test(location.search);

  function applyCopy() {
    root.setAttribute("lang", "en");
    document.querySelectorAll("[data-i]").forEach(function (n) { var k = n.getAttribute("data-i"); if (T[k] != null) n.textContent = T[k]; });
    document.querySelectorAll("[data-ip]").forEach(function (n) { var k = n.getAttribute("data-ip"); if (T[k] != null) n.setAttribute("placeholder", T[k]); });
  }

  function show(name) { Object.keys(views).forEach(function (k) { views[k].hidden = k !== name; }); }
  function showError(node, text, extra) {
    node.hidden = !text; node.textContent = text || "";
    if (text && extra) node.appendChild(extra);
  }

  // ---------- session state ----------
  var S = null; // the running session
  function fresh() {
    return { id: null, writeKey: null, pc: null, dc: null, mic: null, audioCtx: null, raf: 0, state: null, muted: false,
      turns: {}, order: [], dirty: {}, startedAt: 0, tick: 0, flush: 0, ended: false, preview: false, maxMs: 15 * 60000,
      warned: false, botSpeaking: false, responding: false, pendingEvents: [], audioSegments: 0,
      mode: "realtime", cap: {}, capSeq: { user: 0, assistant: 0 }, seq: 0, capN: 0, outAt: 0, delegating: false,
      typed: {}, delegTimer: 0, finishing: false, usageSeconds: null, closeReason: "", closedConfirmed: false, onClosed: null, evN: 0 };
  }

  var STATES = { creating: "connecting", mic: "connecting", link: "connecting", listening: "listening", speaking: "speaking", thinking: "thinking", muted: "muted", ended: "ended", saveFailed: "ended" };
  function setState(name) {
    if (!S) return;
    S.state = name;
    var pair = T["s" + name.charAt(0).toUpperCase() + name.slice(1)] || ["", ""];
    el("state").textContent = pair[0]; el("sub").textContent = pair[1];
    el("orb").setAttribute("data-state", STATES[name] || "connecting");
  }
  function refreshState() {
    if (!S || S.ended || S.finishing || !S.live) return;
    setState(S.botSpeaking ? "speaking" : S.muted ? "muted" : (S.responding || S.delegating) ? "thinking" : "listening");
  }

  // ---------- transcript ----------
  var log = el("log");
  function nearBottom() { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; }
  function turn(id, role) {
    var t = S.turns[id];
    if (t) return t;
    var stick = nearBottom();
    var node = document.createElement("p");
    node.className = "msg " + (role === "user" ? "user" : "bot") + " pending";
    var who = document.createElement("b"); who.textContent = role === "user" ? T.you : T.bot;
    var body = document.createElement("span"); body.textContent = "…";
    node.appendChild(who); node.appendChild(body); log.appendChild(node);
    t = S.turns[id] = { id: id, role: role, text: "", at: new Date().toISOString(), node: node, body: body, done: false, source: "voice" };
    S.order.push(id);
    if (stick) log.scrollTop = log.scrollHeight;
    return t;
  }
  function setText(t, text, final) {
    var stick = nearBottom();
    t.text = text;
    t.body.textContent = text || "…";
    t.node.classList.toggle("pending", !text);
    if (final) { t.done = true; if (text) S.dirty[t.id] = true; }
    if (stick) log.scrollTop = log.scrollHeight;
  }
  function note(text) {
    var stick = nearBottom();
    var node = document.createElement("p"); node.className = "msg note"; node.textContent = text; log.appendChild(node);
    if (stick) log.scrollTop = log.scrollHeight;
  }

  // ---------- talking to our own server ----------
  function post(path, body, keepalive) {
    return fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: !!keepalive })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, status: r.status, data: data }; }); });
  }
  function collectDirty(session) {
    session = session || S;
    var out = [];
    Object.keys(session.dirty).forEach(function (id) { var t = session.turns[id]; if (t && t.text) out.push({ id: t.id, role: t.role, text: t.text, at: t.at, source: t.source }); });
    session.dirty = {};
    return out;
  }
  function flush(extra) {
    if (!S || !S.id) return Promise.resolve();
    var session = S;
    var body = Object.assign({ writeKey: session.writeKey, turns: collectDirty(session), events: session.pendingEvents.splice(0) }, extra || {});
    if (!body.turns.length && !body.events.length && !body.status) return Promise.resolve();
    function restore() {
      // A late response belongs to this session, even after a new one starts.
      body.turns.forEach(function (t) { session.dirty[t.id] = true; });
      session.pendingEvents = body.events.concat(session.pendingEvents);
    }
    return post("/api/sessions/" + session.id + "/events", body).then(function (response) {
      if (!response.ok) restore();
    }, restore);
  }
  function logEvent(type, detail) { if (S) S.pendingEvents.push({ type: type, detail: String(detail || "").slice(0, 400) }); }

  // ---------- audio level → orb ----------
  function meter(stream, kind) {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!S.audioCtx) S.audioCtx = new Ctx();
      if (S.audioCtx.state === "suspended" && S.audioCtx.resume) S.audioCtx.resume().catch(function () {});
      var src = S.audioCtx.createMediaStreamSource(stream);
      var an = S.audioCtx.createAnalyser(); an.fftSize = 256; src.connect(an);
      S[kind + "An"] = an;
      if (!S.raf) loop();
    } catch (e) { /* the meter is decoration; ignore */ }
  }
  function level(an) {
    if (!an) return 0;
    var buf = new Uint8Array(an.fftSize); an.getByteTimeDomainData(buf);
    var sum = 0;
    for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; sum += v * v; }
    return Math.min(1, Math.sqrt(sum / buf.length) * 3.2);
  }
  function loop() {
    if (!S || S.ended) return;
    if (S.mode === "live" && S.live && !S.finishing) {
      var out = level(S.outAn), t = Date.now();
      if (out > 0.05) S.outAt = t;
      var speaking = t - S.outAt < 450;
      if (speaking !== S.botSpeaking) { S.botSpeaking = speaking; if (speaking) { S.spoke = true; S.audioSegments++; if (S.delegating) setDelegating(false); } refreshState(); }
    }
    var lvl = S.botSpeaking ? level(S.outAn) : S.muted ? 0 : level(S.micAn);
    el("orb").style.setProperty("--lvl", lvl.toFixed(3));
    S.raf = requestAnimationFrame(loop);
  }

  // ---------- realtime events ----------
  function sendEvent(obj) {
    if (S && S.dc && S.dc.readyState === "open") { S.dc.send(JSON.stringify(obj)); return true; }
    return false;
  }
  function onEvent(ev) {
    var type = ev.type || "";
    var itemId = ev.item_id || (ev.item && ev.item.id);
    switch (type) {
      case "input_audio_buffer.speech_started":
        if (itemId) turn(itemId, "user");
        S.botSpeaking = false; S.responding = false; refreshState(); break;
      case "input_audio_buffer.speech_stopped":
        S.responding = true; refreshState(); break;
      case "conversation.item.added": case "conversation.item.created": case "conversation.item.done":
        if (ev.item && ev.item.type === "message" && itemId && (ev.item.role === "user" || ev.item.role === "assistant")) {
          var t0 = turn(itemId, ev.item.role);
          // typed messages arrive with their text already in the item
          var c = (ev.item.content || [])[0];
          if (c && c.type === "input_text" && c.text && !t0.text) { t0.source = "typed"; setText(t0, c.text, true); }
        }
        break;
      case "conversation.item.input_audio_transcription.delta":
        if (itemId) { var tu = turn(itemId, "user"); setText(tu, tu.text + (ev.delta || ""), false); }
        break;
      case "conversation.item.input_audio_transcription.completed":
        if (itemId) setText(turn(itemId, "user"), (ev.transcript || "").trim() || S.turns[itemId].text, true);
        break;
      case "conversation.item.input_audio_transcription.failed":
        if (itemId) setText(turn(itemId, "user"), T.heard, true);
        logEvent("transcription_failed", ev.error && ev.error.message); break;
      case "response.created":
        S.responding = true; refreshState(); break;
      case "response.output_audio_transcript.delta": case "response.audio_transcript.delta": case "response.output_text.delta": case "response.text.delta":
        if (itemId) { var ta = turn(itemId, "assistant"); setText(ta, ta.text + (ev.delta || ""), false); }
        break;
      case "response.output_audio_transcript.done": case "response.audio_transcript.done": case "response.output_text.done": case "response.text.done":
        if (itemId) { var td = turn(itemId, "assistant"); setText(td, (ev.transcript || ev.text || td.text || "").trim(), true); }
        break;
      case "output_audio_buffer.started":
        S.audioSegments++; S.botSpeaking = true; refreshState(); break;
      case "output_audio_buffer.stopped": case "output_audio_buffer.cleared":
        S.botSpeaking = false; refreshState(); break;
      case "response.done":
        S.responding = false;
        // close any assistant text that was cut short by an interruption
        S.order.forEach(function (id) { var t = S.turns[id]; if (t.role === "assistant" && !t.done && t.text) setText(t, t.text, true); });
        if (ev.response && ev.response.status === "failed") {
          var d = ev.response.status_details && ev.response.status_details.error;
          logEvent("response_failed", d && (d.message || d.code));
          showError(el("liveError"), (d && d.message) || "The assistant could not answer that. Please try again.");
        }
        refreshState(); break;
      case "error":
        logEvent("realtime_error", ev.error && (ev.error.message || ev.error.code));
        if (window.console) console.warn("[Tele-Talk] realtime error", ev.error);
        break;
    }
  }

  // ---------- GPT-Live events ----------
  // Live sends caption fragments without item ids and without an "end of turn"
  // event, and both sides can talk at once. Fragments are appended as received and
  // grouped into bubbles by speaker, using the fragment timestamps.
  function caption(role, ev) {
    var delta = ev.delta || "";
    if (!delta) return;
    var other = role === "user" ? "assistant" : "user";
    var c = S.cap[role], nowT = Date.now();
    var startMs = typeof ev.start_ms === "number" ? ev.start_ms : null, endMs = typeof ev.end_ms === "number" ? ev.end_ms : null;
    var gap = !c ? Infinity : (startMs != null && c.endMs != null) ? startMs - c.endMs : nowT - c.lastAt;
    var otherSpokeSince = c && S.capSeq[other] > c.seq;
    if (!c || gap > 2500 || (otherSpokeSince && gap > 700)) {
      if (c && c.t.text) c.t.done = true;
      var t = turn((role === "user" ? "u-" : "a-") + (++S.capN), role);
      t.at = new Date(S.startedAt && startMs != null ? S.startedAt + startMs : nowT).toISOString();
      c = S.cap[role] = { t: t, endMs: null, lastAt: nowT, seq: 0 };
    }
    setText(c.t, c.t.text + delta, false);
    S.dirty[c.t.id] = true;
    if (endMs != null) c.endMs = endMs;
    c.lastAt = nowT; c.seq = ++S.seq; S.capSeq[role] = S.seq;
  }
  function setDelegating(on) {
    clearTimeout(S.delegTimer);
    S.delegating = !!on;
    if (on) {
      var me = S;
      // never leave the page stuck on "Thinking" if the backend goes quiet
      S.delegTimer = setTimeout(function () { if (S === me && !me.ended && me.delegating) { me.delegating = false; logEvent("backend_timeout", "no backend result within 40s"); showError(el("liveError"), T.backendSlow); refreshState(); } }, 40000);
    }
    refreshState();
  }
  // A typed message is tracked by the event ids it was sent with, so a rejection
  // can put the text back in the box instead of silently dropping it.
  function failTyped(key) {
    var rec = S.typed[key];
    if (!rec) return false;
    delete S.typed[rec.a]; delete S.typed[rec.b];
    var input = el("typed").elements.text;
    if (!input.value.trim()) input.value = rec.text;
    setText(rec.turn, T.notDelivered + rec.text, true);
    rec.turn.node.classList.add("pending");
    return true;
  }
  function failLatestTyped() {
    var keys = Object.keys(S.typed);
    return keys.length ? failTyped(keys[keys.length - 1]) : false;
  }
  function backendProblem(kind, detail, clientEventId) {
    logEvent(kind, detail);
    var typedLost = clientEventId ? failTyped(clientEventId) : false;
    setDelegating(false);
    return typedLost;
  }
  function describe(er) { return [er.code, er.type, er.param, er.message].filter(Boolean).join(" | "); }
  // The assistant opens the call. Step 2 of OpenAI's greeting recipe: once the
  // session has started, send the opening instructions as commentary (text for the
  // model to say aloud, in its own words). The model is allowed to stay silent, so
  // if nothing has been said after a few seconds it is asked once more, firmly.
  function greet() {
    var me = S, text = me.greeting;
    if (!text) return;
    sendEvent({ type: "session.commentary.append", event_id: "greeting_1", delegation_id: null, content: text });
    me.greetTimer = setTimeout(function () {
      if (S !== me || me.ended || me.finishing || me.spoke || me.heardUser) return;
      logEvent("greeting_retry", "no speech 6s after the first greeting request");
      sendEvent({ type: "session.instructions.append", event_id: "greeting_2", delegation_id: null, content: text });
    }, 6000);
  }
  function onLiveEvent(ev) {
    var type = ev.type || "";
    switch (type) {
      case "session.started":
        if (S.live) break;
        S.live = true; S.startedAt = Date.now();
        S.tick = setInterval(tick, 500); S.flush = setInterval(flush, 2500);
        flush({ status: "live" }); refreshState();
        greet(); break;
      case "session.input_transcript.delta": S.heardUser = true; caption("user", ev); break;
      case "session.output_transcript.delta":
        S.spoke = true;
        if (S.delegating) setDelegating(false);
        S.typed = {}; // the assistant is answering: earlier typed messages got through
        caption("assistant", ev); break;
      case "session.delegation.created": setDelegating(true); break;
      case "response.event":
        var inner = ev.event || {}, it = inner.type || "";
        if (it === "response.completed") { setDelegating(false); break; }
        if (it === "response.failed" || it === "response.incomplete" || it === "error" || it === "response.error") {
          var ie = inner.error || (inner.response && (inner.response.error || inner.response.incomplete_details)) || {};
          var lost = backendProblem("backend_" + it.replace(/\./g, "_"), JSON.stringify(ie).slice(0, 300), null) || (it !== "response.incomplete" && failLatestTyped());
          showError(el("liveError"), lost ? T.typedFailed : T.backendFailed);
        }
        break;
      case "session.usage.updated":
        if (ev.usage && typeof ev.usage.seconds === "number") S.usageSeconds = ev.usage.seconds; break;
      case "session.closed":
        if (ev.usage && typeof ev.usage.seconds === "number") S.usageSeconds = ev.usage.seconds;
        S.closeReason = ev.reason || ""; S.closedConfirmed = true;
        if (S.onClosed) S.onClosed();
        else finish("live_" + (S.closeReason || "closed"), S.closeReason === "expired" ? T.timeUp : S.closeReason === "close_requested" ? "" : T.lineLost);
        break;
      case "error":
        var er = ev.error || {};
        if (window.console) console.warn("[Tele-Talk] live error", er);
        var cid = er.client_event_id || "";
        // a rejected mute/close command is not worth interrupting the visitor for
        if (/^(mute_|close_|greeting_)/.test(cid)) { logEvent("live_error", describe(er)); break; }
        var typedLost = backendProblem("live_error", describe(er), cid);
        if (!typedLost && /responses|tool_outputs|function_call_outputs|delegation/.test(String(er.code || "") + " " + String(er.param || ""))) typedLost = failLatestTyped();
        var text = typedLost ? T.typedFailed : er.code === "responses_validation_failed" ? T.backendDown : /responses|tool_outputs|function_call_outputs|delegation/.test(String(er.code || "") + " " + String(er.param || "")) ? T.backendFailed : T.liveProblem;
        showError(el("liveError"), text + (er.message ? " (" + String(er.message).slice(0, 200) + ")" : ""));
        break;
    }
  }
  function iceComplete(pc) {
    if (pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise(function (resolve) {
      var timer = setTimeout(done, 10000);
      function done() { clearTimeout(timer); pc.removeEventListener("icegatheringstatechange", check); resolve(); }
      function check() { if (pc.iceGatheringState === "complete") done(); }
      pc.addEventListener("icegatheringstatechange", check);
    });
  }
  // GPT-Live over WebRTC: the HTTP request made by our server starts the session.
  // The page then waits for session.started. It never sends session.start,
  // response.create or manual audio commits to open the conversation.
  function connectLive(d) {
    // "me" is this call's own session. Every later step checks it is still the
    // current one, so a slow answer from an abandoned attempt can never attach
    // itself to a newer conversation.
    var me = S;
    var current = function () { return S === me && !me.ended && !me.finishing; };
    var release = function (mic, pc) {
      try { if (mic) mic.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* already stopped */ }
      try { if (pc) pc.close(); } catch (e) { /* already closed */ }
    };
    me.mode = "live";
    setState("mic");
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (mic) {
      if (!current()) { release(mic, null); return; }
      me.mic = mic; meter(mic, "mic"); setState("link");
      var pc = me.pc = new RTCPeerConnection();
      pc.ontrack = function (e) {
        if (!current()) return;
        var audio = el("audio"); audio.srcObject = e.streams[0];
        var p = audio.play(); if (p && p.catch) p.catch(function () {});
        meter(e.streams[0], "out");
      };
      mic.getAudioTracks().forEach(function (t) { pc.addTrack(t, mic); });
      var dc = me.dc = pc.createDataChannel("oai-events");
      dc.addEventListener("message", function (e) { var ev; try { ev = JSON.parse(e.data); } catch (x) { return; } if (S === me && !me.ended) onLiveEvent(ev); });
      pc.addEventListener("connectionstatechange", function () {
        if (!current()) return;
        if (pc.connectionState === "failed" || pc.connectionState === "closed") finish("connection_lost", me.live ? T.lineLost : T.lineFailed);
      });
      // longer than the server's 20s limit on the OpenAI request, so the server answers first
      me.startTimer = setTimeout(function () { if (current() && !me.live) { logEvent("start_failed", "no session.started within 35s"); failBeforeLive(T.lineFailed); } }, 35000);
      return pc.createOffer().then(function (offer) { return pc.setLocalDescription(offer); }).then(function () { return iceComplete(pc); }).then(function () {
        if (!current()) { release(mic, pc); return null; }
        return post("/api/sessions/" + me.id + "/connect", { writeKey: me.writeKey, sdp: pc.localDescription.sdp });
      }).then(function (r) {
        if (r === null) return;
        if (!current()) {
          // this attempt was abandoned while the server was talking to OpenAI:
          // make sure nothing stays open on OpenAI's side, and never touch the new S
          release(mic, pc);
          if (r.ok) post("/api/sessions/" + me.id + "/hangup", { writeKey: me.writeKey }, true).catch(function () {});
          return;
        }
        if (!r.ok) throw new Error((r.data.error && r.data.error.message) || T.lineFailed);
        return pc.setRemoteDescription({ type: "answer", sdp: r.data.sdp });
      });
    }).catch(function (e) {
      if (!current()) return;
      var msg = e && e.message ? e.message : T.lineFailed;
      if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) msg = T.micDenied;
      else if (e && (e.name === "NotFoundError" || e.name === "OverconstrainedError")) msg = T.micMissing;
      logEvent("start_failed", (e && e.name ? e.name + ": " : "") + msg);
      failBeforeLive(msg);
    });
  }

  // ---------- start ----------
  function start(lead, preview) {
    S = fresh(); S.preview = !!preview;
    log.textContent = ""; showError(el("liveError"), ""); el("timer").textContent = "00:00";
    el("mute").setAttribute("aria-pressed", "false"); el("mute").firstElementChild.textContent = T.mute;
    setConversationControls(false);
    el("end").textContent = T.end;
    el("end").disabled = false;
    show("live"); setState("creating");

    if (!preview) {
      if (!window.isSecureContext) return failBeforeLive(T.insecure);
      if (!window.RTCPeerConnection || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return failBeforeLive(T.noWebrtc);
    }

    post("/api/sessions", Object.assign({}, lead, { consent: true, locale: "en", preview: !!preview })).then(function (r) {
      if (!r.ok) {
        var e = r.data.error || {};
        var extra = null;
        if (e.code === "missing_api_key") {
          extra = document.createElement("button"); extra.type = "button"; extra.className = "btn sm"; extra.style.marginTop = "10px"; extra.style.display = "flex";
          extra.textContent = T.previewOffer; extra.addEventListener("click", function () { start(lead, true); });
        }
        return failBeforeLive(e.message || "The session could not be created.", extra);
      }
      var d = r.data;
      S.id = d.sessionId; S.writeKey = d.writeKey; S.maxMs = (d.maxMinutes || 15) * 60000; S.greeting = d.greeting || "";
      if (d.preview) return runPreview(lead);
      return d.mode === "live" ? connectLive(d) : connect(d);
    }).catch(function (e) { failBeforeLive("Cannot reach the Tele-Talk server. Is it still running? (" + e.message + ")"); });
  }

  function failBeforeLive(message, extra) {
    if (S) { S.ended = true; cleanup(); if (S.id) post("/api/sessions/" + S.id + "/finish", { writeKey: S.writeKey, reason: "failed_to_start", events: [{ type: "client_error", detail: message }] }, true); }
    show("form");
    showError(el("formError"), message, extra);
    el("start").disabled = isUnavailable();
  }

  function connect(d) {
    setState("mic");
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (mic) {
      if (!S || S.ended) { mic.getTracks().forEach(function (t) { t.stop(); }); return; }
      S.mic = mic; meter(mic, "mic"); setState("link");

      var pc = S.pc = new RTCPeerConnection();
      pc.ontrack = function (e) {
        var audio = el("audio"); audio.srcObject = e.streams[0];
        var p = audio.play(); if (p && p.catch) p.catch(function () {});
        meter(e.streams[0], "out");
      };
      mic.getAudioTracks().forEach(function (t) { pc.addTrack(t, mic); });
      var dc = S.dc = pc.createDataChannel("oai-events");
      dc.addEventListener("open", function () {
        S.live = true; S.startedAt = Date.now();
        if (d.sessionUpdate) sendEvent({ type: "session.update", session: d.sessionUpdate });
        sendEvent({ type: "response.create" }); // the assistant greets first
        S.responding = true; refreshState();
        S.tick = setInterval(tick, 500); S.flush = setInterval(flush, 2500);
        flush({ status: "live" });
      });
      dc.addEventListener("message", function (e) { var ev; try { ev = JSON.parse(e.data); } catch (x) { return; } if (S && !S.ended) onEvent(ev); });
      pc.addEventListener("connectionstatechange", function () {
        if (!S || S.ended) return;
        if (pc.connectionState === "failed" || pc.connectionState === "closed") finish("connection_lost", S.live ? T.lineLost : T.lineFailed);
      });

      return pc.createOffer().then(function (offer) { return pc.setLocalDescription(offer); }).then(function () {
        return fetch(d.realtimeUrl, { method: "POST", body: pc.localDescription.sdp, headers: { Authorization: "Bearer " + d.clientSecret, "Content-Type": "application/sdp" } });
      }).then(function (r) {
        return r.text().then(function (text) {
          if (!r.ok) {
            var msg = text; try { msg = JSON.parse(text).error.message; } catch (x) { /* plain text */ }
            throw new Error(T.lineFailed + " " + String(msg).slice(0, 240));
          }
          return pc.setRemoteDescription({ type: "answer", sdp: text });
        });
      });
    }).catch(function (e) {
      if (!S || S.ended) return;
      var msg = e && e.message ? e.message : T.lineFailed;
      if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) msg = T.micDenied;
      else if (e && (e.name === "NotFoundError" || e.name === "OverconstrainedError")) msg = T.micMissing;
      logEvent("start_failed", (e && e.name ? e.name + ": " : "") + msg);
      failBeforeLive(msg);
    });
  }

  function tick() {
    if (!S || S.ended || S.finishing) return;
    var ms = Date.now() - S.startedAt;
    el("timer").textContent = clock(ms);
    if (!S.warned && S.maxMs - ms < 60000) { S.warned = true; note(T.timeWarn); }
    if (ms >= S.maxMs) finish("time_limit", T.timeUp);
  }
  function clock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }

  // ---------- finish ----------
  function setConversationControls(disabled) {
    el("mute").disabled = disabled;
    Array.prototype.forEach.call(el("typed").elements, function (control) { control.disabled = disabled; });
  }
  function cleanup() {
    if (!S) return;
    clearInterval(S.tick); clearInterval(S.flush); clearTimeout(S.previewTimer); clearTimeout(S.startTimer); clearTimeout(S.delegTimer); clearTimeout(S.greetTimer); cancelAnimationFrame(S.raf); S.raf = 0;
    try { if (S.dc) S.dc.close(); } catch (e) { /* already closed */ }
    try { if (S.pc) S.pc.close(); } catch (e) { /* already closed */ }
    if (S.mic) S.mic.getTracks().forEach(function (t) { t.stop(); });
    try { if (S.audioCtx) S.audioCtx.close(); } catch (e) { /* already closed */ }
    var audio = el("audio"); audio.pause(); audio.srcObject = null;
    el("orb").style.setProperty("--lvl", "0");
  }
  function finish(reason, message) {
    if (!S || S.ended || S.finishing) return;
    S.finishing = true; setState("ended"); el("end").disabled = true;
    setConversationControls(true);
    // Keep the result key with the saved completion state.
    S.resultMessageKey = ["lineLost", "lineFailed", "timeUp"].filter(function (key) { return message === T[key]; })[0] || "";
    var ms = S.startedAt ? Date.now() - S.startedAt : 0;
    if (S.mic) S.mic.getAudioTracks().forEach(function (t) { t.enabled = false; });
    // GPT-Live: ask for a graceful close and keep the line open until session.closed
    // arrives with the final usage. If it does not arrive, the server hangs up.
    var wait = Promise.resolve();
    if (S.mode === "live" && !S.closedConfirmed && S.dc && S.dc.readyState === "open") {
      wait = new Promise(function (resolve) {
        var timer = setTimeout(resolve, 8000);
        S.onClosed = function () { clearTimeout(timer); resolve(); };
        if (!sendEvent({ type: "session.close", event_id: "close_" + (++S.evN) })) { clearTimeout(timer); resolve(); }
      });
    }
    wait.then(function () { finishNow(reason, message, ms); });
  }
  function finishNow(reason, message, ms) {
    if (!S || S.ended) return;
    S.ended = true;
    // keep whatever text exists for turns that never got a final event
    S.order.forEach(function (id) { var t = S.turns[id]; if (!t.done && t.text) { t.done = true; S.dirty[id] = true; } });
    var count = S.order.filter(function (id) { return S.turns[id].text; }).length;
    var users = S.order.filter(function (id) { return S.turns[id].text && S.turns[id].role === "user"; }).length;
    var session = S, pc = S.pc;
    // connection facts for the admin "technical log": how much audio actually went each way
    var stats = pc && pc.getStats ? Promise.race([pc.getStats().then(function (report) {
      var sent = 0, recv = 0;
      report.forEach(function (r) {
        if (r.type === "outbound-rtp" && (r.kind === "audio" || r.mediaType === "audio")) sent += r.bytesSent || 0;
        if (r.type === "inbound-rtp" && (r.kind === "audio" || r.mediaType === "audio")) recv += r.bytesReceived || 0;
      });
      return "mic_audio_bytes_sent=" + sent + " assistant_audio_bytes_received=" + recv;
    }).catch(function () { return ""; }), new Promise(function (r) { setTimeout(function () { r(""); }, 600); })]) : Promise.resolve("");
    stats.then(function (line) {
    session.pendingEvents.push({ type: "call_stats", detail: (line ? line + " " : "") + "user_turns=" + users + " assistant_turns=" + (count - users) + " assistant_audio_segments=" + session.audioSegments + " seconds=" + Math.round(ms / 1000) + (session.mode === "live" ? " live_usage_seconds=" + (session.usageSeconds == null ? "unknown" : session.usageSeconds) + " closed_confirmed=" + session.closedConfirmed + " close_reason=" + (session.closeReason || "none") : "") });
    cleanup();
    // An in-flight flush may still fail; finish must include every known turn.
    // The server upserts by turn id, so repeating already saved text is safe.
    session.dirty = {};
    session.order.forEach(function (id) { if (session.turns[id].text) session.dirty[id] = true; });
    var body = { writeKey: session.writeKey, reason: reason, turns: collectDirty(session), events: session.pendingEvents.splice(0) };
    if (session.mode === "live") body.usage = { seconds: session.usageSeconds, confirmed: session.closedConfirmed, closeReason: session.closeReason };
    session.result = { count: count, ms: ms, message: message || "", messageKey: session.resultMessageKey };
    // Retain the exact final payload until the server confirms it, including on retry.
    session.finalSave = body;
    saveFinal(session);
    });
  }

  function renderDone(session) {
    var result = session.result;
    var message = result.messageKey ? T[result.messageKey] : result.message;
    el("doneTitle").textContent = session.preview ? T.donePreviewTitle : result.count ? T.doneTitle : T.doneEmptyTitle;
    el("doneText").textContent = session.preview ? T.donePreviewText : (message ? message + " " : "") + (result.count ? T.doneText : T.doneEmptyText);
    el("doneLen").textContent = clock(result.ms); el("doneTurns").textContent = String(result.count);
  }

  function saveFinal(session) {
    if (S !== session || !session.finalSave || session.saveState === "saving" || session.saveState === "saved") return;
    session.saveState = "saving";
    el("end").disabled = true;
    el("end").textContent = T.end;
    showError(el("liveError"), "");
    setState("ended");
    function failed() {
      if (S !== session) return;
      session.saveState = "failed";
      setState("saveFailed");
      showError(el("liveError"), T.saveFailed);
      el("end").textContent = T.retrySave;
      el("end").disabled = false;
    }
    var payload = session.finalSave;
    var offset = 0;
    function sendNext() {
      if (S !== session) return;
      // The existing server accepts at most 200 turns per request.
      // Confirm every earlier chunk before closing with the final chunk.
      if (payload.turns.length - offset > 200) {
        var chunk = { writeKey: payload.writeKey, turns: payload.turns.slice(offset, offset + 200), events: [] };
        return post("/api/sessions/" + session.id + "/events", chunk).then(function (response) {
          if (!response.ok) return failed();
          offset += 200;
          return sendNext();
        }, failed);
      }
      var finalChunk = Object.assign({}, payload, { turns: payload.turns.slice(offset) });
      // This foreground save may contain a full transcript; do not subject it
      // to the browser's small keepalive request quota. Pagehide has its own beacon.
      return post("/api/sessions/" + session.id + "/finish", finalChunk).then(function (response) {
        if (!response.ok) return failed();
        if (S !== session) return;
        session.saveState = "saved";
        renderDone(session);
        show("done");
      }, failed);
    }
    sendNext();
  }

  // ---------- interface preview (no API key needed) ----------
  function runPreview(lead) {
    S.preview = true;
    S.live = true; S.startedAt = Date.now(); S.tick = setInterval(tick, 500);
    note(T.previewNote);
    var script = [
      ["assistant", "Hi " + lead.name + ", I'm Tele-Talk. Tell me a little about what your company does, and the one thing you'd most like to fix right now."],
      ["user", "We run an online resale business. Every day the team photographs, describes and prices a few hundred items by hand."],
      ["assistant", "That kind of repetitive intake work is a good fit for AI. We built something similar for a Canadian auction business: one photo, and the tool identifies the item, writes the listing and runs a price check. How many people handle intake today?"],
    ];
    var i = 0;
    (function next() {
      if (!S || S.ended || i >= script.length) { if (S && !S.ended) { S.botSpeaking = false; S.responding = false; refreshState(); } return; }
      var role = script[i][0], text = script[i][1], t = turn("preview-" + i, role), words = text.split(/(\s+)/), n = 0;
      t.source = "preview"; S.botSpeaking = role === "assistant"; S.responding = false; refreshState();
      (function type() {
        if (!S || S.ended) return;
        n += 2; setText(t, words.slice(0, n).join(""), n >= words.length);
        el("orb").style.setProperty("--lvl", (0.15 + Math.random() * 0.5).toFixed(2));
        if (n < words.length) S.previewTimer = setTimeout(type, 70);
        else { i++; S.botSpeaking = false; refreshState(); S.previewTimer = setTimeout(next, 900); }
      })();
    })();
  }

  // ---------- wiring ----------
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (isUnavailable()) { showAvailability(); return; }
    var v = function (n) { return (form.elements[n].value || "").trim(); };
    var msg = "";
    if (!v("name") || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v("email"))) msg = T.errLead;
    else if (!form.elements.consent.checked) msg = T.errConsent;
    showError(el("formError"), msg);
    if (msg) return;
    el("start").disabled = true;
    start({ name: v("name"), company: v("company"), email: v("email"), message: v("message") }, previewRequested);
  });
  el("end").addEventListener("click", function () { if (S && S.saveState === "failed") saveFinal(S); else finish("finished"); });
  el("again").addEventListener("click", function () { S = null; el("start").disabled = isUnavailable(); showError(el("formError"), ""); show("form"); showAvailability(); });
  el("mute").addEventListener("click", function () {
    if (!S || S.ended || S.finishing) return;
    S.muted = !S.muted;
    if (S.mic) S.mic.getAudioTracks().forEach(function (t) { t.enabled = !S.muted; });
    if (S.mode === "live") sendEvent({ type: S.muted ? "session.input_audio.mute" : "session.input_audio.unmute", event_id: "mute_" + (++S.evN) });
    el("mute").setAttribute("aria-pressed", S.muted ? "true" : "false");
    el("mute").firstElementChild.textContent = S.muted ? T.unmute : T.mute;
    refreshState();
  });
  el("typed").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = e.target.elements.text, text = input.value.trim();
    if (!text || !S || S.ended || S.finishing) return;
    if (S.preview) { var t = turn("typed-" + Date.now(), "user"); t.source = "typed"; setText(t, text, true); input.value = ""; return; }
    if (S.mode === "live") {
      // typed text goes to the Responses backend as a user message; the voice model speaks the result
      var n = ++S.evN, idA = "typed_" + n, idB = "typed_go_" + n;
      if (!sendEvent({ type: "response.item.create", event_id: idA, item: { type: "message", role: "user", content: [{ type: "input_text", text: text }] } })) { showError(el("liveError"), T.typedFailed); return; }
      sendEvent({ type: "response.create", event_id: idB });
      var tt = turn("typed-" + n, "user"); tt.source = "typed"; setText(tt, text, true);
      S.typed[idA] = S.typed[idB] = { text: text, turn: tt, a: idA, b: idB };
      showError(el("liveError"), "");
      input.value = ""; setDelegating(true); return;
    }
    if (!sendEvent({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text: text }] } })) return;
    sendEvent({ type: "response.create" });
    input.value = ""; S.responding = true; refreshState();
  });
  // save what we have if the tab is closed mid-conversation
  window.addEventListener("pagehide", function () {
    if (!S || S.ended || !S.id) return;
    S.order.forEach(function (id) { var t = S.turns[id]; if (t.text) S.dirty[id] = true; });
    var body = JSON.stringify({ writeKey: S.writeKey, reason: "page_closed", turns: collectDirty(), events: [], usage: S.mode === "live" ? { seconds: S.usageSeconds, confirmed: false, closeReason: "page_closed" } : undefined });
    if (navigator.sendBeacon) navigator.sendBeacon(API + "/api/sessions/" + S.id + "/finish", new Blob([body], { type: "application/json" }));
  });

  // If the page is opened without the Tele-Talk server behind it (for example a
  // static copy of the site), say so instead of failing after the form is filled in.
  var availability = "";
  function isUnavailable() { return !!availability && !(availability === "notReady" && previewRequested); }
  function showAvailability() {
    if (!isUnavailable() || !views.form || views.form.hidden) return;
    el("start").disabled = true;
    showError(el("formError"), T[availability]);
  }
  fetch(API + "/api/config", { headers: { Accept: "application/json" } }).then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); }).then(function (c) {
    if (!c || c.ready !== true) { availability = "notReady"; showAvailability(); }
  }).catch(function () {
    availability = "offline"; el("start").disabled = true; showAvailability();
  });

  applyCopy();
})();
