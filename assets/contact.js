/* Page copy and suggested topics only. The shared Tele-Talk engine owns sessions. */
(() => {
  "use strict";
  const root = document.querySelector(".v2-contact[data-tt-root]");
  if (!root) return;

  const COPY = {
    welcome: "A good place to start.",
    heroTitle: "A conversation can open a lot of doors.",
    heroBody: "A task taking too long? An idea waiting to happen? Start with what your team needs.",
    talkPath: "Talk to Tele-Talk", emailPath: "Email our team",
    assistant: "Your AI conversation partner",
    journeyKicker: "From first thought to next step", journeyTitle: "Here’s how it works.",
    stepOne: "Describe your business", stepOneBody: "Tell us what you do and where work gets stuck.",
    stepTwo: "Explore the possibilities", stepTwoBody: "Talk through where AI could make a useful difference.",
    stepThree: "Hear from our team", stepThreeBody: "We review your conversation and follow up by email.",
    deskTitle: "Let’s talk about your work.",
    topicsTitle: "Not sure where to begin?", topicsBody: "Choose a starting point. You can make it your own.",
    topicRepetition: "Cut repetitive work", topicIdea: "Build an AI idea", topicTools: "Connect our tools", topicStart: "Find a place to start",
    topicsHint: "A topic fills in your message. You decide when to start.",
    topicAdded: "Added to your message. You can edit it before starting.",
    topicFull: "Your message is nearly full. Edit it before adding another topic.",
    formKicker: "Before we talk", formTitle: "A few details to get started.",
    formBody: "Your email helps our team follow up after the conversation.", optional: "Optional",
    mailKicker: "Straight to the team", mailTitle: "Prefer to put it in writing?",
    mailBody: "Send an idea, a question or a project brief. Tell us what you have in mind.",
    locationLabel: "Based in", location: "Vancouver, Canada", reachLabel: "Working with", reach: "Clients worldwide",
    trust: "About this conversation", topics: "Suggested conversation topics",
    elapsed: "Elapsed time", transcript: "Conversation transcript", typeMessage: "Type a message",
    voice: "Voice interface illustration", mailArt: "A dark email interface with a red send action"
  };
  const TOPICS = {
    repetition: "Our team spends too much time on repetitive work. I’d like to explore where AI could help.",
    idea: "I have an idea for an AI product or feature. I’d like to talk through what it would take to build it.",
    tools: "We use several tools that do not work well together. I’d like to explore how to connect them.",
    start: "I’m interested in using AI in our business, but I’m not sure where to start."
  };

  function applyCopy() {
    const copy = COPY;
    root.querySelectorAll("[data-contact-copy]").forEach(node => {
      const value = copy[node.getAttribute("data-contact-copy")];
      if (value != null) node.textContent = value;
    });
    root.querySelectorAll("[data-contact-aria]").forEach(node => {
      const value = copy[node.getAttribute("data-contact-aria")];
      if (value != null) node.setAttribute("aria-label", value);
    });
    root.querySelectorAll("[data-contact-alt]").forEach(node => {
      const value = copy[node.getAttribute("data-contact-alt")];
      if (value != null) node.setAttribute("alt", value);
    });
    const mailImage = root.querySelector(".v2c-mail-art img");
    if (mailImage) mailImage.alt = copy.mailArt;
  }

  const message = root.querySelector("#f-message");
  const leadForm = root.querySelector('[data-view="form"]');
  const status = root.querySelector("[data-contact-topic-status]");
  let lastSuggestion = "";
  root.addEventListener("click", event => {
    const button = event.target.closest("[data-contact-topic]");
    if (!button || !root.contains(button) || !message || (leadForm && leadForm.hidden)) return;
    const topic = TOPICS[button.getAttribute("data-contact-topic")];
    if (!topic) return;
    const suggestion = topic;
    const current = message.value.trim();
    const next = !current || current === lastSuggestion ? suggestion : current.includes(suggestion) ? current : current + "\n\n" + suggestion;
    const maxLength = message.maxLength > 0 ? message.maxLength : 2000;
    const full = next.length > maxLength;
    if (!full) {
      message.value = next;
      lastSuggestion = suggestion;
      message.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (status) {
      const key = full ? "topicFull" : "topicAdded";
      status.setAttribute("data-contact-copy", key);
      status.textContent = COPY[key];
    }
    message.focus();
  });

  function syncTopicAvailability() {
    root.querySelectorAll("[data-contact-topic]").forEach(button => {
      button.disabled = !!(leadForm && leadForm.hidden);
    });
  }
  if (leadForm) {
    const viewObserver = new MutationObserver(syncTopicAvailability);
    viewObserver.observe(leadForm, { attributes: true, attributeFilter: ["hidden"] });
  }
  syncTopicAvailability();
  applyCopy();
})();
