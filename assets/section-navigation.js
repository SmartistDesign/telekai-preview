/* Direction follows the tab order, including browser history traversal.
   Project pages (work/<slug>/) open, close and step with a fade instead of a slide. */
(() => {
  const siteRoot = new URL("../", document.currentScript.src);
  const sections = ["./", "services/", "about/", "contact/"]
    .map(path => new URL(path, siteRoot).pathname);
  const lastSection = "telekai:section-exit:" + siteRoot.pathname;

  const projects = new URL("work/", siteRoot);

  // A project page lives under work/<slug>/ on this site.
  function isProject(address) {
    if (!address) return false;
    const url = new URL(address);
    return url.origin === projects.origin && url.pathname.startsWith(projects.pathname) && url.pathname.length > projects.pathname.length;
  }

  function sectionIndex(address) {
    if (!address) return -1;
    const url = new URL(address);
    const path = url.pathname.replace(/\/index\.html$/, "/").replace(/\/?$/, "/");
    return url.origin === siteRoot.origin ? sections.indexOf(path) : -1;
  }

  window.addEventListener("pageswap", ({ viewTransition: transition, activation }) => {
    if (!transition) return;
    const from = sectionIndex(location.href);
    const destination = activation?.entry?.url;
    const to = sectionIndex(destination);
    // Opening, closing or stepping between projects: a quiet fade, set up on the incoming page.
    if (transition.types && destination && (isProject(location.href) || isProject(destination))
        && (isProject(location.href) || from >= 0) && (isProject(destination) || to >= 0)) {
      transition.types.add("project-change");
      return;
    }
    if (!transition.types || from < 0 || (destination && (to < 0 || to === from))) {
      transition.skipTransition();
      return;
    }
    // A no-referrer policy can redact the previous URL even for a same-origin entry.
    // Keep only the exiting section and its history key, scoped to this tab.
    if (activation?.from?.key) {
      try { sessionStorage.setItem(lastSection, JSON.stringify([activation.from.key, from])); }
      catch { /* The incoming page can still use its navigation activation URL. */ }
    }
    transition.types.add("section-change");
  });

  window.addEventListener("pagereveal", ({ viewTransition: transition }) => {
    if (!transition) return;
    const previous = window.navigation?.activation?.from;
    const to = sectionIndex(location.href);
    const here = isProject(location.href), before = isProject(previous?.url);
    if (transition.types && (here || before) && (here || to >= 0) && (before || sectionIndex(previous?.url) >= 0)) {
      transition.types.add("project-change");
      transition.types.add(here ? (before ? "project-next" : "project-open") : "project-close");
      document.documentElement.classList.add("section-navigation");
      return;
    }
    let from = sectionIndex(previous?.url);
    if (from < 0 && previous?.key) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(lastSection));
        if (saved?.[0] === previous.key && Number.isInteger(saved[1])) from = saved[1];
      } catch { /* Storage is optional; an unknown origin uses native navigation. */ }
    }
    if (!transition.types || from < 0 || from >= sections.length || to < 0 || from === to) {
      transition.skipTransition();
      return;
    }
    transition.types.add("section-change");
    transition.types.add(to > from ? "section-forward" : "section-backward");
    document.documentElement.classList.add("section-navigation");
  });
})();
