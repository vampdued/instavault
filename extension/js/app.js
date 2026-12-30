(() => {
  const PAUSE_ICON_PATH =
    "M15 1c-3.3 0-6 1.3-6 3v40c0 1.7 2.7 3 6 3s6-1.3 6-3V4c0-1.7-2.7-3-6-3zm18 0c-3.3 0-6 1.3-6 3v40c0 1.7 2.7 3 6 3s6-1.3 6-3V4c0-1.7-2.7-3-6-3z";
  const MEDIA_EXT_IMAGE = "jpg";
  const MEDIA_EXT_VIDEO = "mp4";
  const MEDIA_TYPE_IMAGE = 1;
  const MEDIA_TYPE_VIDEO = 2;
  const MEDIA_TYPE_CAROUSEL = 8;
  const FILTER_OK = "ok";
  const FILTER_STOP = "stop";
  const FILTER_SKIP = "skip";

  function getCurrentRoute() {
    if (
      window.InstaVaultRoutes &&
      typeof window.InstaVaultRoutes.classifyInstagramRoute === "function"
    ) {
      return window.InstaVaultRoutes.classifyInstagramRoute(location.href);
    }
    if (typeof window.classifyInstagramRoute === "function") {
      return window.classifyInstagramRoute(location.href);
    }
    return {
      type: "unknown",
      username: null,
      shortcode: null,
      highlightId: null,
      mediaId: null,
      audioId: null,
      locationId: null,
      collectionId: null,
      isReserved: false,
      pathname: location.pathname,
      segments: [],
    };
  }

  function getCurrentCapabilities(route = getCurrentRoute()) {
    if (
      window.InstaVaultRoutes &&
      typeof window.InstaVaultRoutes.getRouteCapabilities === "function"
    ) {
      return window.InstaVaultRoutes.getRouteCapabilities(route);
    }
    return { type: (route && route.type) || "unknown" };
  }

  function shortcodeToPk(shortcode) {
    if (
      window.InstaVaultRoutes &&
      typeof window.InstaVaultRoutes.shortcodeToPk === "function"
    ) {
      return window.InstaVaultRoutes.shortcodeToPk(shortcode);
    }
    return null;
  }

  function getRouteUsername(route = getCurrentRoute()) {
    return route.username || (route.segments && route.segments[0]) || null;
  }

  function getCollectionId(route = getCurrentRoute()) {
    if (route.collectionId) return route.collectionId;
    const segs = route.segments || [];
    return segs.length ? segs[segs.length - 1] : null;
  }

  function getSearchQuery() {
    return new URLSearchParams(location.search).get("q");
  }

  function getReelShortcode(route = getCurrentRoute()) {
    return route.type === "reel" || route.type === "reels_feed"
      ? route.shortcode
      : null;
  }

  function compareByTakenAtDesc(a, b) {
    return a.takenAt < b.takenAt ? 1 : a.takenAt > b.takenAt ? -1 : 0;
  }

  function compareByResolutionDesc(a, b) {
    let aw = a.width || a.config_width || null,
      bw = b.width || b.config_width || null,
      ah = a.height || a.config_height || null,
      bh = b.height || b.config_height || null;
    return aw && bw && aw !== ah && bw !== bh
      ? aw !== bw
        ? bw > aw
          ? 1
          : -1
        : bh > ah
          ? 1
          : -1
      : 0;
  }

  function randomFallbackId() {
    return Math.floor(Math.random() * 9e9) + 1;
  }

  function isProfileHeaderPresent(username) {
    if (
      document.querySelector(
        `a[href*="${username}/followers/"], a[href*="${username}/following/"]`,
      )
    ) {
      return true;
    }
    let header = document.querySelector("main header section");
    return Boolean(
      header && header.innerText && header.innerText.toLowerCase().includes(username),
    );
  }

  let activeProfileWaitCleanup = null;
  function waitForProfileReady(username, cb) {
    if (!username) return cb(false);
    if (activeProfileWaitCleanup) {
      activeProfileWaitCleanup();
      activeProfileWaitCleanup = null;
    }
    let intervalId = null;
    let timeoutId = null;
    function cleanup() {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (activeProfileWaitCleanup === cleanup) {
        activeProfileWaitCleanup = null;
      }
    }
    function check() {
      if (typeof document !== "undefined" && document.hidden) return false;
      if (username && isProfileHeaderPresent(username)) {
        cleanup();
        cb(username !== "explore");
        return true;
      }
      return false;
    }
    if (!check()) {
      cleanup();
      activeProfileWaitCleanup = cleanup;
      intervalId = setInterval(check, 50);
      timeoutId = setTimeout(function () {
        cleanup();
        cb(false);
      }, 1e4);
    }
  }

  function waitForReelsFeedReady(cb) {
    let timeoutId = null;
    let intervalId = setInterval(function () {
      const route = getCurrentRoute();
      if ((route.type === "reels_feed" && route.shortcode) || document.querySelector("video")) {
        clearInterval(intervalId);
        intervalId = null;
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        cb(true);
      }
    }, 50);
    timeoutId = setTimeout(function () {
      clearInterval(intervalId);
      intervalId = null;
      cb(false);
    }, 5e3);
  }

  function resolvePageRoute(cb) {
    const route = getCurrentRoute();
    if (route.type === "reels_feed") {
      return waitForReelsFeedReady(function (ready) {
        cb(ready ? route : null);
      });
    }
    if (route.type === "profile") {
      return waitForProfileReady(getRouteUsername(route), function (ready) {
        cb(ready ? route : null);
      });
    }
    if (route.type === "reserved" || route.type === "unknown") {
      return cb(null);
    }
    return cb(route);
  }

  function getDownloadStatus() {
    return new Promise(function (resolve) {
      chrome.runtime.sendMessage({ title: "get_download_status" }, function (res) {
        resolve(res);
      });
    });
  }

  function getSavedInputDate() {
    return new Promise(function (resolve) {
      let d = new Date();
      d.setMonth(d.getMonth() - 1);
      let fallback = d.getTime() / 1e3;
      const route = getCurrentRoute();
      const caps = getCurrentCapabilities(route);
      chrome.storage.local.get("inputDate", function (data) {
        if (!data || !data.inputDate || !caps.isUserRoute) return resolve(fallback);
        let username = getRouteUsername(route);
        if (username && isProfileHeaderPresent(username)) {
          let key = username + "_" + route.type;
          return resolve(data.inputDate[key] || fallback);
        }
        return resolve(fallback);
      });
    });
  }

  function isDarkTheme() {
    let stored = null;
    try {
      stored = localStorage.getItem("igt");
    } catch (_) {}
    let bgColor = "";
    try {
      let el = document.body || document.documentElement;
      if (el) bgColor = window.getComputedStyle(el).backgroundColor || "";
    } catch (_) {}
    const signals = {
      htmlClasses: Array.from(document.documentElement.classList || []),
      bodyClasses: document.body ? Array.from(document.body.classList || []) : [],
      dataTheme: document.documentElement.getAttribute("data-theme"),
      storedTheme: stored,
      bgColor,
      prefersDark: Boolean(
        window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
      ),
    };
    if (
      window.InstaVaultDomHelpers &&
      typeof window.InstaVaultDomHelpers.detectDarkTheme === "function"
    ) {
      return window.InstaVaultDomHelpers.detectDarkTheme(signals);
    }
    if (
      signals.htmlClasses.includes("__fb-dark-mode") ||
      signals.htmlClasses.includes("dark") ||
      signals.bodyClasses.includes("__fb-dark-mode") ||
      signals.bodyClasses.includes("dark") ||
      signals.dataTheme === "dark" ||
      signals.bodyClasses.includes("_a83e") ||
      signals.htmlClasses.includes("_a83e") ||
      stored === "dark"
    ) {
      return true;
    }
    const normalizedBg = bgColor.trim().toLowerCase();
    if (normalizedBg && normalizedBg !== "transparent") {
      const m = normalizedBg.match(
        /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/,
      );
      if (m) {
        const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
        if (alpha > 0) {
          return 0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3] < 128;
        }
      }
    }
    return signals.prefersDark;
  }

  function pauseActiveMedia() {
    let pathEl = document.querySelector(`svg path[d*="${PAUSE_ICON_PATH}"]`) || null;
    if (!pathEl) return;
    let btn = pathEl.closest("button") || null;
    btn ? btn.click() : pathEl.parentElement.parentElement.click();
  }

  function normalizeMediaItem(raw, meta) {
    return {
      username: meta._userName,
      id: raw.id || raw.pk || randomFallbackId(),
      url: meta.url,
      fileExt: meta.fileExt,
      takenAt: meta.takenAt,
      collectionName: meta._collectionName || meta.collectionName || null,
      shortcode: meta.shortcode || meta.code || meta.id || meta.pk || null,
      y: meta.creationTime.getFullYear().toString(),
      m: (meta.creationTime.getMonth() + 1).toString().padStart(2, "0"),
      d: meta.creationTime.getDate().toString().padStart(2, "0"),
      time: meta.creationTime.toTimeString().slice(0, 8).replace(/:/g, ""),
      tm: new Date().getTime().toString(),
      dm: meta.creationTime.toISOString().split("T")[0],
      q: `${meta.width}x${meta.height}`,
      desc: (raw.caption && raw.caption.text) || "",
      lc: raw.like_count || null,
      pc: raw.play_count || null,
      cc: raw.comment_count || null,
      pt: meta.pageType,
      loc:
        (raw.location && raw.location.name) ||
        (raw.location && raw.location.short_name) ||
        (raw.location && raw.location.city) ||
        "",
      index: meta.index || null,
      prefix: chrome.i18n.getMessage("massPrefix"),
      isThumb: meta.isThumb || false,
    };
  }

      function formatLocalDate(d) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
      }
      function parseLocalDate(str) {
        if (typeof str !== "string") return null;
        const m = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      }
      function a(t) {
        if (
          ((O.downloadingFlag = !1),
          (c.isLoaderActive = !1),
          c.$t(),
          getCurrentCapabilities().isStoryOrHighlight)
        ) {
          let t = document.querySelector('svg[aria-label="Play"]');
          if (t) return t.parentElement.click();
        }
      }
      function u(t) {
        if (
          ((O.downloadingFlag = !1),
          c.$t(),
          getCurrentCapabilities().isStoryOrHighlight)
        ) {
          let t = document.querySelector('svg[aria-label="Play"]');
          if (t) return t.parentElement.click();
        }
      }
      class c {
        static isCancelState = !1;
        static isLoaderActive = !1;
        static autoDismissTimeout = null;
        static $t() {
          if (c.autoDismissTimeout) {
            clearTimeout(c.autoDismissTimeout);
            c.autoDismissTimeout = null;
          }
          ((O.downloadingFlag = !1), (c.isLoaderActive = !1), (c.isCancelState = !0));
          let t = document.querySelector(".mdfi-dialog-base"),
            e = document.querySelector(".mdfi-interceptor-loader-base");
          if (t) {
            if (typeof t.close === "function" && t.open) {
              try { t.close(); } catch (_) {}
            }
            t.remove();
          }
          e && e.remove();
        }
        static xt(t) {
          let dialog = document.querySelector(".mdfi-dialog-base");
          if (!dialog) return;
          let existingLoader = dialog.querySelector(".mdfi-dialog-loader-base");
          if (existingLoader) existingLoader.remove();
          let loader = document.createElement("div");
          loader.className = "mdfi-dialog-loader-base";
          const row = document.createElement("div");
          row.className = "mdfi-dialog-status-row";
          const iconWrap = document.createElement("span");
          iconWrap.setAttribute("aria-hidden", "true");
          iconWrap.innerHTML = `<svg class="mdfi-dialog-notice-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
          const msg = document.createElement("span");
          msg.className = "mdfi-dialog-message-base";
          msg.setAttribute("role", "alert");
          msg.textContent = typeof t === "string" ? t : String(t || "");
          row.appendChild(iconWrap);
          row.appendChild(msg);
          const footer = document.createElement("div");
          footer.className = "mdfi-dialog-footer mdfi-dialog-footer-end";
          const msgText = typeof t === "string" ? t : String(t || "");
          if (/offline|not responding|running/i.test(msgText)) {
            const retryBtn = document.createElement("button");
            retryBtn.type = "button";
            retryBtn.className = "mdfi-dialog-cancel-base";
            retryBtn.textContent = "Retry";
            retryBtn.addEventListener("click", function () {
              a();
              E.refreshDaemonStatus();
            });
            footer.appendChild(retryBtn);
          }
          const closeBtn = document.createElement("button");
          closeBtn.type = "button";
          closeBtn.className = "mdfi-dialog-cancel-base iv-btn-primary";
          closeBtn.setAttribute("autofocus", "");
          closeBtn.textContent = chrome.i18n.getMessage("dialogClose") || "Close";
          closeBtn.addEventListener("click", a);
          footer.appendChild(closeBtn);
          loader.appendChild(row);
          loader.appendChild(footer);
          dialog.appendChild(loader);
          closeBtn.focus();
        }
        static Et(t) {
          ((O.downloadingFlag = !1), c.$t(), c.Tt("notice"), c.xt(t));
        }
        static Pt(t) {
          if (c.isCancelState) return;
          if (!c.isLoaderActive) {
            if (window.InstaVaultClient) window.InstaVaultClient.notifySyncStart("", "preparing");
            c.Tt("progress");
            let loader = document.createElement("div");
            loader.className = "mdfi-dialog-loader-base";
            loader.innerHTML = `
              <div class="mdfi-dialog-status-row">
                <span class="mdfi-dialog-status-text" role="status">${chrome.i18n.getMessage("dialogArchiving") || "Saving media to InstaVault…"}</span>
              </div>
              <progress class="mdfi-dialog-progress-full-base" max="100" value="0" aria-label="Save progress"></progress>
              <div class="mdfi-dialog-footer">
                <span class="mdfi-dialog-subtext">${chrome.i18n.getMessage("dialogSubtext") || "Saved locally on your device"}</span>
                <button type="button" class="mdfi-dialog-cancel-base">${chrome.i18n.getMessage("dialogCancel") || "Cancel"}</button>
              </div>
            `;
            let dialog = document.querySelector(".mdfi-dialog-base");
            if (dialog) dialog.appendChild(loader);
            let btn = document.querySelector(".mdfi-dialog-cancel-base");
            if (btn) btn.addEventListener("click", u);
          }
          let pct = Math.min(100, Math.max(0, parseInt(t) || 0));
          let percEl = document.querySelector(".mdfi-dialog-progress-percantage-base");
          let barEl = document.querySelector(".mdfi-dialog-progress-full-base");
          let statusEl = document.querySelector(".mdfi-dialog-status-text");
          let titleEl = document.querySelector(".mdfi-dialog-title-base");
          let cancelBtn = document.querySelector(".mdfi-dialog-cancel-base");
          let dialogEl = document.querySelector(".mdfi-dialog-base");

          if (barEl) {
            if (barEl.tagName === "PROGRESS") {
              barEl.value = pct;
            } else {
              barEl.style.width = pct + "%";
            }
          }
          if (percEl) {
            percEl.textContent = pct + "%";
          }
          if (pct >= 100) {
            if (dialogEl) dialogEl.classList.add("mdfi-dialog-complete");
            if (titleEl) {
              titleEl.textContent =
                chrome.i18n.getMessage("dialogCompleteTitle") || "Saved to InstaVault";
            }
            if (statusEl) {
              statusEl.innerHTML = `
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
                <span>${chrome.i18n.getMessage("downloadDoneSuccess") || "Saved successfully"}</span>
              `;
            }
            if (cancelBtn) {
              if (!cancelBtn.classList.contains("mdfi-btn-complete")) {
                cancelBtn.textContent = "Done";
                cancelBtn.classList.add("mdfi-btn-complete");
                cancelBtn.removeEventListener("click", u);
                cancelBtn.addEventListener("click", a);
                cancelBtn.focus();
              }
            }
          }
        }
        static Tt(mode = "progress") {
          c.isLoaderActive = !0;
          if (c.autoDismissTimeout) {
            clearTimeout(c.autoDismissTimeout);
            c.autoDismissTimeout = null;
          }
          E.Ke();
          const isNotice = mode === "notice";
          const titleText = isNotice
            ? chrome.i18n.getMessage("dialogNoticeTitle") || "Notice"
            : chrome.i18n.getMessage("dialogTitle") || "Saving to InstaVault";
          const e = document.createElement("dialog");
          e.className = "mdfi-dialog-base";
          e.setAttribute("aria-labelledby", "ivModalTitle");
          e.innerHTML = `
            <div class="mdfi-dialog-header">
              <div class="mdfi-dialog-brand">
                <div class="mdfi-dialog-logo-base" aria-hidden="true"></div>
                <h2 id="ivModalTitle" class="mdfi-dialog-title-base">${titleText}</h2>
              </div>
              ${isNotice ? "" : '<span class="mdfi-dialog-progress-percantage-base">0%</span>'}
            </div>
          `;
          e.addEventListener("cancel", function (ev) {
            ev.preventDefault();
            if (isNotice || e.classList.contains("mdfi-dialog-complete")) a();
            else u();
          });
          e.addEventListener("click", function (ev) {
            if (ev.target !== e) return;
            if (!isNotice && !e.classList.contains("mdfi-dialog-complete")) return;
            const rect = e.getBoundingClientRect();
            const inside =
              ev.clientX >= rect.left &&
              ev.clientX <= rect.right &&
              ev.clientY >= rect.top &&
              ev.clientY <= rect.bottom;
            if (!inside) a();
          });
          if (typeof e.showModal === "function") {
            document.body.appendChild(e);
            try {
              e.showModal();
            } catch (_) {
              e.setAttribute("open", "");
              const t = document.createElement("div");
              t.className = "mdfi-interceptor-loader-base";
              document.body.appendChild(t);
            }
          } else {
            const t = document.createElement("div");
            t.className = "mdfi-interceptor-loader-base";
            document.body.appendChild(t);
            e.setAttribute("open", "");
            document.body.appendChild(e);
          }
        }
      }
      class l {
        static async At(t = null) {
          if ((t || (t = getRouteUsername()), !t)) return null;
          if (!window.InstaVaultStoryEngine) return null;
          return window.InstaVaultStoryEngine.getUserId(t);
        }
        static St(t, e = !1) {
          return new Promise(function (i, n) {
            chrome.runtime.sendMessage(
              { title: "get_user_info", userName: t, rawData: e },
              function (t) {
                if (!t || (t && t.err)) return i(null);
                i(t);
              },
            );
          });
        }
      }
      const f = {
        Nt: "_",
        Dt: {
          isDwThumb: !1,
          fileNamePattern: "<username>/<id>",
        },
        Ut: null,
        Ct() {
          let t = this;
          return new Promise(function (e) {
            chrome.storage.local.get("settings", function (i) {
              let n = (i && i.settings) || null;
              return (n || (n = t.Dt), e(n));
            });
          });
        },
        Bt() {
          let t = this;
          return new Promise(function (e) {
            t.Ct().then(function (i) {
              return ((t.Ut = (i && i.isDwThumb) || !1), e(t.Ut));
            });
          });
        },
        Rt(t) {
          chrome.storage.local.set({ settings: t });
        },
        zt() {
          let t = this;
          chrome.storage.local.get("settings", function (e) {
            let i = (e && e.settings) || null;
            (i || (i = t.Dt), chrome.storage.local.set({ settings: i }));
          });
        },
      };
      class d {
        static Ft(t) {
          let e = t.media || t,
            i = [],
            n = null,
            r = null;
          const route = getCurrentRoute();
          const caps = getCurrentCapabilities(route);
          (caps.isUserRoute && (n = R.Ot()),
            caps.isSavedCollection && (r = R.Lt()));
          let s = e.taken_at || e.taken_at_timestamp || null,
            a = s && new Date(1e3 * parseInt(s));
          if (e.media_type === MEDIA_TYPE_IMAGE) {
            if (
              !e.image_versions2 &&
              !e.image_versions2.candidates &&
              !e.image_versions2.candidates.length
            )
              return null;
            let t = e.image_versions2.candidates.sort(compareByResolutionDesc);
            n || (n = (e.user && e.user.username) || randomFallbackId());
            let u = normalizeMediaItem(e, {
              _userName: n,
              url: t[0].src || t[0].url,
              width: t[0].width,
              height: t[0].height,
              takenAt: s,
              fileExt: MEDIA_EXT_IMAGE,
              collectionName: r,
              pageType: route.type,
              creationTime: a,
            });
            i.push(u);
          } else if (e.media_type === MEDIA_TYPE_VIDEO) {
            if (!e.video_versions && !e.video_versions.length) return null;
            let t = e.video_versions.sort(compareByResolutionDesc);
            n || (n = (e.user && e.user.username) || randomFallbackId());
            let u = normalizeMediaItem(e, {
              _userName: n,
              url: t[0].src || t[0].url,
              width: t[0].width,
              height: t[0].height,
              fileExt: MEDIA_EXT_VIDEO,
              takenAt: s,
              collectionName: r,
              pageType: route.type,
              creationTime: a,
            });
            if ((i.push(u), f.Ut)) {
              let t = e.image_versions2.candidates.sort(compareByResolutionDesc),
                u = normalizeMediaItem(e, {
                  _userName: n,
                  url: t[0].src || t[0].url,
                  width: t[0].width,
                  height: t[0].height,
                  takenAt: s,
                  fileExt: MEDIA_EXT_IMAGE,
                  collectionName: r,
                  pageType: route.type,
                  creationTime: a,
                });
              i.push(u);
            }
          } else if (e.media_type === MEDIA_TYPE_CAROUSEL) {
            if (!e.carousel_media || !e.carousel_media.length) return null;
            n || (n = (e.user && e.user.username) || randomFallbackId());
            let t = 0;
            for (let u of e.carousel_media) {
              if (
                (t++,
                !u.image_versions2 &&
                  !u.image_versions2.candidates &&
                  !u.image_versions2.candidates.length)
              )
                continue;
              let c, l;
              if (u.media_type === MEDIA_TYPE_VIDEO) {
                if (((c = u.video_versions.sort(compareByResolutionDesc)), (l = MEDIA_EXT_VIDEO), f.Ut)) {
                  let e = u.image_versions2.candidates.sort(compareByResolutionDesc),
                    c = normalizeMediaItem(u, {
                      _userName: n,
                      url: e[0].src || e[0].url,
                      width: e[0].width,
                      height: e[0].height,
                      takenAt: s,
                      fileExt: MEDIA_EXT_IMAGE,
                      collectionName: r,
                      pageType: route.type,
                      creationTime: a,
                      index: t,
                      isThumb: !0,
                    });
                  i.push(c);
                }
              } else
                ((c = u.image_versions2.candidates.sort(compareByResolutionDesc)), (l = MEDIA_EXT_IMAGE));
              let d = normalizeMediaItem(e, {
                _userName: n,
                url: c[0].src || c[0].url,
                width: c[0].width,
                height: c[0].height,
                takenAt: s,
                fileExt: l,
                collectionName: r,
                pageType: route.type,
                creationTime: a,
                index: t,
              });
              i.push(d);
            }
          }
          return i;
        }
        static async Wt(t) {
          if (!t.node || !t.node.id) return null;
          let e = await B.jt(t.node.id).catch(function (t) {
            c.Et(
              chrome.i18n.getMessage("mediaInfoByIdErr") ||
                "Could not load post details. Refresh the page and try again.",
            );
          });
          if (!e && !Array.isArray(e) && !e.length) return null;
          let i = d.Ft(e[0]);
          return i && i.length ? i : null;
        }
        static Zt(t) {
          let e = [],
            i = null;
          const route = getCurrentRoute();
          const caps = getCurrentCapabilities(route);
          let n = null;
          (caps.isUserRoute && (i = R.Ot()),
            caps.isSavedCollection && (n = R.Lt()),
            i || (i = (t.owner && t.owner.username) || randomFallbackId()));
          let r = t.taken_at || t.taken_at_timestamp || null,
            s = r && new Date(1e3 * parseInt(r)),
            a = 0;
          if (t.edge_sidecar_to_children && t.edge_sidecar_to_children.edges)
            t.edge_sidecar_to_children.edges.forEach(function (u) {
              if ((a++, u.node && u.node.display_resources)) {
                let c = u.node.display_resources.sort(compareByResolutionDesc),
                  l = normalizeMediaItem(t, {
                    _userName: i,
                    url: c[0].src || c[0].url,
                    width: c[0].width,
                    height: c[0].height,
                    pageType: route.type,
                    fileExt: MEDIA_EXT_IMAGE,
                    collectionName: n,
                    index: a,
                    takenAt: r,
                    creationTime: s,
                  });
                e.push(l);
              }
            });
          else if (t.display_resources && !1 === t.is_video) {
            let a = t.display_resources.sort(compareByResolutionDesc),
              u = normalizeMediaItem(itemMedia, {
                _userName: i,
                url: a[0].src || a[0].url,
                width: a[0].width,
                height: a[0].height,
                pageType: route.type,
                fileExt: MEDIA_EXT_IMAGE,
                collectionName: n,
                takenAt: r,
                creationTime: s,
              });
            e.push(u);
          } else {
            if (!0 !== t.is_video || !t.video_url) return null;
            {
              let a = normalizeMediaItem(itemMedia, {
                _userName: i,
                url: t.video_url,
                width: t.width,
                height: t.height,
                takenAt: r,
                fileExt: MEDIA_EXT_VIDEO,
                creationTime: s,
                collectionName: n,
                pageType: route.type,
              });
              if ((e.push(a), f.Ut)) {
                let a = t.image_versions2.candidates.sort(compareByResolutionDesc),
                  u = normalizeMediaItem(t, {
                    _userName: i,
                    url: a[0].src || a[0].url,
                    width: a[0].width,
                    height: a[0].height,
                    fileExt: MEDIA_EXT_IMAGE,
                    takenAt: r,
                    collectionName: n,
                    pageType: route.type,
                    creationTime: s,
                    isThumb: !0,
                  });
                e.push(u);
              }
            }
          }
          return e.length ? e : null;
        }
        static async Gt(t) {
          if (!t.node) return d.Ft(t);
          let e = d.Zt(t.node);
          return e ||
            !t.node.shortcode ||
            ((e = await B.Ht(t.node.shortcode)), e || e.length)
            ? e
            : null;
        }
      }
      class h {
        static qt(t, e) {
          return new Promise(function (i, n) {
            chrome.runtime.sendMessage(
              { title: "get_explorer_basic_by_type", searchId: e, type: t },
              function (t) {
                if (!t || (t && t.err)) return n();
                i(t);
              },
            );
          });
        }
        static Jt(t, e, i, n) {
          return new Promise(function (r, s) {
            chrome.runtime.sendMessage(
              {
                title: "get_explorer_scroll_by_type",
                searchId: e,
                pageNum: n,
                maxId: i,
                type: t,
              },
              function (t) {
                if (!t || (t && t.err)) return s();
                r(t);
              },
            );
          });
        }
      }
      class m {
        static audioId = null;
        static info = null;
        static Vt() {
          return (
            getCurrentCapabilities().isReelsAudio ||
            ((m.audioId = null), (m.info = null), !1)
          );
        }
        static async Tt() {
          const audioId = getCurrentRoute().audioId;
          m.Vt() &&
            ((m.info && m.audioId && m.audioId === audioId) ||
              ((m.audioId = audioId), (m.info = await B.Xt(m.audioId))));
        }
        static async Yt(t) {
          if (!m.Vt()) return null;
          m.info || (await m.Tt());
          let e = [];
          if (m.info && m.info.feedInfo && m.info.feedInfo.length)
            for (let i of m.info.feedInfo) {
              let n = d.Ft(i),
                r,
                s = t(n[0] || n);
              if (s === FILTER_OK) e = e.concat(n);
              else if (s === FILTER_STOP) break;
            }
          return e;
        }
        static Qt() {
          return (m.Vt() && m.info && m.info.feedCnt) || null;
        }
        static te() {
          return (m.Vt() && m.info && m.info.hasNextPage) || null;
        }
        static ee() {
          return (m.Vt() && m.info && m.info.maxId) || null;
        }
        static ie() {
          return (m.Vt() && m.info && m.audioId) || getCurrentRoute().audioId;
        }
      }
      async function v(t, e) {
        let i = null,
          n;
        const route = getCurrentRoute();
        switch (route.type) {
          case "reels_audio":
            {
              let t = e.audioId || m.ie();
              if (
                ((i = await B.Xt(t, e.maxId).catch(function (t) {
                  return c.Et(chrome.i18n.getMessage("audioReelsNoPostsErr"));
                })),
                !i || !i.feedInfo)
              )
                return c.Et(chrome.i18n.getMessage("audioReelsNoPostsErr"));
              n = d.Ft;
            }
            break;
          case "profile":
            {
              let t = e && e.userId;
              (t || (t = await l.At()),
                (i = await B.ne(t, e.userName, e.maxId).catch(function (t) {
                  return c.Et(chrome.i18n.getMessage("userFeedNoPostsErr"));
                })),
                (n = d.Gt));
            }
            break;
          case "profile_saved_all":
            {
              let t = e && e.userId;
              (t || (t = await l.At()),
                (i = await B.re(e.userId, e.maxId)),
                (n = d.Ft),
                i &&
                  i.err &&
                  ((i = await B.se(e.maxId).catch(function (t) {
                    return c.Et(chrome.i18n.getMessage("userSavedNoPostsErr"));
                  })),
                  (n = d.Ft)));
            }
            break;
          case "profile_saved_collection":
            {
              let t = getCollectionId(route);
              if (((i = await B.oe(t, e.maxId)), (n = d.Ft), !i || i.err))
                return c.Et(chrome.i18n.getMessage("userSavedNoPostsErr"));
            }
            break;
          case "profile_tagged":
            {
              let t = e && e.userId;
              (t || (t = await l.At()),
                (i = await B.ae(e.userId, e.maxId).catch(function (t) {
                  return c.Et(chrome.i18n.getMessage("userTagNoPostsErr"));
                })),
                (n = d.Wt));
            }
            break;
          case "profile_reels":
            {
              let t = e && e.userId;
              (t || (t = await l.At()),
                (i = await B.ue(e.userId, e.maxId).catch(function (t) {
                  return c.Et(chrome.i18n.getMessage("userReelsNoPostsErr"));
                })),
                (n = d.Ft));
            }
            break;
          case "explore_location":
          case "explore_tag":
            ((i = await h
              .Jt(e.type, e.searchId, e.maxId, e.pageNum)
              .catch(function (t) {
                c.Et(chrome.i18n.getMessage("explorerNoPostsErr"));
              })),
              (n = d.Ft));
            break;
        }
        if (!n || !i) return !1;
        let r = [];
        for (let e of i.feedInfo) {
          let i = t(e);
          if (i === FILTER_OK) {
            let t = await n(e);
            if (!t) continue;
            for (let e of t) r.push(e);
          } else if (i === FILTER_STOP) break;
        }
        return {
          maxId: i.maxId,
          hasNextPage: i.hasNextPage,
          postInfoToDownload: r,
        };
      }
      class p {
        static ce(t) {
          return new Promise((e, i) => {
            chrome.runtime.sendMessage(
              { title: "get_user_highlights_list", userId: t },
              function (t) {
                if (!t || (t && t.err)) return i();
                e(t);
              },
            );
          });
        }
        static async le(t) {
          if (!window.InstaVaultStoryEngine) throw new Error("Story engine unavailable");
          const items = await window.InstaVaultStoryEngine.fetchHighlight(t);
          if (!items || !items.length) throw new Error("Empty highlight");
          return items;
        }
        static async fe(t) {
          if (!window.InstaVaultStoryEngine) return null;
          const items = await window.InstaVaultStoryEngine.fetchUserStories(t);
          return items && items.length ? items : null;
        }
      }
      function _(t) {
        ((c.isCancelState = !1), pauseActiveMedia(), O.de(), c.Pt(0));
        let e = [];
        chrome.runtime.sendMessage(
          { title: "get_reels_tray_info" },
          async function (t) {
            if (c.isCancelState) return;
            if (!t || (t && t.err))
              return void c.Et(chrome.i18n.getMessage("userWithStoriesErr"));
            if (!t.tray || !t.tray.length)
              return void c.Et(chrome.i18n.getMessage("userWithStoriesErr"));
            if (c.isCancelState) return;
            c.Pt(5);
            let i = 0;
            for (let n of t.tray) {
              if (c.isCancelState) return;
              (i++, c.Pt(Math.round((i / t.tray.length) * 45) + 5));
              let r = null;
              r = n && n.id ? n.id : await l.At(n.user.username);
              let s = await p.fe(r);
              ((e = e.concat(s)), await new Promise((t) => setTimeout(t, 700)));
            }
            c.isCancelState ||
              (e && e.length
                ? c.isCancelState ||
                  O.he(e)
                    .then(function (t) {
                      t &&
                        t.notAllDw &&
                        c.Et(chrome.i18n.getMessage("notAllDwErr"));
                    })
                    .catch(function (t) {
                      c.Et(chrome.i18n.getMessage("dwErr"));
                    })
                : c.Et(chrome.i18n.getMessage("userWithStoriesErr")));
          },
        );
      }
      function w(t) {
        return new Promise(function (t, e) {
          if (
            (pauseActiveMedia(), (c.isCancelState = !1), O.de(), c.Pt(0), c.isCancelState)
          )
            return t();
          const route = getCurrentRoute();
          let i = route.type === "highlight" ? route.highlightId : null;
          return i
            ? c.isCancelState
              ? t()
              : (c.Pt(10),
                void p.le(i).then(function (e) {
                  if (c.isCancelState) return t();
                  (c.Pt(50),
                    O.he(e)
                      .then(function (t) {
                        t &&
                          t.notAllDw &&
                          c.Et(chrome.i18n.getMessage("notAllDwErr"));
                      })
                      .catch(function (t) {
                        c.Et(chrome.i18n.getMessage("dwErr"));
                      }));
                }))
            : (c.Et(chrome.i18n.getMessage("wrongPageType")), t());
        });
      }
      function b() {
        ((c.isCancelState = !1), O.de(), c.Pt(0), pauseActiveMedia());
        const route = getCurrentRoute();
        let t = route.type === "highlight" ? route.highlightId : null;
        t
          ? c.isCancelState ||
            (c.Pt(5),
            p.le(t).then(function (e) {
              if (c.isCancelState) return;
              if ((c.Pt(7), !e.length))
                return void c.Et(chrome.i18n.getMessage("smthWentWrong"));
              if (c.isCancelState) return;
              let i = e[0].userPk && e[0].userPk.toString();
              if (!i) return void c.Et(chrome.i18n.getMessage("noUserInfo"));
              if ((c.Pt(8), c.isCancelState)) return;
              let n = e;
              p.ce(i).then(async function (i) {
                if (c.isCancelState) return;
                c.Pt(9);
                let r = 0;
                for (let s of i) {
                  if (c.isCancelState) return;
                  if ((r++, c.Pt(Math.round((r / i.length) * 40) + 9), s !== t)) {
                    try {
                      ((e = await p.le(s)),
                        await new Promise((t) => setTimeout(t, 300)));
                    } catch (t) {
                      continue;
                    }
                    n = n.concat(e);
                  }
                }
                c.isCancelState ||
                  O.he(n)
                    .then(function (t) {
                      t &&
                        t.notAllDw &&
                        c.Et(chrome.i18n.getMessage("notAllDwErr"));
                    })
                    .catch(function (t) {
                      c.Et(chrome.i18n.getMessage("dwErr"));
                    });
              });
            }))
          : c.Et(chrome.i18n.getMessage("wrongPageType"));
      }
      function g(t) {
        return new Promise(function (t, e) {
          (pauseActiveMedia(), (c.isCancelState = !1), O.de(), c.Pt(0));
          const route = getCurrentRoute();
          let i = route.type === "story" ? route.username : null;
          if (!i) return (c.Et(chrome.i18n.getMessage("wrongPageType")), t());
          return c.isCancelState
            ? t()
            : i
              ? (c.Pt(15),
                c.isCancelState
                  ? t()
                  : void l.At(i).then(function (e) {
                      if (c.isCancelState) return t();
                      (c.Pt(25),
                        p.fe(e).then(function (e) {
                          return c.isCancelState
                            ? t()
                            : (c.Pt(50),
                              e && e.length
                                ? c.isCancelState
                                  ? t()
                                  : void O.he(e)
                                      .then(function (t) {
                                        t &&
                                          t.notAllDw &&
                                          c.Et(
                                            chrome.i18n.getMessage(
                                              "notAllDwErr",
                                            ),
                                          );
                                      })
                                      .catch(function (t) {
                                        c.Et(chrome.i18n.getMessage("dwErr"));
                                      })
                                : (c.Et(
                                    chrome.i18n.getMessage("smthWentWrong"),
                                  ),
                                  t()));
                        }));
                    }))
              : (c.Et(chrome.i18n.getMessage("wrongPageType")), t());
        });
      }
      const k = {
          me: -1,
          pe(t) {
            const e = window.getSelection();
            if (!e || 0 === e.rangeCount) return;
            const i = e.getRangeAt(0);
            if (!t.contains(i.startContainer)) return;
            while (
              i.commonAncestorContainer &&
              i.commonAncestorContainer.parentNode &&
              i.commonAncestorContainer.parentNode.nodeName &&
              "tag" === i.commonAncestorContainer.parentNode.nodeName.toLowerCase() &&
              i.endOffset < t.childNodes.length
            ) {
              let e = i.startOffset;
              (i.setStart(t, e++), i.setEnd(t, Math.min(e, t.childNodes.length)));
            }
            const n = i.cloneRange();
            (n.selectNodeContents(t), n.setEnd(i.endContainer, i.endOffset));
            let r = n.toString().length;
            if (
              n.startContainer &&
              n.startContainer.nodeType === Node.TEXT_NODE &&
              !n.startContainer.textContent.trim().length
            ) {
              n.startContainer.textContent = "";
              r = 0;
            }
            this.me = r;
          },
          _e(t) {
            const e = document.createRange(),
              i = window.getSelection();
            if (t && t.childNodes.length > 0) {
              let i = t.lastChild;
              for (
                ;
                i &&
                i.nodeType === Node.ELEMENT_NODE &&
                "tag" === i.tagName.toLowerCase();
              )
                i = i.previousSibling;
              i && i.nodeType === Node.TEXT_NODE
                ? (e.setStart(i, i.textContent.length),
                  e.setEnd(i, i.textContent.length))
                : i
                  ? (e.setStartAfter(i), e.setEndAfter(i))
                  : (e.setStart(t, 0), e.setEnd(t, 0));
            } else (e.setStart(t, 0), e.setEnd(t, 0));
            (i.removeAllRanges(), i.addRange(e), t.focus(), this.pe(t));
          },
          we(t, e, i) {
            const n = window.getSelection(),
              r = document.createRange();
            const len = (t.textContent || "").length;
            const pos = typeof i === "number" && i >= 0 ? Math.min(i, len) : len;
            if (pos === 0 && t.childNodes.length === 0) {
              t.appendChild(e);
            } else if (pos >= len && t.childNodes.length > 0) {
              t.appendChild(e);
              r.setStartAfter(e);
              r.collapse(!0);
              n.removeAllRanges();
              n.addRange(r);
            } else if (pos > 0) {
              let s = 0;
              const o = [t];
              let placed = false;
              for (; o.length > 0; ) {
                const cur = o.pop();
                if (cur.nodeType === Node.TEXT_NODE) {
                  const textLen = cur.textContent.length;
                  if (s + textLen >= pos) {
                    (r.setStart(cur, pos - s), r.setEnd(cur, pos - s));
                    placed = true;
                    break;
                  }
                  s += textLen;
                } else if (
                  cur.nodeType === Node.ELEMENT_NODE &&
                  "tag" !== cur.tagName.toLowerCase()
                )
                  for (let idx = cur.childNodes.length - 1; idx >= 0; idx--)
                    o.push(cur.childNodes[idx]);
                else s += cur.textContent.length;
              }
              if (placed) {
                (n.removeAllRanges(),
                  n.addRange(r),
                  r.insertNode(e),
                  r.setStartAfter(e),
                  r.collapse(!0),
                  n.removeAllRanges(),
                  n.addRange(r));
              } else {
                t.appendChild(e);
              }
            } else {
              t.insertBefore(e, t.firstChild);
            }
          },
          be(t) {
            let e = this;
            (t.addEventListener("keydown", (t) => e.pe.call(e, t.target)),
              t.addEventListener("keyup", (t) => e.pe.call(e, t.target)),
              t.addEventListener("beforeinput", (t) => e.pe.call(e, t.target)),
              t.addEventListener("click", (t) => e.pe.call(e, t.target)),
              t.addEventListener("focus", (t) => e.pe.call(e, t.target)));
          },
        },
        y = {
          ge(t) {
            x.closeSettingsAndRestore();
          },
          ye(t) {
            let e = t.target.closest(".mdfi-settings-menu-base"),
              thumbEl = e.querySelector("#ivSettingsDwThumb") || e.querySelector("input"),
              i = thumbEl
                ? thumbEl.getAttribute("role") === "switch"
                  ? thumbEl.getAttribute("aria-checked") === "true"
                  : Boolean(thumbEl.checked)
                : !1,
              n = e.querySelector(".file .input-view .wrap");
            const valid = Boolean(
              n &&
                (n.childElementCount > 0 ||
                  n.textContent.replace(/\u00a0/g, "").trim().length > 0),
            );
            const errEl = e.querySelector("#ivFilePatternErr");
            if (!valid) {
              if (n) {
                n.classList.add("warn");
                n.setAttribute("aria-invalid", "true");
              }
              if (errEl) errEl.hidden = false;
              t.target.disabled = !0;
              return;
            }
            n.classList.remove("warn");
            n.removeAttribute("aria-invalid");
            if (errEl) errEl.hidden = true;
            t.target.disabled = !1;
            f.Ut = i;
            f.Rt({
              isDwThumb: i,
              fileNamePattern: $.$e(n.innerHTML),
            });
            x.closeSettingsAndRestore();
          },
          xe(t) {
            if (
              t &&
              t.target &&
              t.target.closest &&
              t.target.closest("#ivSettingsDwThumb, label.mdfi-checkbox-container-settings, label.dw-thumb")
            ) {
              return;
            }
            const host =
              t && t.target && t.target.className === "dw-thumb"
                ? t.target
                : t && t.target && t.target.closest
                  ? t.target.closest(".dw-thumb")
                  : null;
            if (!host) return;
            const sw = host.querySelector("#ivSettingsDwThumb");
            if (sw && sw.getAttribute("role") === "switch") {
              sw.setAttribute(
                "aria-checked",
                String(sw.getAttribute("aria-checked") !== "true"),
              );
              return;
            }
            const i = host.querySelector("input");
            if (!i) return;
            i.checked = !i.checked;
          },
          Ee(t) {
            if (!t || typeof t.data !== "string" || !t.data) return;
            const e = t.target;
            const sel = window.getSelection();
            if (!sel || !sel.rangeCount) return;
            const range = sel.getRangeAt(0);
            const node = range.startContainer;
            if (node && node.nodeType === Node.TEXT_NODE) {
              const prev = node.previousSibling;
              const isAfterTag =
                prev &&
                prev.nodeType === Node.ELEMENT_NODE &&
                prev.tagName.toLowerCase() === "tag";
              const raw = node.textContent;
              if (
                isAfterTag &&
                (raw === "\u00a0" + t.data || raw === " " + t.data)
              ) {
                node.textContent = f.Nt + t.data;
                range.setStart(node, node.textContent.length);
                range.collapse(true);
                sel.removeAllRanges();
                sel.addRange(range);
              }
            }
            x.Te(e);
            y.Ae(e);
          },
          Pe(t) {
            let e = t.target;
            const i =
              (e.hasAttribute("template") && e.getAttribute("template")) ||
              null;
            const dropdown = e.closest(".dropdown");
            let n =
              (dropdown &&
                dropdown.parentNode.querySelector(".input-view .wrap")) ||
              null;
            (x.Ie(e.textContent, i, e), x.Te(n));
            if (n) y.Ae(n);
            if (dropdown) {
              const list = dropdown.querySelector(".list");
              const trigger = dropdown.querySelector(".iv-dropdown-trigger");
              if (list) list.classList.remove("iv-open");
              if (trigger) {
                trigger.setAttribute("aria-expanded", "false");
                trigger.focus();
              }
            }
          },
          Ae(t) {
            let e = document.querySelector(
              ".mdfi-settings-menu-base .mdfi-settings-control .save",
            );
            const errEl = document.querySelector("#ivFilePatternErr");
            const valid = Boolean(
              t &&
                (t.childElementCount > 0 ||
                  t.textContent.replace(/\u00a0/g, "").trim().length > 0),
            );
            if (t) {
              t.classList.toggle("warn", !valid);
              if (valid) t.removeAttribute("aria-invalid");
              else t.setAttribute("aria-invalid", "true");
            }
            if (errEl) errEl.hidden = valid;
            if (e) e.disabled = !valid;
          },
          Se(t) {
            let e = this;
            (t.addEventListener("keydown", e.Ne),
              t.addEventListener("beforeinput", e.Ne),
              t.addEventListener("input", () => e.Ae(t)),
              t.addEventListener("keyup", () => e.Ae(t)),
              t.addEventListener("click", () => e.Ae(t)),
              t.addEventListener("focus", () => e.Ae(t)));
          },
          Ne(t) {
            if (t.type === "keydown" && t.key === "Enter") {
              t.preventDefault();
              const dlg = t.target && t.target.closest && t.target.closest(".mdfi-settings-menu-base");
              const saveBtn = dlg && dlg.querySelector(".mdfi-settings-control .save");
              if (saveBtn && !saveBtn.disabled) {
                y.ye({ target: saveBtn });
              }
              return;
            }
            const sel = window.getSelection();
            if (!sel || !sel.rangeCount) return;
            const range = sel.getRangeAt(0);
            const isDelete =
              t.type === "keydown" &&
              (t.key === "Backspace" || t.key === "Delete");
            const isNavKey =
              t.type === "keydown" &&
              (t.key === "ArrowLeft" ||
                t.key === "ArrowRight" ||
                t.key === "ArrowUp" ||
                t.key === "ArrowDown" ||
                t.key === "Home" ||
                t.key === "End" ||
                t.key === "Tab" ||
                t.key === "Escape");
            const parent = range.startContainer && range.startContainer.parentNode;
            if (
              parent &&
              parent.tagName &&
              parent.tagName.toLowerCase() === "tag"
            ) {
              if (!isNavKey) t.preventDefault();
              if (isDelete) {
                parent.remove();
                x.Te(t.target);
                y.Ae(t.target);
              }
              return;
            }
            const cur = range.startContainer;
            if (
              cur &&
              cur.nodeType === Node.ELEMENT_NODE &&
              cur.tagName.toLowerCase() === "tag" &&
              isDelete
            ) {
              t.preventDefault();
              cur.remove();
              x.Te(t.target);
              y.Ae(t.target);
            }
          },
          De(t) {
            const dlg = document.querySelector(".mdfi-settings-menu-base");
            const wrap = dlg && dlg.querySelector(".file .input-view .wrap");
            if (!wrap) return;
            k.me = -1;
            wrap.textContent = "";
            wrap.appendChild($.Le(f.Dt.fileNamePattern));
            x.Te(wrap);
            y.Ae(wrap);
          },
        },
        $ = {
          Re: {
            username: "username",
            tm: "timestamp",
            dm: "datestamp",
            id: "file id",
            q: "quality",
            desc: "description",
            lc: "likes count",
            pc: "play count",
            cc: "comments count",
            loc: "location",
            prefix: "mass prefix",
            y: "year",
            m: "month",
            d: "day",
            time: "time",
          },
          ze(t, e) {
            let i = [];
            for (const [e, n] of Object.entries(t)) {
              let t = document.createElement("li");
              ((t.textContent = n.toString()),
                t.setAttribute("template", e),
                t.setAttribute("role", "menuitem"),
                t.setAttribute("tabindex", "0"),
                t.addEventListener("click", y.Pe),
                t.addEventListener("keydown", function (ev) {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    y.Pe({ target: t });
                  } else if (ev.key === "ArrowDown") {
                    ev.preventDefault();
                    const next = t.nextElementSibling || t.parentElement.firstElementChild;
                    if (next) next.focus();
                  } else if (ev.key === "ArrowUp") {
                    ev.preventDefault();
                    const prev = t.previousElementSibling || t.parentElement.lastElementChild;
                    if (prev) prev.focus();
                  } else if (ev.key === "Home") {
                    ev.preventDefault();
                    const first = t.parentElement.firstElementChild;
                    if (first) first.focus();
                  } else if (ev.key === "End") {
                    ev.preventDefault();
                    const last = t.parentElement.lastElementChild;
                    if (last) last.focus();
                  }
                }),
                i.push(t));
            }
            return i;
          },
          Fe(t) {
            let e = this,
              i = t.replace(/&nbsp;/g, "");
            return (
              (i = i.replace(/<tag template="(.*?)">.*?<\/tag>/g, (t, i) =>
                e.Oe(i),
              )),
              i
            );
          },
          Le(t) {
            const frag = document.createDocumentFragment();
            const parts = this.We(String(t || ""));
            for (const part of parts) {
              if (part.type === "field") {
                const tag = document.createElement("tag");
                tag.setAttribute("template", part.value);
                tag.textContent = this.Me(part.value) || part.value;
                frag.appendChild(tag);
              } else if (part.type === "static") {
                frag.appendChild(document.createTextNode(part.value));
              }
            }
            frag.appendChild(document.createTextNode("\u00a0"));
            return frag;
          },
          $e(t) {
            let e = t.replace(
              /<tag template="(.*?)">.*?<\/tag>/g,
              (t, e) => `<${e}>`,
            );
            return ((e = e.replace(/&nbsp;/g, "")), e);
          },
          Me(t) {
            return this.Re[t] || null;
          },
          Oe(t) {
            const e = new Date();
            switch (t) {
              case "y":
                return e.getFullYear().toString();
              case "m":
                return (e.getMonth() + 1).toString().padStart(2, "0");
              case "d":
                return e.getDate().toString().padStart(2, "0");
              case "time":
                return e.toTimeString().slice(0, 8).replace(/:/g, "");
              case "tm":
                return e.getTime().toString();
              case "dm":
                return e.toISOString().split("T")[0];
              case "q":
                return "4096x2160";
              case "desc":
                return "post description";
              case "lc":
                return Math.floor(1e3 * Math.random()).toString();
              case "pc":
                return Math.floor(1e4 * Math.random()).toString();
              case "cc":
                return Math.floor(500 * Math.random()).toString();
              case "pt":
                return getCurrentRoute().type;
              case "loc":
                return "New York";
              case "id":
                return "1234567890";
              case "username":
                return "john_doe";
              case "prefix":
                return "mass";
              default:
                return "";
            }
          },
          We(t) {
            const e = /<([^>]+)>|([^<]+)/g,
              i = [];
            let n;
            for (; null !== (n = e.exec(t)); )
              n[1]
                ? i.push({ type: "field", value: n[1] })
                : n[2] && i.push({ type: "static", value: n[2] });
            return i;
          },
        },
        x = {
          closeSettingsAndRestore() {
            const restoreDrawer = Boolean(E.returnToDrawerAfterSettings);
            E.returnToDrawerAfterSettings = !1;
            x.ke();
            if (restoreDrawer) {
              E.qe({ focusSettings: !0 });
            } else {
              const trigger = document.querySelector(".mdfi-new-main-btn-div-base");
              if (trigger) trigger.focus();
            }
          },
          je() {
            let t = this;
            k.me = -1;
            f.zt();
            let e = document.querySelector(".mdfi-settings-menu-base");
            e && x.ke();
            e = document.createElement("dialog");
            e.className = "mdfi-settings-menu-base";
            e.setAttribute("aria-labelledby", "ivSettingsHeading");
            e.innerHTML = t.Ze();
            e.querySelector(".file .dropdown .list").append(...$.ze($.Re));
            (document.body || document.documentElement).appendChild(e);
            let isModal = false;
            if (typeof e.showModal === "function") {
              try {
                e.showModal();
                isModal = true;
              } catch (_) {
                e.setAttribute("open", "");
              }
            } else {
              e.setAttribute("open", "");
            }
            t.Ge(e, isModal);
            f.Ct().then(t.Ue.bind(t));
            const closeBtn = e.querySelector(".iv-settings-close");
            if (closeBtn) closeBtn.focus();
          },
          ke() {
            let t = document.querySelector(".mdfi-settings-menu-base");
            if (t) {
              if (typeof t.close === "function" && t.open) {
                try { t.close(); } catch (_) {}
              }
              t.remove();
            }
            if (x.escKey_event) {
              document.removeEventListener("keydown", x.escKey_event);
              x.escKey_event = null;
            }
          },
          Ue(t) {
            let e = document.querySelector(".mdfi-settings-menu-base");
            if (!e) return;
            const sw = e.querySelector("#ivSettingsDwThumb");
            if (sw) {
              const checked = Boolean(t && t.isDwThumb);
              if (sw.getAttribute("role") === "switch") {
                sw.setAttribute("aria-checked", String(checked));
              } else {
                sw.checked = checked;
              }
            }
            let n = e.querySelector(".file .input-view .wrap");
            if (!n) return;
            n.textContent = "";
            n.appendChild($.Le((t && t.fileNamePattern) || f.Dt.fileNamePattern));
            this.Te(n);
            y.Ae(n);
          },
          Ge(t, isModal = false) {
            let e;
            let dashLink = t.querySelector(".mdfi-settings-dashboard-link");
            if (dashLink) {
              dashLink.addEventListener("click", function () {
                if (window.InstaVaultClient && window.InstaVaultClient.getDashboardUrl) {
                  window.InstaVaultClient.getDashboardUrl("#settings").then(function (url) {
                    window.open(url, "_blank", "noopener");
                  });
                } else {
                  c.Et("Could not open Dashboard settings. Make sure InstaVault is running.");
                }
              });
            }
            const ddWrap = t.querySelector(".dropdown");
            const ddTrigger = t.querySelector(".iv-dropdown-trigger");
            const ddList = t.querySelector(".dropdown .list");
            const closeDropdown = () => {
              if (ddList) ddList.classList.remove("iv-open");
              if (ddTrigger) ddTrigger.setAttribute("aria-expanded", "false");
            };
            if (ddTrigger && ddList) {
              ddTrigger.addEventListener("click", function () {
                const isOpen = ddList.classList.toggle("iv-open");
                ddTrigger.setAttribute("aria-expanded", String(isOpen));
                if (isOpen) {
                  const firstOpt = ddList.querySelector('li[role="menuitem"]');
                  if (firstOpt) firstOpt.focus();
                }
              });
              t.addEventListener("click", function (ev) {
                if (ev.target === t) {
                  const r = t.getBoundingClientRect();
                  const inside =
                    ev.clientX >= r.left &&
                    ev.clientX <= r.right &&
                    ev.clientY >= r.top &&
                    ev.clientY <= r.bottom;
                  if (!inside) {
                    if (ddList && ddList.classList.contains("iv-open")) {
                      closeDropdown();
                      if (ddTrigger) ddTrigger.focus();
                      return;
                    }
                    x.closeSettingsAndRestore();
                    return;
                  }
                }
                if (!ev.target || !ev.target.closest || !ev.target.closest(".dropdown")) closeDropdown();
              });
              if (ddWrap) {
                ddWrap.addEventListener("focusout", function (ev) {
                  if (ev.relatedTarget && !ddWrap.contains(ev.relatedTarget)) {
                    closeDropdown();
                  }
                });
              }
            }
            let closeBtn = t.querySelector(".iv-settings-close");
            closeBtn && closeBtn.addEventListener("click", y.ge);
            const thumbSwitch = t.querySelector("#ivSettingsDwThumb");
            if (thumbSwitch && thumbSwitch.getAttribute("role") === "switch") {
              thumbSwitch.addEventListener("click", () => {
                thumbSwitch.setAttribute(
                  "aria-checked",
                  String(thumbSwitch.getAttribute("aria-checked") !== "true"),
                );
              });
              const thumbLbl = t.querySelector(".dw-thumb .title");
              if (thumbLbl) {
                thumbLbl.addEventListener("click", () => thumbSwitch.click());
              }
            }
            if (x.escKey_event) {
              document.removeEventListener("keydown", x.escKey_event);
              x.escKey_event = null;
            }
            t.addEventListener("keydown", (ev) => {
              if (ev.key === "Escape" && ddList && ddList.classList.contains("iv-open")) {
                ev.preventDefault();
                ev.stopPropagation();
                closeDropdown();
                if (ddTrigger) ddTrigger.focus();
              }
            });
            t.addEventListener("cancel", (ev) => {
              if (ddList && ddList.classList.contains("iv-open")) {
                ev.preventDefault();
                closeDropdown();
                if (ddTrigger) ddTrigger.focus();
                return;
              }
              ev.preventDefault();
              x.closeSettingsAndRestore();
            });
            if (!isModal) {
              const onSettingsEsc = (ev) => {
                if (ev.key === "Escape") {
                  if (ddList && ddList.classList.contains("iv-open")) {
                    ev.preventDefault();
                    ev.stopPropagation();
                    closeDropdown();
                    if (ddTrigger) ddTrigger.focus();
                    return;
                  }
                  x.closeSettingsAndRestore();
                }
              };
              document.addEventListener("keydown", onSettingsEsc);
              x.escKey_event = onSettingsEsc;
            }
            let i = t.querySelector(".mdfi-settings-control .cancel");
            i && i.addEventListener("click", y.ge);
            let n = t.querySelector(".mdfi-settings-control .save"),
              r,
              s,
              o,
              a;
            (n && n.addEventListener("click", y.ye),
              t
                .querySelector(".options .file")
                .querySelector(".wrap")
                .addEventListener("input", y.Ee));
            let u = t.querySelector(".file .input-view .wrap");
            u.addEventListener("paste", function (ev) {
              ev.preventDefault();
              const raw =
                (ev.clipboardData && ev.clipboardData.getData("text/plain")) || "";
              const clean = raw.replace(/[\r\n]+/g, " ");
              if (!clean) return;
              if (typeof document.execCommand === "function") {
                try {
                  document.execCommand("insertText", false, clean);
                  return;
                } catch (_) {}
              }
              const sel = window.getSelection();
              if (sel && sel.rangeCount) {
                const range = sel.getRangeAt(0);
                range.deleteContents();
                range.insertNode(document.createTextNode(clean));
                range.collapse(false);
              }
            });
            (k.be(u),
              y.Se(u),
              t.querySelector(".file .restore").addEventListener("click", y.De));
          },
          Te(t) {
            let e = t.parentNode,
              i = t.innerHTML,
              n = e.parentNode.querySelector(".sample"),
              r = $.Fe(i);
            n.textContent = `${chrome.i18n.getMessage("settingsExample")} ${r}`;
          },
          Ie(t, e, i) {
            const r = i
              .closest(".dropdown")
              .parentNode.querySelector(".input-view .wrap");
            if (!r) return;
            const s = this.He(t, e);
            const curLen = (r.textContent || "").length;
            let o = k.me >= 0 ? Math.min(k.me, curLen) : curLen;
            const prevChar = o > 0 ? r.textContent[o - 1] : "";
            if (o > 0 && prevChar === "\u00a0") {
              const trimmed = r.textContent.slice(0, o).replace(/\u00a0+$/, "");
              if (trimmed.length > 0 && trimmed[trimmed.length - 1] !== f.Nt) {
                k.we(r, document.createTextNode(f.Nt), o);
                o++;
              }
            } else if (o > 0 && prevChar !== f.Nt) {
              k.we(r, document.createTextNode(f.Nt), o);
              o++;
            }
            k.we(r, s, o);
            o += s.textContent.length;
            if (o >= (r.textContent || "").length) {
              r.appendChild(document.createTextNode("\u00a0"));
            } else if (r.textContent[o] !== f.Nt && r.textContent[o] !== "\u00a0") {
              k.we(r, document.createTextNode(f.Nt), o);
            }
            k._e(r);
          },
          He(t, e) {
            let i = document.createElement("tag");
            return ((i.textContent = t), i.setAttribute("template", e), i);
          },
          Ze: () =>
            `\n\t\t<div class="mdfi-settings-title">\n\t\t\t<div>\n\t\t\t\t<h2 id="ivSettingsHeading" class="iv-settings-heading">${chrome.i18n.getMessage("settingsTitle") || "Settings"}</h2>\n\t\t\t\t<p class="iv-settings-desc">File naming and thumbnail defaults.</p>\n\t\t\t</div>\n\t\t\t<button type="button" class="iv-settings-close" aria-label="Close settings" title="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>\n\t\t</div>\n\t\t<div class="options">\n\t\t\t<div class="dw-thumb">\n\t\t\t\t<span class="title" id="ivSettingsDwThumbLbl">${chrome.i18n.getMessage("dwThumbTitle") || "Save video thumbnail"}</span>\n\t\t\t\t<button type="button" id="ivSettingsDwThumb" class="iv-switch" role="switch" aria-checked="false" aria-labelledby="ivSettingsDwThumbLbl"></button>\n\t\t\t</div>\n\t\t\t<div class="file">\n\t\t\t\t<div class="mdfi-delim"></div>\n\t\t\t\t<div class="mdfi-settings-field-head">\n\t\t\t\t\t<span class="title">${chrome.i18n.getMessage("fileTitle") || "File naming template"}</span>\n\t\t\t\t\t<button type="button" class="restore">\n\t\t\t\t\t\t<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>\n\t\t\t\t\t\t<span class="text">Reset</span>\n\t\t\t\t\t</button>\n\t\t\t\t</div>\n\t\t\t\t<div class="input-view">\n\t\t\t\t\t<span id="fileInput" class="wrap" contenteditable="true" role="textbox" aria-multiline="false" aria-label="${chrome.i18n.getMessage("fileTitle") || "File naming template"}" aria-describedby="ivFilePatternErr">&nbsp;</span>\n\t\t\t\t</div>\n\t\t\t\t<p id="ivFilePatternErr" class="iv-field-error" role="alert" hidden><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><span>Add at least one naming field or character.</span></p>\n\t\t\t\t<div class="dropdown">\n\t\t\t\t\t<button type="button" class="iv-dropdown-trigger" aria-haspopup="menu" aria-expanded="false"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg><span>${chrome.i18n.getMessage("addItem") || "Add field"}</span><svg class="iv-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>\n\t\t\t\t\t<ul class="list" role="menu" aria-label="${chrome.i18n.getMessage("addItem") || "Add field"}"></ul>\n\t\t\t\t</div>\n\t\t\t\t<span class="sample">${chrome.i18n.getMessage("settingsExample") || "Example: "}</span>\n\t\t\t\t<p class="iv-settings-note">Folder layout is set in Dashboard settings. Duplicates are skipped automatically.</p>\n\t\t\t</div>\n\t\t</div>\n\t\t<div class="mdfi-settings-control">\n\t\t\t<button type="button" class="cancel">${chrome.i18n.getMessage("settingsCancel") || "Cancel"}</button>\n\t\t\t<button type="button" class="save">Save changes</button>\n\t\t</div>\n\t\t<div class="iv-settings-dash-wrap">\n\t\t\t<button type="button" class="mdfi-settings-dashboard-link" aria-label="Folder &amp; storage settings (opens in new tab)"><span>Folder &amp; storage settings</span><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg></button>\n\t\t</div>`,
        };
      class E {
        static findInstTitle_interval;
        static missClick_event = null;
        static isMenuCreating = !1;
        static resizeObserver = null;
        static themeObserver = null;
        static sidebarObserver = null;
        static Ke(t, e) {
          let isDark = typeof e === "boolean" ? e : isDarkTheme();
          let targets = [document.documentElement, document.body].filter(Boolean);
          for (let el of targets) {
            if (isDark) el.classList.add("mdfi-dark");
            else el.classList.remove("mdfi-dark");
          }
          if (!E.themeObserver && typeof MutationObserver !== "undefined") {
            const updateTheme = () => {
              let d = isDarkTheme();
              for (let el of [document.documentElement, document.body].filter(Boolean)) {
                el.classList.toggle("mdfi-dark", d);
              }
            };
            E.themeObserver = new MutationObserver(updateTheme);
            if (document.documentElement) {
              E.themeObserver.observe(document.documentElement, {
                attributes: true,
                attributeFilter: ["class", "data-theme", "style"]
              });
            }
            if (document.body) {
              E.themeObserver.observe(document.body, {
                attributes: true,
                attributeFilter: ["class", "data-theme", "style"]
              });
            }
            if (window.matchMedia) {
              window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", updateTheme);
            }
          }
        }
        static escKey_event = null;
        static drawerHideTimer = null;
        static returnToDrawerAfterSettings = !1;
        static computeRouteLabel(route, caps) {
          if (caps.isSaved) return "Saved";
          if (caps.isUserRoute && route.username) return `Profile · @${route.username}`;
          if (caps.isExploreTag) {
            const rawTag = (route.segments && route.segments[2]) || getSearchQuery();
            let tag = rawTag || "";
            try { tag = decodeURIComponent(tag); } catch (_) {}
            return tag ? `Explore · #${tag}` : "Explore tag";
          }
          if (caps.isExploreLocation) return "Location";
          if (caps.isReelsAudio) return "Audio";
          if (caps.isHomeOrTimeline) return "Home feed";
          if (caps.isReelsFeed) return "Reels";
          if (route.type === "reel") return "Reel";
          if (route.type === "post") return "Post";
          if (caps.isGuide) return "Guide";
          return "Instagram";
        }
        static updateEdgeBadge(count) {
          const n = typeof count === "number" ? count : C.ci();
          const edgeBadge = document.getElementById("ivEdgeCount");
          if (edgeBadge) {
            edgeBadge.textContent = String(n);
            edgeBadge.classList.toggle("iv-show", n > 0);
          }
          const launcherBtn = document.querySelector(".mdfi-new-main-btn-div-base");
          if (launcherBtn) {
            const baseLabel = chrome.i18n.getMessage("mainBtnNewText") || "InstaVault";
            const statusEl = document.querySelector(".iv-launcher-dock .iv-daemon-dot");
            const stateWord =
              statusEl && statusEl.classList.contains("iv-offline")
                ? "Offline"
                : statusEl && statusEl.classList.contains("iv-checking")
                  ? "Checking…"
                  : "Online";
            const isOpen =
              Boolean(document.querySelector(".iv-launcher-dock.iv-drawer-open")) ||
              launcherBtn.getAttribute("aria-expanded") === "true";
            const verb = isOpen ? "Close" : "Open";
            launcherBtn.setAttribute(
              "aria-label",
              n > 0
                ? `${verb} ${baseLabel} (${stateWord}, ${n} selected)`
                : `${verb} ${baseLabel} (${stateWord})`,
            );
          }
          const ps = document.querySelector(".iv-power-select");
          if (ps && typeof ps._syncSelectionCount === "function") {
            ps._syncSelectionCount(n);
          }
          const markedLbl = document.querySelector(".mdfi-marked-post-lbl-base#markedPostLbl");
          if (markedLbl) {
            markedLbl.textContent = String(n);
          }
          const drawer = document.querySelector(".iv-edge-drawer");
          const activeTab = drawer && drawer.querySelector(".iv-seg-tab.active");
          const mode = activeTab ? activeTab.dataset.mode : "mark";
          const caps = getCurrentCapabilities();
          const drawerCount = document.getElementById("ivDrawerSelCount");
          if (drawerCount) {
            if (mode === "amount") {
              drawerCount.textContent = "Uses post range";
            } else if (mode === "date") {
              drawerCount.textContent = "Uses date range";
            } else if (n > 0) {
              drawerCount.textContent = `${n} selected`;
            } else if (E.postShortcode()) {
              drawerCount.textContent =
                getCurrentRoute().type === "reel" ? "Current reel" : "Current post";
            } else if (caps.isSavedPreview) {
              drawerCount.textContent = "Select collection";
            } else {
              drawerCount.textContent = "None selected";
            }
          }
          if (drawer) {
            const dlBtn = drawer.querySelector(".mdfi-btn-download");
            const ctaLbl = drawer.querySelector("#ivCtaLabel");
            if (ctaLbl) {
              if (mode === "amount") {
                ctaLbl.textContent = "Save range";
              } else if (mode === "date") {
                ctaLbl.textContent = "Save by date";
              } else if (n > 0) {
                ctaLbl.textContent = n === 1 ? "Save 1 post" : `Save ${n} posts`;
              } else if (E.postShortcode()) {
                ctaLbl.textContent =
                  getCurrentRoute().type === "reel" ? "Save reel" : "Save post";
              } else {
                ctaLbl.textContent = "Save posts";
              }
            }
            if (dlBtn) {
              if (mode === "mark") {
                dlBtn.disabled =
                  Boolean(caps.isGuide) || (n === 0 && !E.postShortcode());
              } else if (mode === "amount") {
                const err = drawer.querySelector("#ivRangeErr");
                dlBtn.disabled =
                  dlBtn.dataset.modeDisabled === "1" || Boolean(err && !err.hidden);
              } else if (mode === "date") {
                const err = drawer.querySelector("#ivDateErr");
                dlBtn.disabled =
                  dlBtn.dataset.modeDisabled === "1" || Boolean(err && !err.hidden);
              }
            }
          }
        }
        static syncLauncherExpanded(isOpen) {
          const dock = document.querySelector(".iv-launcher-dock");
          const btn = document.querySelector(".mdfi-new-main-btn-div-base");
          if (dock) {
            dock.classList.toggle("iv-drawer-open", Boolean(isOpen));
            E.syncLauncherTuckedState(dock);
          }
          if (btn) {
            btn.setAttribute("aria-expanded", String(Boolean(isOpen)));
            btn.setAttribute(
              "title",
              isOpen ? "Close InstaVault drawer" : "Open InstaVault drawer",
            );
            const curAria = btn.getAttribute("aria-label") || "";
            if (/^(Open|Close)\s/.test(curAria)) {
              btn.setAttribute(
                "aria-label",
                curAria.replace(/^(Open|Close)\s/, isOpen ? "Close " : "Open "),
              );
            }
          }
        }
        static syncLauncherTuckedState(dockEl) {
          const dock = dockEl || document.querySelector(".iv-launcher-dock");
          if (!dock) return;
          const r = getCurrentRoute();
          const isStoryRoute = Boolean(r && (r.type === "story" || r.type === "highlight"));
          const isModalRoute = Boolean(
            r && (r.type === "post" || r.type === "reel" || isStoryRoute),
          );
          dock.classList.toggle("iv-launcher-tucked", isModalRoute);
          dock.classList.toggle("iv-launcher-above-story", isStoryRoute);
        }
        static async refreshDaemonStatus() {
          let online = false;
          let label = "Offline";
          let detail = "Offline";
          let displayPort = ":19201";
          let errDetail = "";
          try {
            if (
              window.InstaVaultClient &&
              window.InstaVaultClient.daemon &&
              typeof window.InstaVaultClient.daemon.pollHealth === "function"
            ) {
              const res = await window.InstaVaultClient.daemon.pollHealth();
              online = Boolean(res && res.online);
              if (!online && res && res.error) {
                errDetail = res.error.message || String(res.error);
              }
              const baseUrl =
                typeof window.InstaVaultClient.daemon.getBaseUrl === "function"
                  ? await window.InstaVaultClient.daemon.getBaseUrl()
                  : "http://localhost:19201";
              let portText = "";
              try {
                const u = new URL(baseUrl);
                portText = u.port ? `:${u.port}` : u.protocol === "https:" ? ":443" : ":80";
              } catch (_) {}
              displayPort = portText || baseUrl || ":19201";
              label = online ? "Online" : "Offline";
              detail = online ? (portText ? `Local ${portText}` : baseUrl) : "Offline";
            } else {
              errDetail = "InstaVaultClient.daemon unavailable";
            }
          } catch (err) {
            online = false;
            label = "Offline";
            detail = "Offline";
            errDetail = (err && err.message) || String(err);
          }
          if (!online && errDetail) {
            try {
              console.warn("[InstaVault] health check offline:", errDetail);
            } catch (_) {}
          }
          const tip = online
            ? `Online (${detail})`
            : errDetail
              ? `Local app unreachable on ${displayPort}: ${errDetail}`
              : `Local app unreachable on ${displayPort}`;
          document.querySelectorAll(".iv-daemon-dot").forEach((dot) => {
            dot.classList.remove("iv-checking");
            dot.classList.toggle("iv-offline", !online);
            dot.setAttribute("title", tip);
          });
          document.querySelectorAll(".iv-daemon-chip").forEach((chip) => {
            chip.classList.toggle("iv-is-offline", !online);
            chip.setAttribute("title", tip);
          });
          document.querySelectorAll(".iv-daemon-label").forEach((el) => {
            el.textContent = label;
          });
          const offlineBanner = document.getElementById("ivOfflineBanner");
          if (offlineBanner) {
            offlineBanner.hidden = online;
            const msgEl = offlineBanner.querySelector(".iv-offline-msg");
            if (msgEl) {
              msgEl.textContent = `Local app unreachable on ${displayPort}. Start InstaVault to save media.`;
            }
          }
          E.updateEdgeBadge();
        }
        static closeDrawer(hideCheckboxes = true, immediate = false) {
          const drawer = document.querySelector(".mdfi-new-menu-div-base");
          if (E.drawerHideTimer) {
            clearTimeout(E.drawerHideTimer);
            E.drawerHideTimer = null;
          }
          if (drawer) {
            drawer.classList.remove("iv-open");
            if (immediate) {
              drawer.style.display = "none";
            } else {
              E.drawerHideTimer = setTimeout(() => {
                E.drawerHideTimer = null;
                if (!drawer.classList.contains("iv-open")) {
                  drawer.style.display = "none";
                }
              }, 220);
            }
          }
          E.syncLauncherExpanded(false);
          if (hideCheckboxes) U.Ve();
        }
        static async qe(t) {
          let e = document.querySelector(".mdfi-new-main-btn-div-base");
          if (!e) return;
          if (document.querySelector(".mdfi-settings-menu-base")) return;
          let r = isDarkTheme();
          if (await getDownloadStatus())
            return c.Et(chrome.i18n.getMessage("waitDownloadingEnd"));
          let a = null;
          chrome.storage.local.get("settings", async function (stored) {
            if (((a = document.querySelector(".mdfi-new-menu-div-base")), a)) {
              if (a.style.display !== "none" && a.classList.contains("iv-open")) {
                E.closeDrawer(C.ci() === 0);
                return;
              }
              if (E.drawerHideTimer) {
                clearTimeout(E.drawerHideTimer);
                E.drawerHideTimer = null;
              }
              E.Ke(a, r);
              a.style.display = "flex";
              requestAnimationFrame(() => a.classList.add("iv-open"));
              E.syncLauncherExpanded(true);
              E.refreshDaemonStatus();
              const freshTotal = getCurrentCapabilities().isSaved
                ? null
                : R.Ye() || m.Qt() || null;
              if (typeof a._syncRouteContext === "function") {
                a._syncRouteContext(freshTotal);
              }
              const thumbSwitch = a.querySelector("#ivThumbToggle");
              if (thumbSwitch) {
                const isThumbOn = Boolean(
                  stored && stored.settings && stored.settings.isDwThumb,
                );
                thumbSwitch.setAttribute("aria-checked", String(isThumbOn));
                f.Ut = isThumbOn;
              }
              const activeTab = a.querySelector(".iv-seg-tab.active");
              const freshCaps = getCurrentCapabilities();
              if (activeTab && activeTab.dataset.mode === "mark" && !activeTab.disabled) {
                if (!freshCaps.isGuide && !document.querySelector(".mdfi-mark-checkbox-base")) {
                  C.Tt();
                } else {
                  U.Je();
                }
              } else {
                U.Ve();
              }
              E.updateEdgeBadge();
              const focusTarget =
                (t && t.focusSettings && a.querySelector(".mdfi-header-settings")) ||
                a.querySelector(".iv-seg-tab.active") ||
                a.querySelector(".iv-drawer-close");
              if (focusTarget) focusTarget.focus();
              return;
            }
            if (E.isMenuCreating) return;
            E.isMenuCreating = !0;
            let i = null;
            try {
            i = document.createElement("div");
            i.className = "mdfi-new-menu-div-base iv-edge-drawer";
            i.setAttribute("role", "dialog");
            i.setAttribute("aria-modal", "false");
            i.setAttribute("aria-label", "InstaVault archive drawer");
            E.Ke(i, r);
            i.innerHTML = E.Xe();
            (document.body || document.documentElement).appendChild(i);
            requestAnimationFrame(() => i.classList.add("iv-open"));
            E.syncLauncherExpanded(true);
            try {
              await R.Tt();
            } catch (_) {}
            try {
              await m.Tt();
            } catch (_) {}
            if (!i.isConnected) {
              return;
            }
            const caps = getCurrentCapabilities();
            const route = getCurrentRoute();
            let s = caps.isSaved ? null : R.Ye() || m.Qt() || null,
              u = s || 100,
              l = "mdfi-header-settings";
            const savedSettings = (stored && stored.settings) || f.Dt;
            const isThumbOn = Boolean(savedSettings && savedSettings.isDwThumb);
            const isRangeDisabled =
              caps.isSavedPreview ||
              caps.isHomeOrTimeline ||
              caps.isExploreGeneric ||
              caps.isReelsFeed ||
              caps.isPostOrReel ||
              caps.isGuide;
            const isDateDisabled =
              caps.isSaved ||
              caps.isReelsAudio ||
              caps.isHomeOrTimeline ||
              caps.isExploreGeneric ||
              caps.isReelsFeed ||
              caps.isPostOrReel ||
              caps.isGuide;
            const isMarkDisabled = Boolean(caps.isGuide);
            const allModesDisabled =
              isMarkDisabled && isRangeDisabled && isDateDisabled;
            const disabledTip = allModesDisabled
              ? "Saving is not available on guide pages."
              : chrome.i18n.getMessage("disabledOptionToolTip") ||
                "Available on profile pages";
            const routeLabel = E.computeRouteLabel(route, caps);
            const routeHintText = allModesDisabled
              ? "Saving is not available on guide pages."
              : isRangeDisabled && isDateDisabled
                ? "Range and Date are available on profile and explore pages."
                : "";
            const alertIconSvg =
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
            const infoIconSvg =
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';
            const rangeHelperText = "Actual count may be lower than To.";
            const dateHelperText = "Matches post publish date (local time).";
            const brandMarkSvg =
              '<svg width="14" height="14" viewBox="54 54 404 404" aria-hidden="true"><path fill-rule="evenodd" fill="currentColor" d="M170 54 H342 A116 116 0 0 1 458 170 V342 A116 116 0 0 1 342 458 H170 A116 116 0 0 1 54 342 V170 A116 116 0 0 1 170 54 Z M154 256 a102 102 0 1 0 204 0 a102 102 0 1 0 -204 0 Z M196 256 a60 60 0 1 0 120 0 a60 60 0 1 0 -120 0 Z M249.24 281.16 L249.77 281.79 L250.36 282.36 L251.00 282.87 L251.69 283.33 L252.42 283.71 L253.18 284.02 L253.96 284.25 L254.77 284.41 L255.59 284.49 L256.41 284.49 L257.23 284.41 L258.04 284.25 L258.82 284.02 L259.58 283.71 L260.31 283.33 L261.00 282.87 L261.64 282.36 L262.23 281.79 L262.76 281.16 L291.76 243.16 L292.23 242.47 L292.63 241.74 L292.96 240.97 L293.22 240.18 L293.39 239.36 L293.48 238.53 L293.49 237.70 L293.42 236.87 L293.27 236.05 L293.04 235.25 L292.73 234.47 L292.35 233.73 L291.90 233.03 L291.38 232.38 L290.79 231.78 L290.16 231.24 L289.47 230.77 L288.74 230.37 L287.97 230.04 L287.18 229.78 L286.36 229.61 L285.53 229.52 L284.70 229.51 L283.87 229.58 L283.05 229.73 L282.25 229.96 L281.47 230.27 L280.73 230.65 L280.03 231.10 L279.38 231.62 L278.78 232.21 L278.24 232.84 L256.00 261.99 L233.76 232.84 L233.22 232.21 L232.62 231.62 L231.97 231.10 L231.27 230.65 L230.53 230.27 L229.75 229.96 L228.95 229.73 L228.13 229.58 L227.30 229.51 L226.47 229.52 L225.64 229.61 L224.82 229.78 L224.03 230.04 L223.26 230.37 L222.53 230.77 L221.84 231.24 L221.21 231.78 L220.62 232.38 L220.10 233.03 L219.65 233.73 L219.27 234.47 L218.96 235.25 L218.73 236.05 L218.58 236.87 L218.51 237.70 L218.52 238.53 L218.61 239.36 L218.78 240.18 L219.04 240.97 L219.37 241.74 L219.77 242.47 L220.24 243.16 L249.24 281.16 Z M349 140 a23 23 0 1 0 46 0 a23 23 0 1 0 -46 0 Z"/></svg>';
            const gearIconSvg =
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>';
            const closeIconSvg =
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
            const bookmarkPlusSvg =
              '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/><line x1="12" x2="12" y1="7" y2="13"/><line x1="15" x2="9" y1="10" y2="10"/></svg>';
            i.innerHTML = `
              <div class="mdfi-haeder">
                <div class="iv-drawer-brand">
                  <span class="iv-drawer-mark" aria-hidden="true">${brandMarkSvg}</span>
                  <h2 class="iv-drawer-title">InstaVault</h2>
                  <span class="iv-daemon-chip" role="status" aria-atomic="true">
                    <span class="iv-daemon-dot iv-checking" aria-hidden="true"></span>
                    <span class="iv-daemon-label">Checking…</span>
                  </span>
                </div>
                <div class="iv-drawer-header-actions">
                  <button type="button" class="${l}" aria-label="Extension settings" title="Extension settings">${gearIconSvg}</button>
                  <button type="button" class="iv-drawer-close" aria-label="Close drawer" title="Close (Esc)">${closeIconSvg}</button>
                </div>
              </div>
              <div class="iv-drawer-body">
                <div id="ivOfflineBanner" class="iv-inline-alert iv-alert-offline" role="alert" hidden>
                  <div class="iv-inline-alert-left">
                    ${alertIconSvg}
                    <span class="iv-offline-msg">Local app unreachable on :19201. Start InstaVault to save media.</span>
                  </div>
                  <button type="button" class="iv-alert-retry">Retry</button>
                </div>
                <div class="iv-seg-tabs" role="tablist" aria-label="Selection mode">
                  <button type="button" role="tab" id="iv-tab-mark" aria-controls="iv-panel-mark" class="iv-seg-tab" data-mode="mark" ${isMarkDisabled ? `disabled title="${disabledTip}"` : ""} aria-selected="false" tabindex="-1">Select</button>
                  <button type="button" role="tab" id="iv-tab-amount" aria-controls="iv-panel-amount" class="iv-seg-tab" data-mode="amount" ${isRangeDisabled ? `disabled title="${disabledTip}"` : ""} aria-selected="false" tabindex="-1">Range</button>
                  <button type="button" role="tab" id="iv-tab-date" aria-controls="iv-panel-date" class="iv-seg-tab" data-mode="date" ${isDateDisabled ? `disabled title="${disabledTip}"` : ""} aria-selected="false" tabindex="-1">Date</button>
                </div>
                <div class="iv-tab-panels">
                  <div id="iv-panel-mark" role="tabpanel" aria-labelledby="iv-tab-mark" class="mdfi-mark-option-div-base mdfi-item iv-tab-panel" data-panel="mark" ${allModesDisabled ? "hidden inert" : ""}>
                    <div class="iv-ps-mount"></div>
                  </div>
                  <div id="iv-panel-amount" role="tabpanel" aria-labelledby="iv-tab-amount" class="mdfi-amount-div-base mdfi-item iv-tab-panel" data-panel="amount" hidden inert>
                    <div class="mdfi-row">
                      <div class="mdfi-col">
                        <label for="fromN">${chrome.i18n.getMessage("fromLbl") || "From"}</label>
                        <input type="number" id="fromN" inputmode="numeric" min="1" value="1" aria-describedby="ivRangeHint">
                      </div>
                      <div class="mdfi-col">
                        <label for="toN">${chrome.i18n.getMessage("toLbl") || "To"}</label>
                        <input type="number" id="toN" inputmode="numeric" required min="1" value="${u}" aria-describedby="ivRangeHint">
                      </div>
                    </div>
                    <div class="iv-ps-slot">
                      <p id="ivRangeHint" class="iv-panel-note">${rangeHelperText}</p>
                      <p id="ivRangeErr" class="iv-field-error" role="alert" hidden></p>
                    </div>
                  </div>
                  <div id="iv-panel-date" role="tabpanel" aria-labelledby="iv-tab-date" class="mdfi-date-div-base mdfi-item iv-tab-panel" data-panel="date" hidden inert>
                    <div class="mdfi-row">
                      <div class="mdfi-col">
                        <label for="fromDate">${chrome.i18n.getMessage("fromLbl") || "From"}</label>
                        <input type="date" id="fromDate" aria-describedby="ivDateHint">
                      </div>
                      <div class="mdfi-col">
                        <label for="toDate">${chrome.i18n.getMessage("toLbl") || "To"}</label>
                        <input type="date" id="toDate" aria-describedby="ivDateHint">
                      </div>
                    </div>
                    <div class="iv-ps-slot">
                      <p id="ivDateHint" class="iv-panel-note">${dateHelperText}</p>
                      <p id="ivDateErr" class="iv-field-error" role="alert" hidden></p>
                    </div>
                  </div>
                </div>
                <div id="ivRouteHint" class="iv-inline-alert" ${routeHintText ? "" : "hidden"}>
                  <div class="iv-inline-alert-left">${infoIconSvg}<span class="iv-route-hint-text">${routeHintText}</span></div>
                </div>
                <div class="iv-drawer-thumb-pin">
                  <div class="iv-toggle-row">
                    <span class="iv-switch-label" id="ivThumbToggleLbl">${chrome.i18n.getMessage("dwThumbTitle") || "Save video thumbnail"}</span>
                    <button type="button" class="iv-switch" id="ivThumbToggle" role="switch" aria-checked="${isThumbOn}" aria-labelledby="ivThumbToggleLbl"></button>
                  </div>
                </div>
              </div>
              <div class="iv-drawer-footer">
                <div class="iv-drawer-meta">
                  <span class="iv-route-pill"></span>
                  <span class="iv-sel-count" id="ivDrawerSelCount">${C.ci() === 0 ? "None selected" : `${C.ci()} selected`}</span>
                </div>
                <button type="button" class="mdfi-btn-download" ${isMarkDisabled ? "disabled" : ""}>
                  ${bookmarkPlusSvg}
                  <span id="ivCtaLabel">Save posts</span>
                </button>
              </div>
            `;
            const pillEl = i.querySelector(".iv-route-pill");
            if (pillEl) pillEl.textContent = routeLabel;
            const retryBtn = i.querySelector("#ivOfflineBanner .iv-alert-retry");
            if (retryBtn) {
              retryBtn.addEventListener("click", async () => {
                retryBtn.disabled = true;
                retryBtn.textContent = "Checking…";
                document.querySelectorAll(".iv-daemon-dot").forEach((dot) => {
                  dot.classList.remove("iv-offline");
                  dot.classList.add("iv-checking");
                });
                document.querySelectorAll(".iv-daemon-label").forEach((el) => {
                  el.textContent = "Checking…";
                });
                E.updateEdgeBadge();
                try {
                  await E.refreshDaemonStatus();
                } finally {
                  retryBtn.disabled = false;
                  retryBtn.textContent = "Retry";
                }
              });
            }
            const psMount = i.querySelector(".iv-ps-mount");
            if (psMount) psMount.appendChild(E.buildPowerSelectBar());
            const fromNInput = i.querySelector("#fromN");
            const toNInput = i.querySelector("#toN");
            const rangeHint = i.querySelector("#ivRangeHint");
            const rangeErr = i.querySelector("#ivRangeErr");
            if (s && s >= 1) fromNInput.max = s;
            function validateRange() {
              const fromVal = parseInt(fromNInput.value, 10);
              const toVal = parseInt(toNInput.value, 10);
              const fromMin = parseInt(fromNInput.min, 10) || 1;
              const toMin = parseInt(toNInput.min, 10) || 1;
              const fromMax = fromNInput.max ? parseInt(fromNInput.max, 10) : Infinity;
              const toMax = toNInput.max ? parseInt(toNInput.max, 10) : Infinity;
              let msg = "";
              let badFrom = false;
              let badTo = false;
              if (!Number.isFinite(fromVal) || fromVal < fromMin || fromVal > fromMax) {
                badFrom = true;
                msg = Number.isFinite(fromMax)
                  ? `From must be between ${fromMin} and ${fromMax}.`
                  : `From must be at least ${fromMin}.`;
              } else if (!Number.isFinite(toVal) || toVal < toMin || toVal > toMax) {
                badTo = true;
                msg = Number.isFinite(toMax)
                  ? `To must be between ${toMin} and ${toMax}.`
                  : `To must be at least ${toMin}.`;
              } else if (fromVal > toVal) {
                badFrom = true;
                badTo = true;
                msg = "From must be less than or equal to To.";
              }
              if (badFrom) fromNInput.setAttribute("aria-invalid", "true");
              else fromNInput.removeAttribute("aria-invalid");
              if (badTo) toNInput.setAttribute("aria-invalid", "true");
              else toNInput.removeAttribute("aria-invalid");
              fromNInput.setAttribute("aria-describedby", msg ? "ivRangeErr" : "ivRangeHint");
              toNInput.setAttribute("aria-describedby", msg ? "ivRangeErr" : "ivRangeHint");
              if (rangeErr && rangeHint) {
                if (msg) {
                  rangeErr.innerHTML = `${alertIconSvg}<span></span>`;
                  rangeErr.querySelector("span").textContent = msg;
                  rangeErr.hidden = false;
                  rangeHint.hidden = true;
                } else {
                  rangeErr.hidden = true;
                  rangeErr.textContent = "";
                  rangeHint.hidden = false;
                }
              }
              E.updateEdgeBadge();
            }
            fromNInput.addEventListener("input", validateRange);
            fromNInput.addEventListener("change", validateRange);
            toNInput.addEventListener("input", validateRange);
            toNInput.addEventListener("change", validateRange);
            let p = i.querySelector("#toDate"),
              _ = i.querySelector("#fromDate");
            const dateHint = i.querySelector("#ivDateHint");
            const dateErr = i.querySelector("#ivDateErr");
            function validateDates() {
              const dFrom = parseLocalDate(_.value);
              const dTo = parseLocalDate(p.value);
              const dMax = p.max ? parseLocalDate(p.max) : null;
              let msg = "";
              let badFrom = false;
              let badTo = false;
              if (!dFrom) {
                badFrom = true;
                msg = "Choose a valid start date.";
              } else if (!dTo) {
                badTo = true;
                msg = "Choose a valid end date.";
              } else if (dMax && dFrom > dMax) {
                badFrom = true;
                msg = "Start date cannot be in the future.";
              } else if (dMax && dTo > dMax) {
                badTo = true;
                msg = "End date cannot be in the future.";
              } else if (dFrom > dTo) {
                badFrom = true;
                badTo = true;
                msg = "Start date must be before or equal to end date.";
              }
              if (badFrom) _.setAttribute("aria-invalid", "true");
              else _.removeAttribute("aria-invalid");
              if (badTo) p.setAttribute("aria-invalid", "true");
              else p.removeAttribute("aria-invalid");
              _.setAttribute("aria-describedby", msg ? "ivDateErr" : "ivDateHint");
              p.setAttribute("aria-describedby", msg ? "ivDateErr" : "ivDateHint");
              if (dateErr && dateHint) {
                if (msg) {
                  dateErr.innerHTML = `${alertIconSvg}<span></span>`;
                  dateErr.querySelector("span").textContent = msg;
                  dateErr.hidden = false;
                  dateHint.hidden = true;
                } else {
                  dateErr.hidden = true;
                  dateErr.textContent = "";
                  dateHint.hidden = false;
                }
              }
              E.updateEdgeBadge();
            }
            _.addEventListener("input", validateDates);
            _.addEventListener("change", validateDates);
            p.addEventListener("input", validateDates);
            p.addEventListener("change", validateDates);
            let w = new Date();
            p.max = formatLocalDate(w);
            p.value = formatLocalDate(w);
            let b = new Date(1e3 * (await getSavedInputDate()));
            _.value = formatLocalDate(b);
            _.max = formatLocalDate(w);
            let g = i.querySelector(".mdfi-btn-download");
            let activeHandler = null;
            let curModeDisabled = {
              mark: isMarkDisabled,
              amount: isRangeDisabled,
              date: isDateDisabled,
            };
            function activateMode(mode) {
              c.isCancelState = !1;
              i.querySelectorAll(".iv-seg-tab").forEach((tab) => {
                const match = tab.dataset.mode === mode;
                tab.classList.toggle("active", match);
                tab.setAttribute("aria-selected", String(match));
                tab.setAttribute("tabindex", match ? "0" : "-1");
              });
              i.querySelectorAll(".iv-tab-panel").forEach((panel) => {
                const match = panel.dataset.panel === mode;
                panel.classList.toggle("active", match);
                panel.hidden = !match;
                if (match) {
                  panel.removeAttribute("inert");
                } else {
                  panel.setAttribute("inert", "");
                }
              });
              if (activeHandler) g.removeEventListener("click", activeHandler);
              if (mode === "date") {
                let lbl = document.querySelector(".mdfi-marked-post-lbl-base");
                if (lbl) lbl.remove();
                if (!U.isCheckboxesHide) U.Ve();
                g.dataset.modeDisabled = curModeDisabled.date ? "1" : "0";
                g.addEventListener("click", P);
                activeHandler = P;
                validateDates();
              } else if (mode === "amount") {
                let lbl = document.querySelector(".mdfi-marked-post-lbl-base");
                if (lbl) lbl.remove();
                if (!U.isCheckboxesHide) U.Ve();
                g.dataset.modeDisabled = curModeDisabled.amount ? "1" : "0";
                g.addEventListener("click", I);
                activeHandler = I;
                validateRange();
              } else {
                let lbl = document.querySelector(".mdfi-marked-post-lbl-base");
                if (lbl) lbl.remove();
                g.dataset.modeDisabled = curModeDisabled.mark ? "1" : "0";
                g.addEventListener("click", N);
                activeHandler = N;
                if (!curModeDisabled.mark) {
                  if (!document.querySelector(".mdfi-mark-checkbox-base")) {
                    C.Tt();
                  } else if (U.isCheckboxesHide) {
                    U.Je();
                  }
                }
              }
              E.updateEdgeBadge();
            }
            i._syncRouteContext = function (freshTotal) {
              const nextRoute = getCurrentRoute();
              const nextCaps = getCurrentCapabilities(nextRoute);
              const nextRangeDisabled =
                nextCaps.isSavedPreview ||
                nextCaps.isHomeOrTimeline ||
                nextCaps.isExploreGeneric ||
                nextCaps.isReelsFeed ||
                nextCaps.isPostOrReel ||
                nextCaps.isGuide;
              const nextDateDisabled =
                nextCaps.isSaved ||
                nextCaps.isReelsAudio ||
                nextCaps.isHomeOrTimeline ||
                nextCaps.isExploreGeneric ||
                nextCaps.isReelsFeed ||
                nextCaps.isPostOrReel ||
                nextCaps.isGuide;
              const nextMarkDisabled = Boolean(nextCaps.isGuide);
              const nextAllDisabled =
                nextMarkDisabled && nextRangeDisabled && nextDateDisabled;
              curModeDisabled = {
                mark: nextMarkDisabled,
                amount: nextRangeDisabled,
                date: nextDateDisabled,
              };

              const routePill = i.querySelector(".iv-route-pill");
              if (routePill) routePill.textContent = E.computeRouteLabel(nextRoute, nextCaps);

              const tabConfigs = [
                ["#iv-tab-mark", nextMarkDisabled],
                ["#iv-tab-amount", nextRangeDisabled],
                ["#iv-tab-date", nextDateDisabled],
              ];
              const nextDisabledTip = nextAllDisabled
                ? "Saving is not available on guide pages."
                : chrome.i18n.getMessage("disabledOptionToolTip") ||
                  "Available on profile pages";
              for (const [sel, isDis] of tabConfigs) {
                const tabEl = i.querySelector(sel);
                if (!tabEl) continue;
                tabEl.disabled = isDis;
                if (isDis) tabEl.setAttribute("title", nextDisabledTip);
                else tabEl.removeAttribute("title");
              }

              const nextHint = nextAllDisabled
                ? "Saving is not available on guide pages."
                : nextRangeDisabled && nextDateDisabled
                  ? "Range and Date are available on profile and explore pages."
                  : "";
              const hintWrap = i.querySelector("#ivRouteHint");
              if (hintWrap) {
                hintWrap.hidden = !nextHint;
                const hintTxt = hintWrap.querySelector(".iv-route-hint-text");
                if (hintTxt) hintTxt.textContent = nextHint;
              }

              const todayStr = formatLocalDate(new Date());
              _.max = todayStr;
              p.max = todayStr;
              if (freshTotal && freshTotal >= 1) {
                fromNInput.max = String(freshTotal);
              } else {
                fromNInput.removeAttribute("max");
              }

              const curActiveTab = i.querySelector(".iv-seg-tab.active");
              const curMode = curActiveTab ? curActiveTab.dataset.mode : "mark";
              if (nextAllDisabled) {
                i.querySelectorAll(".iv-seg-tab").forEach((tab) => {
                  tab.classList.remove("active");
                  tab.setAttribute("aria-selected", "false");
                  tab.setAttribute("tabindex", "-1");
                });
                g.dataset.modeDisabled = "1";
                g.disabled = true;
                i.querySelectorAll(".iv-tab-panel").forEach((panel) => {
                  panel.classList.remove("active");
                  panel.hidden = true;
                  panel.setAttribute("inert", "");
                });
                if (!U.isCheckboxesHide) U.Ve();
                E.updateEdgeBadge();
              } else if (!curActiveTab || curModeDisabled[curMode]) {
                const fallbackMode = !curModeDisabled.mark
                  ? "mark"
                  : !curModeDisabled.amount
                    ? "amount"
                    : "date";
                activateMode(fallbackMode);
              } else {
                g.dataset.modeDisabled = curModeDisabled[curMode] ? "1" : "0";
                if (curMode === "amount") validateRange();
                else if (curMode === "date") validateDates();
                else E.updateEdgeBadge();
              }
            };
            const tabList = i.querySelector(".iv-seg-tabs");
            if (tabList) {
              tabList.addEventListener("keydown", (ev) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return;
                const enabledTabs = Array.from(tabList.querySelectorAll(".iv-seg-tab")).filter((tab) => !tab.disabled);
                if (!enabledTabs.length) return;
                const currentIdx = enabledTabs.indexOf(document.activeElement);
                let nextIdx = 0;
                if (ev.key === "ArrowRight") nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % enabledTabs.length;
                else if (ev.key === "ArrowLeft") nextIdx = currentIdx <= 0 ? enabledTabs.length - 1 : currentIdx - 1;
                else if (ev.key === "Home") nextIdx = 0;
                else if (ev.key === "End") nextIdx = enabledTabs.length - 1;
                ev.preventDefault();
                const target = enabledTabs[nextIdx];
                target.focus();
                activateMode(target.dataset.mode);
              });
            }
            i.querySelectorAll(".iv-seg-tab").forEach((tab) => {
              tab.addEventListener("click", () => {
                if (tab.disabled) return;
                activateMode(tab.dataset.mode);
              });
            });
            const thumbSwitch = i.querySelector("#ivThumbToggle");
            if (thumbSwitch) {
              thumbSwitch.addEventListener("click", async () => {
                const next = thumbSwitch.getAttribute("aria-checked") !== "true";
                thumbSwitch.setAttribute("aria-checked", String(next));
                const cur = await f.Ct();
                f.Rt(Object.assign({}, cur, { isDwThumb: next }));
                f.Ut = next;
              });
              const thumbLbl = i.querySelector("#ivThumbToggleLbl");
              if (thumbLbl) {
                thumbLbl.addEventListener("click", () => thumbSwitch.click());
              }
            }
            const closeBtn = i.querySelector(".iv-drawer-close");
            if (closeBtn) {
              closeBtn.addEventListener("click", () => {
                E.closeDrawer(C.ci() === 0);
                const trigger = document.querySelector(".mdfi-new-main-btn-div-base");
                if (trigger) trigger.focus();
              });
            }
            let y = i.querySelector(`.${l}`);
            if (y) {
              y.addEventListener("click", function () {
                E.returnToDrawerAfterSettings = !0;
                E.closeDrawer(false, true);
                x.je.call(x);
              });
            }
            function onOutsideClick(ev) {
              // On desktop the drawer is a persistent non-modal side tool — never slam it shut
              // when the user flips carousel slides, interacts with posts, or misses a checkbox.
              // On mobile bottom-sheet layout, tapping outside dismisses it (except carousel/controls).
              if ((window.innerWidth || 1280) > Z) {
                return;
              }
              const path = ev.composedPath();
              const activeLauncher =
                document.querySelector(".iv-launcher-dock") ||
                document.querySelector(".mdfi-new-main-btn-div-base");
              if (
                path.includes(i) ||
                (activeLauncher && path.includes(activeLauncher)) ||
                path.some(
                  (el) =>
                    el &&
                    el.classList &&
                    (el.classList.contains("mdfi-checkbox-container") ||
                      el.classList.contains("mdfi-btn-download") ||
                      el.classList.contains("mdfi-new-main-btn-div-base") ||
                      el.classList.contains("iv-launcher-dock")),
                ) ||
                path.some(
                  (el) =>
                    el &&
                    typeof el.getAttribute === "function" &&
                    /^(next|previous|go back|back|next slide|previous slide)\b/i.test(
                      (el.getAttribute("aria-label") || "").trim(),
                    ),
                )
              ) {
                return;
              }
              if (i.style.display !== "none" && i.classList.contains("iv-open")) {
                E.closeDrawer(C.ci() === 0);
              }
            }
            function onEscKey(ev) {
              if (ev.key !== "Escape" || !i.classList.contains("iv-open")) return;
              const active = document.activeElement;
              const insideDrawer = Boolean(active && i.contains(active));
              const onCheckbox = Boolean(
                active &&
                  active.classList &&
                  active.classList.contains("mdfi-mark-checkbox-base"),
              );
              const isMobile = (window.innerWidth || 1280) <= Z;
              const inTextInput = Boolean(
                active &&
                  (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName || "") ||
                    active.isContentEditable),
              );
              const hasOpenModal = Array.from(
                document.querySelectorAll('[role="dialog"], dialog[open]'),
              ).some((d) => d !== i);
              if (
                insideDrawer ||
                onCheckbox ||
                (!hasOpenModal && !inTextInput) ||
                (isMobile && !hasOpenModal)
              ) {
                E.closeDrawer(C.ci() === 0);
                const trigger = document.querySelector(".mdfi-new-main-btn-div-base");
                if (trigger) trigger.focus();
              }
            }
            if (E.missClick_event) {
              document.removeEventListener("click", E.missClick_event);
              E.missClick_event = null;
            }
            if (E.escKey_event) {
              document.removeEventListener("keydown", E.escKey_event);
              E.escKey_event = null;
            }
            document.addEventListener("click", onOutsideClick);
            document.addEventListener("keydown", onEscKey);
            E.missClick_event = onOutsideClick;
            E.escKey_event = onEscKey;
            if (allModesDisabled) {
              g.disabled = true;
              i.querySelectorAll(".iv-tab-panel").forEach((panel) => {
                panel.hidden = true;
              });
              const closeFocus = i.querySelector(".iv-drawer-close");
              if (closeFocus) closeFocus.focus();
            } else {
              activateMode(isMarkDisabled ? (isRangeDisabled ? "date" : "amount") : "mark");
              const focusTarget = i.querySelector(".iv-seg-tab.active") || i.querySelector(".iv-drawer-close");
              if (focusTarget) focusTarget.focus();
            }
            E.refreshDaemonStatus();
            } finally {
              E.isMenuCreating = !1;
            }
          });
        }
        static ii() {
          E.Ke();
          function createLauncherDock() {
            const dock = document.createElement("div");
            dock.className = "iv-launcher-dock";
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "mdfi-new-main-btn-div-base";
            btn.setAttribute("aria-expanded", "false");
            btn.setAttribute(
              "aria-label",
              `Open ${chrome.i18n.getMessage("mainBtnNewText") || "InstaVault"} (Checking…)`,
            );
            btn.setAttribute("title", "Open InstaVault drawer");
            btn.addEventListener("click", E.qe);
            const dot = document.createElement("span");
            dot.className = "iv-daemon-dot iv-checking";
            dot.setAttribute("aria-hidden", "true");
            const icon = document.createElement("span");
            icon.className = "iv-launcher-icon";
            icon.setAttribute("aria-hidden", "true");
            icon.innerHTML =
              '<svg class="iv-launcher-mark" width="18" height="18" viewBox="54 54 404 404" aria-hidden="true"><path fill-rule="evenodd" fill="currentColor" d="M170 54 H342 A116 116 0 0 1 458 170 V342 A116 116 0 0 1 342 458 H170 A116 116 0 0 1 54 342 V170 A116 116 0 0 1 170 54 Z M154 256 a102 102 0 1 0 204 0 a102 102 0 1 0 -204 0 Z M196 256 a60 60 0 1 0 120 0 a60 60 0 1 0 -120 0 Z M249.24 281.16 L249.77 281.79 L250.36 282.36 L251.00 282.87 L251.69 283.33 L252.42 283.71 L253.18 284.02 L253.96 284.25 L254.77 284.41 L255.59 284.49 L256.41 284.49 L257.23 284.41 L258.04 284.25 L258.82 284.02 L259.58 283.71 L260.31 283.33 L261.00 282.87 L261.64 282.36 L262.23 281.79 L262.76 281.16 L291.76 243.16 L292.23 242.47 L292.63 241.74 L292.96 240.97 L293.22 240.18 L293.39 239.36 L293.48 238.53 L293.49 237.70 L293.42 236.87 L293.27 236.05 L293.04 235.25 L292.73 234.47 L292.35 233.73 L291.90 233.03 L291.38 232.38 L290.79 231.78 L290.16 231.24 L289.47 230.77 L288.74 230.37 L287.97 230.04 L287.18 229.78 L286.36 229.61 L285.53 229.52 L284.70 229.51 L283.87 229.58 L283.05 229.73 L282.25 229.96 L281.47 230.27 L280.73 230.65 L280.03 231.10 L279.38 231.62 L278.78 232.21 L278.24 232.84 L256.00 261.99 L233.76 232.84 L233.22 232.21 L232.62 231.62 L231.97 231.10 L231.27 230.65 L230.53 230.27 L229.75 229.96 L228.95 229.73 L228.13 229.58 L227.30 229.51 L226.47 229.52 L225.64 229.61 L224.82 229.78 L224.03 230.04 L223.26 230.37 L222.53 230.77 L221.84 231.24 L221.21 231.78 L220.62 232.38 L220.10 233.03 L219.65 233.73 L219.27 234.47 L218.96 235.25 L218.73 236.05 L218.58 236.87 L218.51 237.70 L218.52 238.53 L218.61 239.36 L218.78 240.18 L219.04 240.97 L219.37 241.74 L219.77 242.47 L220.24 243.16 L249.24 281.16 Z M349 140 a23 23 0 1 0 46 0 a23 23 0 1 0 -46 0 Z"/></svg>' +
              '<svg class="iv-launcher-close-ico" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/></svg>';
            const labelEl = document.createElement("span");
            labelEl.className = "iv-launcher-label";
            labelEl.textContent = chrome.i18n.getMessage("mainBtnNewText") || "InstaVault";
            const badge = document.createElement("span");
            badge.id = "ivEdgeCount";
            badge.className = "iv-edge-badge";
            badge.setAttribute("aria-hidden", "true");
            badge.textContent = "0";
            btn.appendChild(dot);
            btn.appendChild(icon);
            btn.appendChild(labelEl);
            btn.appendChild(badge);
            dock.appendChild(btn);
            E.syncLauncherTuckedState(dock);
            return dock;
          }
          function mountDock() {
            if (
              window.InstaVaultDomHelpers &&
              typeof window.InstaVaultDomHelpers.ensureLauncherMounted === "function"
            ) {
              return Boolean(
                window.InstaVaultDomHelpers.ensureLauncherMounted(
                  document,
                  createLauncherDock,
                  ".iv-launcher-dock",
                ),
              );
            }
            const existing = document.querySelector(".iv-launcher-dock");
            if (existing && existing.isConnected) return true;
            const host = document.body || document.documentElement;
            if (!host) return false;
            host.appendChild(createLauncherDock());
            return true;
          }
          if (E.findInstTitle_interval) {
            clearInterval(E.findInstTitle_interval);
            E.findInstTitle_interval = null;
          }
          mountDock();
          E.syncLauncherTuckedState();
          E.refreshDaemonStatus();
          if (!E.sidebarObserver && typeof MutationObserver !== "undefined") {
            const target = document.body || document.documentElement;
            let timer = null;
            if (target) {
              E.sidebarObserver = new MutationObserver(function () {
                if (timer) return;
                timer = setTimeout(function () {
                  timer = null;
                  const existing = document.querySelector(".iv-launcher-dock");
                  if (!existing || !existing.isConnected) {
                    mountDock();
                    E.updateEdgeBadge();
                  }
                }, 150);
              });
              E.sidebarObserver.observe(target, { childList: true });
            }
          }
        }
        static ri() {
          return E.resizeObserver;
        }
        static ni() {
          // Floating dock label visibility is handled via CSS media query.
        }
        static async downloadCurrentStorySlide(isHighlight) {
          pauseActiveMedia();
          c.isCancelState = !1;
          O.de();
          c.Pt(10);
          try {
            const route = getCurrentRoute();
            let items = null;
            if (isHighlight) {
              const hid = route.type === "highlight" ? route.highlightId : null;
              if (!hid) return c.Et(chrome.i18n.getMessage("wrongPageType"));
              items = await p.le(hid);
            } else {
              const uname = route.type === "story" ? route.username : null;
              if (!uname) return c.Et(chrome.i18n.getMessage("wrongPageType"));
              const uid = await l.At(uname);
              if (!uid) return c.Et(chrome.i18n.getMessage("noUserInfo"));
              items = await p.fe(uid);
            }
            if (c.isCancelState) return;
            if (!items || !items.length) return c.Et(chrome.i18n.getMessage("userStoriesErr"));
            const current = window.InstaVaultStoryEngine
              ? window.InstaVaultStoryEngine.resolveCurrentSlide(items)
              : items[0];
            c.Pt(50);
            await O.he([current || items[0]]);
          } catch (err) {
            c.Et(chrome.i18n.getMessage("dwErr"));
          }
        }
        static storyBarCleanup = null;
        static removeStoryBar() {
          if (E.storyBarCleanup) {
            E.storyBarCleanup();
            E.storyBarCleanup = null;
          }
          const bar = document.querySelector(".iv-story-bar");
          if (bar) bar.remove();
        }
        static postMediaCache = new Map();
        static postMediaInFlight = new Map();
        static findSlideCounterBadge(scope) {
          if (!scope) return null;
          const badges = scope.querySelectorAll("span, div");
          for (const el of badges) {
            if (el.children.length > 0) continue;
            if (el.closest && el.closest("ul, p, a, time, form, header, h1, h2, h3, li, [role='comment']")) continue;
            const txt = (el.textContent || "").trim();
            const m = txt.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/);
            if (!m) continue;
            const idx = parseInt(m[1], 10);
            const total = parseInt(m[2], 10);
            if (idx < 1 || total < 2 || idx > total) continue;
            const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
            if (r && (r.width === 0 || r.height === 0 || r.width > 90 || r.height > 40)) continue;
            return { el, idx, total, rect: r };
          }
          return null;
        }
        static getCurrentSlideIndex(scope = null) {
          try {
            const raw = new URLSearchParams(location.search).get("img_index");
            const parsed = parseInt(raw, 10);
            if (Number.isFinite(parsed) && parsed >= 1) return parsed;
          } catch (_) {}
          if (scope) {
            const badge = E.findSlideCounterBadge(scope);
            if (badge) return badge.idx;
            // Fallback 2: active Instagram carousel dot (div._acnb)
            const dots = Array.from(scope.querySelectorAll("div._acnb"));
            if (dots.length > 1) {
              let bestIdx = -1;
              let bestScore = -1;
              for (let k = 0; k < dots.length; k++) {
                const cs = window.getComputedStyle(dots[k]);
                const op = parseFloat(cs.opacity);
                const alpha = Number.isFinite(op) ? op : 1;
                const bg = cs.backgroundColor || "";
                const bgMatch = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
                const bgA = bgMatch && bgMatch[4] !== undefined ? parseFloat(bgMatch[4]) : 1;
                const blueBoost = bgMatch && Number(bgMatch[3]) > Number(bgMatch[1]) + 30 ? 0.5 : 0;
                const score = alpha * bgA + blueBoost;
                if (score > bestScore + 0.05) {
                  bestScore = score;
                  bestIdx = k;
                }
              }
              if (bestIdx >= 0) return bestIdx + 1;
            }
          }
          return 1;
        }
        static getPostCacheKey(shortcode) {
          return `${shortcode}:${f.Ut ? 1 : 0}:${R.Lt() || ""}:${getCurrentRoute().type || ""}`;
        }
        static getCarouselDomInfo(scope, shortcode) {
          const cacheKey = shortcode ? E.getPostCacheKey(shortcode) : null;
          const cached = cacheKey ? E.postMediaCache.get(cacheKey) : null;
          let slideCount = cached ? cached.slideCount : 0;
          let hasCarouselControls = false;
          let hasUrlIdx = false;
          try {
            hasUrlIdx = new URLSearchParams(location.search).has("img_index");
          } catch (_) {}
          if (scope) {
            const nextSlideBtn = scope.querySelector(
              'button[aria-label="Next"], button[aria-label="Go Back"], button[aria-label*="Next slide" i], button[aria-label*="Previous slide" i]',
            );
            if (nextSlideBtn) hasCarouselControls = true;
            if (!slideCount) {
              const dots = scope.querySelectorAll("div._acnb");
              if (dots && dots.length > 1) {
                slideCount = dots.length;
                hasCarouselControls = true;
              }
            }
            if (!slideCount) {
              const badge = E.findSlideCounterBadge(scope);
              if (badge) {
                slideCount = badge.total;
                hasCarouselControls = true;
              }
            }
          }
          const isCarousel = Boolean(hasUrlIdx || hasCarouselControls || slideCount > 1);
          return {
            isCarousel,
            slideIndex: E.getCurrentSlideIndex(scope),
            slideCount: slideCount || 0,
          };
        }
        static fetchPostMediaCached(shortcode) {
          const cacheKey = E.getPostCacheKey(shortcode);
          const cached = E.postMediaCache.get(cacheKey);
          if (cached && Date.now() - cached.ts < 60000) return Promise.resolve(cached);
          const inflight = E.postMediaInFlight.get(cacheKey);
          if (inflight) return inflight;
          const p = (async () => {
            try {
              const items = await B.Ht(shortcode);
              if (!items || items.err || !items.length) return { items, slideCount: 0 };
              items.sort(compareByTakenAtDesc);
              const nonThumbs = items.filter((it) => !it.isThumb);
              const entry = { items, slideCount: nonThumbs.length, ts: Date.now() };
              E.postMediaCache.set(cacheKey, entry);
              if (E.postMediaCache.size > 20) {
                const oldestKey = E.postMediaCache.keys().next().value;
                E.postMediaCache.delete(oldestKey);
              }
              return entry;
            } finally {
              E.postMediaInFlight.delete(cacheKey);
            }
          })();
          E.postMediaInFlight.set(cacheKey, p);
          return p;
        }
        static postShortcode() {
          const route = getCurrentRoute();
          return route.type === "post" || route.type === "reel" ? route.shortcode : null;
        }
        static postBarCleanup = null;
        static setPostBarLabel(bar, text) {
          const lbl = bar.querySelector(".iv-post-save-lbl");
          if (lbl && lbl.textContent !== text) lbl.textContent = text;
          const btn = bar.querySelector(".iv-post-save-btn");
          if (btn) btn.setAttribute("aria-label", text);
        }
        static syncPostBarMenuLabels(bar, scope) {
          const shortcode = bar.dataset.shortcode || E.postShortcode();
          const info = E.getCarouselDomInfo(scope, shortcode);
          const showCarousel = info.isCarousel && getCurrentRoute().type !== "reel";
          bar.classList.toggle("iv-is-carousel", showCarousel);
          const caretBtn = bar.querySelector(".iv-post-caret-btn");
          const menu = bar.querySelector(".iv-split-menu");
          if (!showCarousel) {
            if (menu && !menu.hidden) {
              menu.hidden = true;
              if (caretBtn) caretBtn.setAttribute("aria-expanded", "false");
            }
            return;
          }
          const curIdx = info.slideCount > 0 ? Math.min(info.slideIndex, info.slideCount) : info.slideIndex;
          const slideLbl = bar.querySelector("[data-scope='slide'] .iv-split-item-lbl");
          const allLbl = bar.querySelector("[data-scope='all'] .iv-split-item-lbl");
          if (slideLbl) {
            slideLbl.textContent =
              info.slideCount > 1
                ? `This slide (${curIdx} / ${info.slideCount})`
                : `This slide (${curIdx})`;
          }
          if (allLbl) {
            allLbl.textContent =
              info.slideCount > 1 ? `All slides (${info.slideCount})` : "All slides";
          }
        }
        static applyPostBarPos(bar, left, top) {
          const lx = `${Math.round(left)}px`;
          const ty = `${Math.round(top)}px`;
          if (bar.style.left !== lx) bar.style.left = lx;
          if (bar.style.top !== ty) bar.style.top = ty;
        }
        static getActivePostScope() {
          const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter((d) => {
            if (
              d.classList.contains("iv-edge-drawer") ||
              d.classList.contains("mdfi-dialog-base") ||
              d.classList.contains("mdfi-settings-menu-base")
            ) {
              return false;
            }
            const r = d.getBoundingClientRect();
            if (r.width <= 220 || r.height <= 200) return false;
            return Boolean(
              d.querySelector('svg[aria-label="Save"], svg[aria-label="Remove"]') ||
                Array.from(d.querySelectorAll("img, video")).some((m) => {
                  const mr = m.getBoundingClientRect();
                  return mr.width >= 200 && mr.height >= 200;
                }),
            );
          });
          const activeDialog = dialogs.length ? dialogs[dialogs.length - 1] : null;
          return (
            activeDialog ||
            document.querySelector("main article") ||
            document.querySelector("main") ||
            document.body
          );
        }
        static positionPostBar(bar) {
          if (!bar || !bar.isConnected) return;
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          const scope = E.getActivePostScope();
          E.syncPostBarMenuLabels(bar, scope);
          const isCarousel = bar.classList.contains("iv-is-carousel");
          const caretW = isCarousel ? 28 : 0;

          let placed = false;
          if (scope) {
            const bookmarkSvgs = Array.from(
              scope.querySelectorAll('svg[aria-label="Save"], svg[aria-label="Remove"]'),
            );
            for (const svg of bookmarkSvgs) {
              const targetEl = svg.closest('button, [role="button"]') || svg;
              const br = targetEl.getBoundingClientRect();
              if (br.width < 14 || br.height < 14) continue;
              if (br.bottom < 0 || br.top > vh || br.right < 0 || br.left > vw) continue;
              const row = targetEl.closest("section");
              if (!row) continue;
              const rr = row.getBoundingClientRect();
              if (rr.width < 200 || rr.height > 96) continue;
              let leftClusterRight = rr.left;
              for (const el of row.querySelectorAll('button, [role="button"], a')) {
                if (el === targetEl || el.contains(targetEl) || targetEl.contains(el)) continue;
                const er = el.getBoundingClientRect();
                if (er.width < 8 || er.height < 8) continue;
                if (er.right <= br.left - 4 && er.right > leftClusterRight) {
                  leftClusterRight = er.right;
                }
              }
              const availGap = br.left - leftClusterRight;
              const defaultLabel = getCurrentRoute().type === "reel" ? "Save reel" : "Save post";
              if (availGap >= 76 + caretW) {
                const useCompact = availGap < 120 + caretW;
                bar.classList.remove("iv-post-bar-fallback");
                bar.classList.add("iv-post-bar-inline");
                bar.classList.toggle("iv-post-bar-compact", useCompact);
                E.setPostBarLabel(bar, useCompact ? "Save" : defaultLabel);
                bar.hidden = false;
                const finalRect = bar.getBoundingClientRect();
                const finalW = finalRect.width || (useCompact ? 64 + caretW : 96 + caretW);
                const finalH = finalRect.height || 32;
                if (availGap >= finalW + 10) {
                  const left = Math.max(8, br.left - finalW - 10);
                  const top = Math.max(8, Math.min(vh - finalH - 8, br.top + (br.height - finalH) / 2));
                  E.applyPostBarPos(bar, left, top);
                  placed = true;
                  break;
                }
              }
            }
          }

          if (!placed) {
            bar.classList.remove("iv-post-bar-inline", "iv-post-bar-compact");
            bar.classList.add("iv-post-bar-fallback");
            E.setPostBarLabel(
              bar,
              getCurrentRoute().type === "reel" ? "Save reel" : "Save post",
            );
            bar.hidden = false;
            const barRect = bar.getBoundingClientRect();
            const barW = barRect.width || 100 + caretW;
            const barH = barRect.height || 32;
            let fallbackLeft = Math.max(12, vw - barW - 60);
            let fallbackTop = 14;
            if (scope) {
              const mediaCandidates = Array.from(scope.querySelectorAll("video, img")).filter((el) => {
                if (el.closest && el.closest("header")) return false;
                const r = el.getBoundingClientRect();
                return r.width >= 200 && r.height >= 200 && r.right > 60 && r.left < vw - 60 && r.bottom > 40 && r.top < vh - 40;
              });
              let best = null;
              let bestScore = -1;
              for (const el of mediaCandidates) {
                const r = el.getBoundingClientRect();
                let frame = r;
                const ul = el.closest && el.closest("ul");
                if (ul && scope.contains(ul)) {
                  let node = ul.parentElement;
                  while (node && node !== scope) {
                    const nr = node.getBoundingClientRect();
                    let ox = "";
                    try { ox = window.getComputedStyle(node).overflowX; } catch (_) {}
                    if (nr.width >= 200 && nr.height >= 200 && ox !== "auto" && ox !== "scroll") {
                      frame = nr;
                      break;
                    }
                    node = node.parentElement;
                  }
                }
                const visW = Math.max(0, Math.min(vw, frame.right) - Math.max(0, frame.left));
                const visH = Math.max(0, Math.min(vh, frame.bottom) - Math.max(0, frame.top));
                const score = visW * visH;
                if (score > bestScore) {
                  bestScore = score;
                  best = frame;
                }
              }
              if (best) {
                // Top-right inside the media frame (clear of bottom-right mute, center play/pause, modal ×, and /p/ slide badge)
                fallbackLeft = Math.max(12, Math.min(vw - barW - 12, best.right - barW - 12));
                let rawTop = best.top + 12;
                const nearModalClose = best.right > vw - 60 && rawTop < 68;
                if (nearModalClose) rawTop = 68;
                if (scope && isCarousel) {
                  const badge = E.findSlideCounterBadge(scope);
                  if (badge && badge.rect && badge.rect.right > best.right - 90 && badge.rect.top < best.top + 60) {
                    rawTop = Math.max(rawTop, badge.rect.bottom + 8);
                  }
                }
                fallbackTop = Math.max(12, Math.min(vh - barH - 72, rawTop));
              }
            }
            E.applyPostBarPos(bar, fallbackLeft, fallbackTop);
          }
        }
        static siPost(shortcode) {
          const isReelRoute = getCurrentRoute().type === "reel";
          const defaultLabel = isReelRoute ? "Save reel" : "Save post";
          const existing = document.querySelector(".iv-post-bar");
          if (existing) {
            if (existing.dataset.shortcode === shortcode) {
              existing.setAttribute(
                "aria-label",
                isReelRoute ? "InstaVault reel actions" : "InstaVault post actions",
              );
              E.setPostBarLabel(existing, defaultLabel);
              E.positionPostBar(existing);
              return;
            }
            E.removePostBar();
          }
          const bar = document.createElement("div");
          bar.className = "iv-post-bar";
          bar.setAttribute("role", "group");
          bar.setAttribute(
            "aria-label",
            isReelRoute ? "InstaVault reel actions" : "InstaVault post actions",
          );
          bar.dataset.shortcode = shortcode || "";

          const group = document.createElement("div");
          group.className = "iv-post-split-group";

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "mdfi-stories-btn-base iv-btn-primary iv-post-save-btn";
          btn.setAttribute("aria-label", defaultLabel);
          const icon = document.createElement("span");
          icon.className = "mdfi-stories-btn-icon";
          icon.setAttribute("aria-hidden", "true");
          icon.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/><line x1="12" x2="12" y1="7" y2="13"/><line x1="15" x2="9" y1="10" y2="10"/></svg>`;
          const lbl = document.createElement("span");
          lbl.className = "iv-post-save-lbl";
          lbl.textContent = defaultLabel;
          btn.appendChild(icon);
          btn.appendChild(lbl);
          btn.addEventListener("click", () => E.downloadCurrentPost("all"));

          const caretBtn = document.createElement("button");
          caretBtn.type = "button";
          caretBtn.className = "iv-post-caret-btn";
          caretBtn.setAttribute("aria-label", "More save options");
          caretBtn.setAttribute("aria-haspopup", "menu");
          caretBtn.setAttribute("aria-expanded", "false");
          caretBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

          const menu = document.createElement("div");
          menu.className = "iv-split-menu";
          menu.setAttribute("role", "menu");
          menu.setAttribute("aria-label", "Save carousel options");
          menu.hidden = true;
          menu.innerHTML = `
            <button type="button" role="menuitem" class="iv-split-menu-item" data-scope="slide">
              <span class="iv-split-menu-item-left">
                <svg class="iv-split-menu-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
                <span class="iv-split-item-lbl">This slide (1)</span>
              </span>
            </button>
            <button type="button" role="menuitem" class="iv-split-menu-item" data-scope="all">
              <span class="iv-split-menu-item-left">
                <svg class="iv-split-menu-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg>
                <span class="iv-split-item-lbl">All slides</span>
              </span>
            </button>
          `;

          const closeMenu = (restoreFocus = false) => {
            if (menu.hidden) return;
            menu.hidden = true;
            caretBtn.setAttribute("aria-expanded", "false");
            if (restoreFocus && caretBtn.isConnected) caretBtn.focus();
          };
          const openMenu = () => {
            E.syncPostBarMenuLabels(bar, E.getActivePostScope());
            menu.hidden = false;
            caretBtn.setAttribute("aria-expanded", "true");
            const firstItem = menu.querySelector('[role="menuitem"]');
            if (firstItem) firstItem.focus();
            if (shortcode) {
              E.fetchPostMediaCached(shortcode)
                .then(() => {
                  if (bar.isConnected && !menu.hidden) {
                    E.syncPostBarMenuLabels(bar, E.getActivePostScope());
                  }
                })
                .catch(() => {});
            }
          };
          caretBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            if (menu.hidden) openMenu();
            else closeMenu(false);
          });
          menu.addEventListener("click", (ev) => {
            const item = ev.target && ev.target.closest && ev.target.closest('[role="menuitem"]');
            if (!item) return;
            ev.stopPropagation();
            const scopeMode = item.dataset.scope === "slide" ? "slide" : "all";
            closeMenu(false);
            E.downloadCurrentPost(scopeMode);
          });
          menu.addEventListener("keydown", (ev) => {
            const items = Array.from(menu.querySelectorAll('[role="menuitem"]'));
            const idx = items.indexOf(document.activeElement);
            if (ev.key === "Escape") {
              ev.preventDefault();
              ev.stopPropagation();
              closeMenu(true);
            } else if (ev.key === "ArrowDown" && items.length) {
              ev.preventDefault();
              items[(idx + 1 + items.length) % items.length].focus();
            } else if (ev.key === "ArrowUp" && items.length) {
              ev.preventDefault();
              items[(idx - 1 + items.length) % items.length].focus();
            }
          });
          const onDocClick = (ev) => {
            if (!menu.hidden && !bar.contains(ev.target)) closeMenu(false);
          };
          bar.addEventListener("focusout", (ev) => {
            if (!menu.hidden && ev.relatedTarget && !bar.contains(ev.relatedTarget)) {
              closeMenu(false);
            }
          });
          document.addEventListener("click", onDocClick, true);

          group.appendChild(btn);
          group.appendChild(caretBtn);
          bar.appendChild(menu);
          bar.appendChild(group);
          (document.body || document.documentElement).appendChild(bar);

          let rafId = 0;
          let observedDlg = null;
          let ro = null;
          const schedule = () => {
            if (document.hidden) return;
            if (ro) {
              const dlg = Array.from(document.querySelectorAll('[role="dialog"]')).find(
                (d) =>
                  !d.classList.contains("iv-edge-drawer") &&
                  !d.classList.contains("mdfi-dialog-base") &&
                  !d.classList.contains("mdfi-settings-menu-base"),
              );
              if (dlg && dlg !== observedDlg) {
                ro.disconnect();
                ro.observe(dlg);
                observedDlg = dlg;
              }
            }
            if (rafId) return;
            rafId = requestAnimationFrame(() => {
              rafId = 0;
              E.positionPostBar(bar);
            });
          };
          const t1 = setTimeout(schedule, 80);
          const t2 = setTimeout(schedule, 320);
          const t3 = setTimeout(schedule, 800);
          const poll = setInterval(schedule, 500);
          window.addEventListener("resize", schedule, { passive: true });
          window.addEventListener("scroll", schedule, { passive: true, capture: true });
          if (typeof ResizeObserver !== "undefined") {
            ro = new ResizeObserver(schedule);
            const dlg = Array.from(document.querySelectorAll('[role="dialog"]')).find(
              (d) =>
                !d.classList.contains("iv-edge-drawer") &&
                !d.classList.contains("mdfi-dialog-base") &&
                !d.classList.contains("mdfi-settings-menu-base"),
            );
            if (dlg) {
              ro.observe(dlg);
              observedDlg = dlg;
            }
          }
          E.postBarCleanup = () => {
            if (rafId) cancelAnimationFrame(rafId);
            clearTimeout(t1);
            clearTimeout(t2);
            clearTimeout(t3);
            clearInterval(poll);
            window.removeEventListener("resize", schedule);
            window.removeEventListener("scroll", schedule, { capture: true });
            document.removeEventListener("click", onDocClick, true);
            if (ro) ro.disconnect();
          };
          E.positionPostBar(bar);
        }
        static removePostBar() {
          if (E.postBarCleanup) {
            E.postBarCleanup();
            E.postBarCleanup = null;
          }
          const bar = document.querySelector(".iv-post-bar");
          if (bar) bar.remove();
        }
        static async downloadCurrentPost(scopeMode = "all") {
          const shortcode = E.postShortcode();
          if (!shortcode) return c.Et(chrome.i18n.getMessage("wrongPageType"));
          if (O.Zi() || (await getDownloadStatus()))
            return c.Et(chrome.i18n.getMessage("waitDownloadingEnd"));
          c.isCancelState = false;
          O.de();
          c.Pt(5);
          try {
            const entry = await E.fetchPostMediaCached(shortcode);
            const items = entry && entry.items;
            if (c.isCancelState) return;
            if (!items || items.err || !items.length) {
              return c.Et(chrome.i18n.getMessage("dwErr"));
            }
            let targetItems = items;
            if (scopeMode === "slide") {
              const slideIdx = E.getCurrentSlideIndex(E.getActivePostScope());
              const nonThumbs = items.filter((it) => !it.isThumb);
              let picked = items.filter((it) => it.index === slideIdx);
              if (!picked.length && nonThumbs.length) {
                const clamped = Math.max(1, Math.min(slideIdx, nonThumbs.length));
                const mainItem = nonThumbs[clamped - 1];
                picked = mainItem ? [mainItem] : [nonThumbs[0]];
              }
              targetItems = picked.length ? picked : [items[0]];
            }
            c.Pt(25);
            const res = await O.he(targetItems);
            if (res && res.notAllDw) c.Et(chrome.i18n.getMessage("notAllDwErr"));
          } catch (err) {
            c.Et(chrome.i18n.getMessage("dwErr"));
          }
        }
        static findActiveStoryCardRect() {
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          const centerX = vw / 2;
          const candidates = Array.from(document.querySelectorAll("video, img")).filter((el) => {
            if (el.closest && el.closest("header")) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 160 || r.height < 260) return false;
            if (r.bottom < 40 || r.top > vh - 40 || r.right < 20 || r.left > vw - 20) return false;
            return r.height / r.width >= 1.2;
          });
          let best = null;
          let bestScore = -1;
          for (const el of candidates) {
            const r = el.getBoundingClientRect();
            const dx = Math.abs(r.left + r.width / 2 - centerX);
            const centerFactor = Math.max(0.25, 1 - dx / vw);
            const score = r.width * r.height * centerFactor;
            if (score > bestScore) {
              bestScore = score;
              best = r;
            }
          }
          return best;
        }
        static positionStoryBar(bar) {
          if (!bar || !bar.isConnected) return;
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          if (vw <= 767) {
            bar.style.left = "";
            bar.style.top = "";
            bar.style.bottom = "";
            const menu = bar.querySelector(".iv-split-menu");
            const caret = bar.querySelector(".iv-story-caret-btn");
            if (menu && !menu.hidden) {
              menu.hidden = true;
              if (caret) caret.setAttribute("aria-expanded", "false");
            }
            return;
          }
          const barRect = bar.getBoundingClientRect();
          const barW = barRect.width || (vw >= 1280 ? 316 : 140);
          const barH = barRect.height || 44;
          const cardRect = E.findActiveStoryCardRect();
          if (cardRect) {
            const centerX = cardRect.left + cardRect.width / 2;
            const left = Math.max(64, Math.min(vw - barW - 16, centerX - barW / 2));
            let top;
            if (cardRect.bottom + 12 + barH <= vh - 8) {
              top = cardRect.bottom + 12;
            } else if (cardRect.bottom - barH - 72 >= 64) {
              top = cardRect.bottom - barH - 72;
            } else {
              top = Math.max(12, vh - barH - 16);
            }
            bar.style.bottom = "auto";
            E.applyPostBarPos(bar, left, top);
          } else {
            const left = Math.max(64, Math.min(vw - barW - 16, (vw - barW) / 2));
            const top = Math.max(12, vh - barH - 20);
            bar.style.bottom = "auto";
            E.applyPostBarPos(bar, left, top);
          }
          if (vw >= 1280) {
            const menu = bar.querySelector(".iv-split-menu");
            const caret = bar.querySelector(".iv-story-caret-btn");
            if (menu && !menu.hidden) {
              menu.hidden = true;
              if (caret) caret.setAttribute("aria-expanded", "false");
            }
          }
        }
        static si(t, e) {
          const mode = e ? "highlights" : "stories";
          const existing = document.querySelector(".iv-story-bar");
          if (existing) {
            if (existing.dataset.mode === mode) {
              E.positionStoryBar(existing);
              return;
            }
            E.removeStoryBar();
          }
          const makeIcon = (svgPath) => {
            const el = document.createElement("span");
            el.className = "mdfi-stories-btn-icon";
            el.setAttribute("aria-hidden", "true");
            el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${svgPath}</svg>`;
            return el;
          };
          const bar = document.createElement("div");
          bar.className = "iv-story-bar";
          bar.setAttribute("role", "toolbar");
          bar.setAttribute(
            "aria-label",
            e ? "InstaVault highlight actions" : "InstaVault story actions",
          );
          bar.dataset.mode = mode;

          const primaryGroup = document.createElement("div");
          primaryGroup.className = "iv-story-primary-group";

          const singleBtn = document.createElement("button");
          singleBtn.type = "button";
          singleBtn.className = "mdfi-stories-btn-base iv-btn-primary iv-story-save-btn";
          singleBtn.appendChild(
            makeIcon('<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/><path d="m9 10 2 2 4-4"/>'),
          );
          singleBtn.appendChild(document.createTextNode("Save slide"));
          singleBtn.addEventListener("click", () => E.downloadCurrentStorySlide(!!e));

          const caretBtn = document.createElement("button");
          caretBtn.type = "button";
          caretBtn.className = "iv-story-caret-btn";
          caretBtn.setAttribute("aria-label", e ? "Toggle highlight save options" : "Toggle story save options");
          caretBtn.setAttribute("aria-haspopup", "menu");
          caretBtn.setAttribute("aria-expanded", "false");
          caretBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

          primaryGroup.appendChild(singleBtn);
          primaryGroup.appendChild(caretBtn);
          bar.appendChild(primaryGroup);

          const sep = document.createElement("span");
          sep.className = "iv-bar-sep";
          sep.setAttribute("aria-hidden", "true");
          bar.appendChild(sep);

          const secGroup = document.createElement("div");
          secGroup.className = "iv-story-sec-group";

          const makeLabeled = (full, short) => {
            const frag = document.createDocumentFragment();
            const fSpan = document.createElement("span");
            fSpan.className = "iv-story-lbl-full";
            fSpan.textContent = full;
            const sSpan = document.createElement("span");
            sSpan.className = "iv-story-lbl-short";
            sSpan.textContent = short;
            frag.appendChild(fSpan);
            frag.appendChild(sSpan);
            return frag;
          };

          const firstLabel = e ? "This highlight" : "Save story";
          const firstShort = e ? "Highlight" : "Story";
          const firstAria = e
            ? chrome.i18n.getMessage("highlightsDw") || "Save this highlight"
            : "Save this story";
          const firstHandler = e ? w : g;

          const secondLabel = e ? "All highlights" : "All stories";
          const secondShort = "All";
          const secondAria = e
            ? chrome.i18n.getMessage("highlightsAllDw") || "Save all highlights"
            : chrome.i18n.getMessage("storiesOfAllUsersDownloadBtn") || "Save all followed stories";
          const secondHandler = e ? b : _;

          const i = document.createElement("button");
          i.type = "button";
          i.className = "mdfi-stories-btn-base iv-story-sec-btn";
          i.appendChild(makeLabeled(firstLabel, firstShort));
          i.setAttribute("aria-label", firstAria);
          i.addEventListener("click", firstHandler);

          const n = document.createElement("button");
          n.type = "button";
          n.className = "mdfi-stories-btn-base iv-story-sec-btn";
          n.appendChild(makeLabeled(secondLabel, secondShort));
          n.setAttribute("aria-label", secondAria);
          n.addEventListener("click", secondHandler);

          secGroup.appendChild(i);
          secGroup.appendChild(n);
          bar.appendChild(secGroup);

          const menu = document.createElement("div");
          menu.className = "iv-split-menu";
          menu.setAttribute("role", "menu");
          menu.setAttribute("aria-label", "More save options");
          menu.hidden = true;
          const m1 = document.createElement("button");
          m1.type = "button";
          m1.setAttribute("role", "menuitem");
          m1.className = "iv-split-menu-item";
          m1.textContent = firstLabel;
          m1.setAttribute("aria-label", firstAria);
          const m2 = document.createElement("button");
          m2.type = "button";
          m2.setAttribute("role", "menuitem");
          m2.className = "iv-split-menu-item";
          m2.textContent = secondLabel;
          m2.setAttribute("aria-label", secondAria);

          const closeMenu = (restoreFocus = false) => {
            if (menu.hidden) return;
            menu.hidden = true;
            caretBtn.setAttribute("aria-expanded", "false");
            if (restoreFocus && caretBtn.isConnected) caretBtn.focus();
          };
          caretBtn.addEventListener("click", (ev) => {
            ev.stopPropagation();
            if (menu.hidden) {
              menu.hidden = false;
              caretBtn.setAttribute("aria-expanded", "true");
              m1.focus();
            } else {
              closeMenu(false);
            }
          });
          m1.addEventListener("click", (ev) => {
            ev.stopPropagation();
            closeMenu(false);
            firstHandler(ev);
          });
          m2.addEventListener("click", (ev) => {
            ev.stopPropagation();
            closeMenu(false);
            secondHandler(ev);
          });
          menu.addEventListener("keydown", (ev) => {
            const items = [m1, m2];
            const idx = items.indexOf(document.activeElement);
            if (ev.key === "Escape") {
              ev.preventDefault();
              ev.stopPropagation();
              closeMenu(true);
            } else if (ev.key === "ArrowDown") {
              ev.preventDefault();
              items[(idx + 1) % items.length].focus();
            } else if (ev.key === "ArrowUp") {
              ev.preventDefault();
              items[(idx - 1 + items.length) % items.length].focus();
            }
          });
          const onDocClick = (ev) => {
            if (!menu.hidden && !bar.contains(ev.target)) closeMenu(false);
          };
          bar.addEventListener("focusout", (ev) => {
            if (!menu.hidden && ev.relatedTarget && !bar.contains(ev.relatedTarget)) {
              closeMenu(false);
            }
          });
          document.addEventListener("click", onDocClick, true);
          menu.appendChild(m1);
          menu.appendChild(m2);
          bar.appendChild(menu);

          (document.body || document.documentElement).appendChild(bar);

          let rafId = 0;
          const schedule = () => {
            if (document.hidden || rafId) return;
            rafId = requestAnimationFrame(() => {
              rafId = 0;
              E.positionStoryBar(bar);
            });
          };
          const t1 = setTimeout(schedule, 80);
          const t2 = setTimeout(schedule, 320);
          const poll = setInterval(schedule, 500);
          window.addEventListener("resize", schedule, { passive: true });
          window.addEventListener("scroll", schedule, { passive: true, capture: true });
          E.storyBarCleanup = () => {
            if (rafId) cancelAnimationFrame(rafId);
            clearTimeout(t1);
            clearTimeout(t2);
            clearInterval(poll);
            window.removeEventListener("resize", schedule);
            window.removeEventListener("scroll", schedule, { capture: true });
            document.removeEventListener("click", onDocClick, true);
          };
          E.positionStoryBar(bar);
        }
        static oi(t) {
          if (t) { t.stopPropagation(); t.preventDefault(); }
          E.closeDrawer(true);
        }
        static ui(t) {
          if (t) { t.stopPropagation(); t.preventDefault(); }
          const drawer = document.querySelector(".mdfi-new-menu-div-base");
          if (drawer) {
            drawer.style.display = "flex";
            requestAnimationFrame(() => drawer.classList.add("iv-open"));
            E.syncLauncherExpanded(true);
          }
        }
        static ti() {
          return document.createDocumentFragment();
        }
        static ai() {
          return document.createDocumentFragment();
        }
        static applyBulkCheckboxState(boxes, shouldCheck, clearAll = false) {
          boxes.forEach((box) => {
            if (box.checked !== shouldCheck) {
              box.checked = shouldCheck;
              D({ target: box, isSynthetic: true, silent: true });
            }
          });
          if (clearAll) {
            C.shortcodesToDw = [];
          }
          E.updateEdgeBadge();
        }
        static buildPowerSelectBar() {
          return window.InstaVaultPowerSelect.buildPowerSelectBar((boxes, checked, clearAll) =>
            E.applyBulkCheckboxState(boxes, checked, clearAll),
          );
        }
        static ei() {
          E.updateEdgeBadge();
        }
        static ke() {
          if (E.drawerHideTimer) {
            clearTimeout(E.drawerHideTimer);
            E.drawerHideTimer = null;
          }
          let t = document.querySelector(".mdfi-new-menu-div-base");
          if (t) t.remove();
          E.syncLauncherExpanded(false);
          if (E.missClick_event) {
            document.removeEventListener("click", E.missClick_event);
            E.missClick_event = null;
          }
          if (E.escKey_event) {
            document.removeEventListener("keydown", E.escKey_event);
            E.escKey_event = null;
          }
        }
        static Xe() {
          return `<div class="iv-skel-wrap" role="status" aria-busy="true" aria-label="Loading profile details…">
            <div class="iv-skel iv-skel-sm"></div>
            <div class="iv-skel iv-skel-h9"></div>
            <div class="iv-skel-row">
              <div class="iv-skel iv-skel-h9"></div>
              <div class="iv-skel iv-skel-h9"></div>
            </div>
            <div class="iv-skel iv-skel-h9"></div>
            <div class="iv-skel iv-skel-sm"></div>
          </div>`;
        }
      }
      class T {
        static info = null;
        static async Tt() {
          T.info = null;
          let t = null,
            e = null;
          const route = getCurrentRoute();
          const caps = getCurrentCapabilities(route);
          (caps.isExploreTag || caps.isExploreLocation) &&
            (caps.isExploreTag
              ? ((e = (route.segments && route.segments[2]) || getSearchQuery()),
                e && (t = "tags"))
              : ((e = route.locationId), e && (t = "locations")),
            e &&
              t &&
              ((T.info = await h.qt(t, e).catch(function (t) {
                c.Et(chrome.i18n.getMessage("additionalInfoErr"));
              })),
              T.info && ((T.info.searchId = e), (T.info.type = t))));
        }
        static async di(t) {
          if ((T.info || (await T.Tt()), !getCurrentCapabilities().isExplore))
            return null;
          if (!T.info) return null;
          let e = [];
          if (T.info.infoToDownload && T.info.infoToDownload.length)
            for (let i of T.info.infoToDownload) {
              let n = d.Ft(i),
                r,
                s = t(n[0] || n);
              if (s === FILTER_OK) e = e.concat(n);
              else if (s === FILTER_STOP) break;
            }
          return {
            maxId: (T.info && T.info.maxId) || null,
            nextMediaIds: (T.info && T.info.nextMediaIds) || null,
            pageNum: (T.info && T.info.pageNum) || null,
            postInfoToDownload: e,
          };
        }
        static te() {
          return !(!T.info || !T.info.maxId);
        }
        static ee() {
          return (T.info && T.info.maxId) || null;
        }
        static hi() {
          return (T.info && T.info.searchId) || null;
        }
        static mi() {
          return (T.info && T.info.type) || null;
        }
      }
      async function P(t) {
        ((c.isCancelState = !1), O.de(), await f.Bt());
        let e,
          fromEl = document.querySelector(".mdfi-date-div-base #fromDate"),
          fromDateObj = parseLocalDate(fromEl && fromEl.value),
          i = fromDateObj ? fromDateObj.getTime() : NaN,
          n,
          toEl = document.querySelector(".mdfi-date-div-base #toDate"),
          toDateObj = parseLocalDate(toEl && toEl.value),
          r = toDateObj ? toDateObj.getTime() : NaN,
          s = !1,
          a = null;
        if (!Number.isFinite(i) || !Number.isFinite(r)) {
          return c.Et("Choose both a start and end date.");
        }
        function u(t) {
          let e = null;
          if (
            ((e =
              t.node && t.node.taken_at_timestamp
                ? t.node.taken_at_timestamp
                : t.media_or_ad && t.media_or_ad.taken_at
                  ? t.media_or_ad.taken_at
                  : t.taken_at || t.takenAt || null),
            !e)
          )
            return FILTER_SKIP;
          let n = 1e3 * e,
            a = new Date(i),
            u = new Date(r),
            c = new Date(n);
          return (
            a.setHours(0, 0, 0, 0),
            u.setHours(0, 0, 0, 0),
            c.setHours(0, 0, 0, 0),
            a <= c && u >= c
              ? FILTER_OK
              : (a < c && u < c) || (a > c && u > c)
                ? FILTER_SKIP
                : ((s = !0), FILTER_STOP)
          );
        }
        let h = [],
          m = null;
        if (c.isCancelState) return;
        const caps = getCurrentCapabilities();
        if ((c.Pt(4), caps.isSaved)) {
          const t = await R.di(u);
          if ((t && t.maxId && (a = t.maxId), t && t.postInfoToDownload))
            for (let e of t.postInfoToDownload) {
              let t = await d.Wt(e);
              h = h.concat(t);
            }
        } else if (caps.isExploreTag || caps.isExploreLocation) {
          const t = await T.di(u);
          ((m = {
            hasNextPage: T.te(),
            searchId: T.hi(),
            type: T.mi(),
            maxId: t.maxId,
            pageNum: t.pageNum,
          }),
            (h = t.postInfoToDownload));
        }
        if ((c.Pt(10), !m && caps.isUserRoute)) {
          let t = R.At(),
            e = R.Ot();
          if (c.isCancelState) return;
          (t || (t = await l.At()),
            (m = {
              maxId: a,
              userName: e,
              userId: t,
              hasNextPage: R.pi() ?? !0,
            }));
        }
        (m || (m = { maxId: null, hasNextPage: !0 }), c.Pt(20));
        let p = Math.ceil(Math.abs(r - i) / 864e5) || 1,
          _ = 0,
          w = (_ / p) * 50 + 20;
        for (; !s && m.hasNextPage && !c.isCancelState; ) {
          c.Pt(w);
          let t = await v(u, m);
          if (!1 === t) {
            c.Et(chrome.i18n.getMessage("smthWentWrong"));
            break;
          }
          if (!t.postInfoToDownload.length && h.length) break;
          ((m.hasNextPage = t.hasNextPage),
            (m.maxId = t.maxId),
            (h = h.concat(t.postInfoToDownload)),
            _ < p && (_++, (w = (_ / p) * 50 + 20)));
        }
        if (c.isCancelState) return;
        if (!h || !h.length)
          return void c.Et(chrome.i18n.getMessage("noPostsFromDate"));
        h.sort(compareByTakenAtDesc);
        let b = h[0];
        c.isCancelState ||
          O.he(h)
            .then(function (t) {
              (t && t.complete && O._i(b),
                t && t.notAllDw && c.Et(chrome.i18n.getMessage("notAllDwErr")),
                E.ke());
            })
            .catch(function (t) {
              c.Et(chrome.i18n.getMessage("dwErr"));
            });
      }
      async function I(t) {
        ((c.isCancelState = !1), O.de(), await f.Bt());
        let e = document.querySelector(".mdfi-amount-div-base #fromN"),
          i = document.querySelector(".mdfi-amount-div-base #toN"),
          fromVal = parseInt(e && e.value, 10),
          toVal = parseInt(i && i.value, 10);
        if (!Number.isFinite(fromVal) || !Number.isFinite(toVal) || fromVal < 1 || toVal < fromVal) {
          return c.Et(chrome.i18n.getMessage("smthWentWrong"));
        }
        let n = 0,
          r = toVal - fromVal,
          span = Math.max(1, r + 1),
          s = 0,
          a = 0;
        function u() {
          return (
            a++,
            s > r
              ? FILTER_STOP
              : a >= fromVal && s <= r
                ? (s++, FILTER_OK)
                : a < fromVal && s <= r
                  ? FILTER_SKIP
                  : void 0
          );
        }
        let h = [],
          p = null;
        c.Pt(2);
        let _ = null;
        const caps = getCurrentCapabilities();
        if (caps.isSavedAll) {
          ((_ = await R.di(u)), _ && _.maxId && (n = _.maxId));
          let t = 0;
          if (_ && _.postInfoToDownload)
            for (let e of _.postInfoToDownload) {
              t++;
              let i = (t / span) * 10 + 3;
              c.Pt(i);
              let n = await d.Wt(e);
              h = h.concat(n);
            }
        } else
          caps.isExploreTag || caps.isExploreLocation
            ? ((_ = await T.di(u)),
              (p = {
                hasNextPage: T.te(),
                searchId: T.hi(),
                type: T.mi(),
                maxId: _.maxId,
                pageNum: _.pageNum,
              }),
              (h = _.postInfoToDownload))
            : caps.isReelsAudio &&
              ((_ = await m.Yt(u)),
              (p = { hasNextPage: m.te(), maxId: m.ee(), audioId: m.ie() }),
              (h = _));
        if ((c.Pt(3), !p && caps.isUserRoute)) {
          let t = null,
            e = null;
          (void 0 !== R.At() && (t = R.At()),
            void 0 !== R.Ot() && (e = R.Ot()),
            t || (t = await l.At()),
            (p = {
              maxId: n,
              userName: e,
              userId: t,
              hasNextPage: R.pi() ?? !0,
            }));
        }
        for (
          p || (p = { maxId: null, hasNextPage: !0 });
          s <= r && p.hasNextPage && !c.isCancelState;
        ) {
          let t = (s / span) * 50 + 1 + 3;
          c.Pt(t);
          let e = await v(u, p);
          if (!1 === e) {
            c.Et(chrome.i18n.getMessage("smthWentWrong"));
            break;
          }
          if (!e.postInfoToDownload.length && h.length) break;
          ((p.hasNextPage = e.hasNextPage || !1),
            (p.maxId = e.maxId),
            (h = h.concat(e.postInfoToDownload)));
        }
        if (c.isCancelState) return;
        if (!h || !h.length)
          return void c.Et(chrome.i18n.getMessage("smthWentWrong"));
        h.sort(compareByTakenAtDesc);
        let w = h[0];
        c.isCancelState ||
          O.he(h)
            .then(function (t) {
              (t && t.complete && O._i(w),
                t && t.notAllDw && c.Et(chrome.i18n.getMessage("notAllDwErr")),
                E.ke());
            })
            .catch(function (t) {
              c.Et(chrome.i18n.getMessage("dwErr"));
            });
      }
      async function A() {
        let t = null,
          e = !0,
          i = [];
        for (await f.Bt(); !c.isCancelState || !e; ) {
          let n = await B.se(t);
          if (((t = n.maxId || null), (e = n.hasNextPage || !1), !n || n.err))
            return c.Et(chrome.i18n.getMessage("userSavedNoPostsErr"));
          if (
            (n.feedInfo.forEach(function (t) {
              let e = d.Ft(t);
              i = i.concat(e);
            }),
            !t)
          )
            break;
        }
        return i;
      }
      async function S(t) {
        ((c.isCancelState = !1), O.de());
        let e = [];
        await f.Bt();
        const i = C.ci();
        if (!i) return c.Et(chrome.i18n.getMessage("markOptionDescription"));
        let n = await B.wi();
        for (; C.ci() && !c.isCancelState; ) {
          let t = null,
            r,
            s = ((i - C.ci()) / i) * 50;
          c.Pt(s);
          let o = C.bi();
          C.gi();
          let a = n.find((t) => t.collection_name === o);
          if (!a) continue;
          if (a.collection_id.toString().toLowerCase().includes("all")) {
            c.Pt(s + 7);
            let t = await A();
            ((t = t.map((t) => ({ ...t, collectionName: o }))),
              (e = e.concat(t)));
            continue;
          }
          let u = 0;
          for (; t || u < a.feed_posts_count; ) {
            if (
              ((r = await B.oe(a.collection_id, t)),
              (t = r.maxId || null),
              !r || r.err)
            )
              return c.Et(chrome.i18n.getMessage("userSavedNoPostsErr"));
            if (
              (r.feedInfo.forEach(function (t) {
                u++;
                let i = d.Ft(t);
                ((i = i.map((t) => ({ ...t, collectionName: o }))),
                  (e = e.concat(i)));
              }),
              !t)
            )
              break;
          }
        }
        if (c.isCancelState) return;
        if (!e || !e.length)
          return void c.Et(chrome.i18n.getMessage("smthWentWrong"));
        e.sort(compareByTakenAtDesc);
        let r = e[0];
        c.isCancelState ||
          (O.he(e)
            .then(function (t) {
              (t && t.complete && O._i(r),
                t && t.notAllDw && c.Et(chrome.i18n.getMessage("notAllDwErr")),
                E.ke());
            })
            .catch(function (t) {
              c.Et(chrome.i18n.getMessage("dwErr"));
            }),
          U.ki());
      }
      async function N(t) {
        if (getCurrentCapabilities().isSavedPreview) return S(t);
        if (!C.ci() && E.postShortcode()) return E.downloadCurrentPost();
        (await f.Bt(), (c.isCancelState = !1), O.de());
        let e = [],
          i = !1;
        const n = C.ci();
        if (!n) return c.Et(chrome.i18n.getMessage("markOptionDescription"));
        for (; C.ci() && !c.isCancelState; ) {
          let t = ((n - C.ci()) / n) * 50;
          c.Pt(t);
          let r = C.bi();
          if ((C.gi(), !r)) continue;
          let s = await B.Ht(r);
          s.err ? (i = !0) : ((i = !1), (e = e.concat(s)));
        }
        if (c.isCancelState) return;
        if (i) {
          c.Pt(20);
          let t = await B.yi();
          (c.Pt(50), (e = e.concat(t)));
        }
        if (!e || !e.length)
          return void c.Et(chrome.i18n.getMessage("smthWentWrong"));
        e.sort(compareByTakenAtDesc);
        let r = e[0];
        c.isCancelState ||
          (O.he(e)
            .then(function (t) {
              (t && t.complete && O._i(r),
                t && t.notAllDw && c.Et(chrome.i18n.getMessage("notAllDwErr")),
                E.ke());
            })
            .catch(function (t) {
              c.Et(chrome.i18n.getMessage("dwErr"));
            }),
          U.ki());
      }
      let ivLastClickedCb = null;
      document.addEventListener("click", function (ev) {
        const cb = ev.target && ev.target.classList && ev.target.classList.contains("mdfi-mark-checkbox-base") ? ev.target : null;
        if (!cb) return;
        if (ev.shiftKey && ivLastClickedCb && ivLastClickedCb !== cb) {
          const boxes = Array.from(document.querySelectorAll(".mdfi-mark-checkbox-base")).filter(
            (b) => b.closest(".mdfi-checkbox-container") && b.closest(".mdfi-checkbox-container").style.display !== "none"
          );
          const start = boxes.indexOf(ivLastClickedCb);
          const end = boxes.indexOf(cb);
          if (start !== -1 && end !== -1) {
            const [lo, hi] = start < end ? [start, end] : [end, start];
            const targetState = cb.checked;
            for (let idx = lo; idx <= hi; idx++) {
              if (boxes[idx] !== cb && boxes[idx].checked !== targetState) {
                boxes[idx].checked = targetState;
                D({ target: boxes[idx], isSynthetic: true, silent: true });
              }
            }
            E.updateEdgeBadge();
          }
        }
        ivLastClickedCb = cb;
      }, true);
      function syncTileCheckedState(cb) {
        if (!cb || !cb.closest) return;
        const label = cb.closest(".mdfi-checkbox-container");
        const host = label && label.parentElement;
        if (!host || host.tagName === "ARTICLE" || host.tagName === "BODY") return;
        host.classList.toggle("iv-tile-checked", Boolean(cb.checked));
      }
      function D(t) {
        let e = null;
        const route = getCurrentRoute();
        const caps = getCurrentCapabilities(route);
        if (!route.type || route.type === "unknown") return;
        if (caps.isHomeOrTimeline) e = B.$i(t.target);
        else if (caps.isReelsFeed)
          (t.target.parentElement.hasAttribute("shortcode") &&
            (e = t.target.parentElement.getAttribute("shortcode")),
            e || (e = getReelShortcode(route)));
        else if (caps.isSavedPreview)
          t.target.parentElement.hasAttribute("collection-name") &&
            (e = t.target.parentElement.getAttribute("collection-name"));
        else {
          let i = t.target.parentNode.nextSibling;
          if (i && i.href) {
            e =
              window.InstaVaultDomHelpers &&
              typeof window.InstaVaultDomHelpers.extractShortcodeFromHref === "function"
                ? window.InstaVaultDomHelpers.extractShortcodeFromHref(i.href)
                : (i.href.match(/\/(?:p|reel)\/([^/?#]+)/) || [])[1] || null;
          } else e = B.$i(t.target);
        }
        if ((!e && caps.isPostOrReel && (e = route.shortcode), !e)) return null;
        t.target.checked ? C.xi(e) : C.Ei(e);
        syncTileCheckedState(t.target);
        if (!t.silent) {
          let i = document.querySelector(
            ".mdfi-marked-post-lbl-base#markedPostLbl",
          );
          if (i) i.textContent = C.ci().toString();
          E.updateEdgeBadge(C.ci());
        }
      }
      class U {
        static posts_interval;
        static isCheckboxesHide = !1;
        static findOutermostMediaFrame(media, boundary) {
          if (!media || !boundary) return boundary || null;
          const baseR = media.getBoundingClientRect();
          const baseW = baseR.width;
          const baseH = baseR.height;
          // Climb above carousel <ul> / overflow-x scroll viewports AND out of Instagram's
          // nested <VideoPlayer> z-index:0 wrappers so the checkbox paints above sibling
          // role="group" / role="presentation" overlays instead of being hidden underneath.
          const carouselUl = media.closest && media.closest("ul");
          let node =
            carouselUl && boundary.contains(carouselUl)
              ? carouselUl.parentElement
              : media.parentElement;
          let best = null;
          while (node && node !== boundary) {
            const tag = node.tagName ? node.tagName.toLowerCase() : "";
            let ox = "";
            try { ox = window.getComputedStyle(node).overflowX; } catch (_) {}
            const nr = node.getBoundingClientRect();
            if (
              baseW >= 150 &&
              baseH >= 120 &&
              (nr.width > baseW + 24 || nr.height > baseH + 24)
            ) {
              break;
            }
            if (
              tag !== "a" &&
              tag !== "picture" &&
              tag !== "header" &&
              tag !== "ul" &&
              tag !== "li" &&
              ox !== "auto" &&
              ox !== "scroll" &&
              ((nr.width >= 150 && nr.height >= 120) || baseW < 150)
            ) {
              best = node;
            }
            node = node.parentElement;
          }
          const fallbackStart =
            carouselUl && boundary.contains(carouselUl)
              ? carouselUl.parentElement
              : media.parentElement;
          const target =
            best ||
            (fallbackStart &&
            fallbackStart.tagName &&
            fallbackStart.tagName.toLowerCase() === "a"
              ? fallbackStart.parentElement || boundary
              : fallbackStart || boundary);
          return target && target.closest && target.closest("header")
            ? boundary
            : target;
        }
        static Ti(t, e = null) {
          if (!t || t.querySelector(".mdfi-checkbox-container")) return;
          let s = e || B.$i(t);
          let i = document.createElement("input");
          ((i.type = "checkbox"),
            (i.className = "mdfi-mark-checkbox-base"),
            i.setAttribute("aria-label", s ? `Select post ${s}` : "Select post"),
            i.addEventListener("change", D));
          let n = document.createElement("span");
          n.className = "mdfi-checkbox-checkmark";
          let r = document.createElement("label");
          ((r.className = "mdfi-checkbox-container"),
            r.addEventListener("click", (ev) => ev.stopPropagation()),
            r.appendChild(i),
            r.appendChild(n),
            t.appendChild(r));
          s && C.Pi(s) > -1 && ((i.checked = !0), syncTileCheckedState(i));
        }
        static Ii() {
          function getArticleTarget(article) {
            if (!article) return null;
            if (!article.querySelector('a[href*="/p/"], a[href*="/reel/"]')) return null;
            if (article.querySelector(".mdfi-checkbox-container")) return null;
            const candidates = Array.from(article.querySelectorAll("video, img"));
            let bestMedia = null;
            let bestArea = 0;
            for (const el of candidates) {
              if (el.closest && el.closest("header")) continue;
              const rect = el.getBoundingClientRect();
              if (rect.width >= 150 && rect.height >= 120) {
                const area = rect.width * rect.height;
                if (area > bestArea) {
                  bestArea = area;
                  bestMedia = el;
                }
              }
            }
            if (!bestMedia) {
              bestMedia =
                candidates.find((el) => !el.closest || !el.closest("header")) || null;
            }
            const target = bestMedia
              ? U.findOutermostMediaFrame(bestMedia, article)
              : article.firstElementChild || article;
            try {
              if (window.getComputedStyle(target).position === "static") {
                target.style.position = "relative";
              }
            } catch (_) {
              target.style.position = "relative";
            }
            return target;
          }
          function scanArticles() {
            const articles = document.querySelectorAll("article");
            let foundAny = false;
            for (const article of articles) {
              if (!article.querySelector("img, video")) continue;
              foundAny = true;
              const target = getArticleTarget(article);
              if (target) U.Ti(target);
            }
            return foundAny;
          }
          if (scanArticles()) {
            if (U.posts_interval) {
              clearInterval(U.posts_interval);
              U.posts_interval = null;
            }
            U.posts_interval = setInterval(function () {
              if (U.isCheckboxesHide) return;
              if (!getCurrentCapabilities().isHomeOrTimeline) return;
              scanArticles();
            }, 500);
          } else {
            c.Et(chrome.i18n.getMessage("noPostsForCheckboxErr"));
          }
        }
        static Ai() {
          let t = document.querySelectorAll(
            'a[href*="/p/"] ,a[href*="/reel/"]',
          );
          function e(t) {
            if (!t.parentElement) return;
            if (t.parentElement.querySelector(".mdfi-mark-checkbox-base"))
              return;
            if (
              "img" === t.tagName.toLowerCase() &&
              (t.width < 300 || t.height < 300)
            )
              return;
            if ("a" === t.tagName.toLowerCase()) {
              if (!t.href.match(/\/(?:p|reel)\/[^/?#]+/))
                return;
            }
            let e;
            const route = getCurrentRoute();
            if (
              getCurrentCapabilities(route).isPostOrReel &&
              ((e = route.shortcode), e && t.href && t.href.includes(e))
            )
              return;
            !e &&
              t.href &&
              (e =
                window.InstaVaultDomHelpers &&
                typeof window.InstaVaultDomHelpers.extractShortcodeFromHref === "function"
                  ? window.InstaVaultDomHelpers.extractShortcodeFromHref(t.href)
                  : (t.href.match(/\/(?:p|reel)\/([^/?#]+)/) || [])[1] || null);
            let i = document.createElement("input");
            i.type = "checkbox";
            let n = randomFallbackId().toString();
            ((i.id = "postChkBox" + n),
              (i.className = "mdfi-mark-checkbox-base"),
              i.setAttribute("aria-label", e ? `Select post/reel ${e}` : "Select post"),
              i.addEventListener("change", D));
            let r = document.createElement("span");
            r.className = "mdfi-checkbox-checkmark";
            let s = document.createElement("label");
            if (t.parentElement) {
              try {
                if (window.getComputedStyle(t.parentElement).position === "static") {
                  t.parentElement.style.position = "relative";
                }
              } catch (_) {
                t.parentElement.style.position = "relative";
              }
            }
            (s.setAttribute("for", "postChkBox" + n),
              (s.className = "mdfi-checkbox-container"),
              s.addEventListener("click", (ev) => ev.stopPropagation()),
              s.appendChild(i),
              s.appendChild(r),
              t.parentElement.insertBefore(s, t),
              e && C.Pi(e) > -1 && ((i.checked = !0), syncTileCheckedState(i)));
          }
          function mountActivePostMediaCheckbox() {
            const route = getCurrentRoute();
            if (!getCurrentCapabilities(route).isPostOrReel || !route.shortcode) return;
            const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter((d) => {
              if (
                d.classList.contains("iv-edge-drawer") ||
                d.classList.contains("mdfi-dialog-base") ||
                d.classList.contains("mdfi-settings-menu-base")
              ) {
                return false;
              }
              const r = d.getBoundingClientRect();
              return r.width > 220 && r.height > 200;
            });
            const scope =
              dialogs.length
                ? dialogs[dialogs.length - 1]
                : document.querySelector("main") || document.body;
            if (!scope) return;
            const mediaList = Array.from(scope.querySelectorAll("video, img")).filter((el) => {
              if (el.closest && el.closest("header")) return false;
              const r = el.getBoundingClientRect();
              return r.width >= 200 && r.height >= 200;
            });
            let best = null;
            let bestArea = 0;
            for (const el of mediaList) {
              const r = el.getBoundingClientRect();
              const area = r.width * r.height;
              if (area > bestArea) {
                bestArea = area;
                best = el;
              }
            }
            if (!best) return;
            const frame = U.findOutermostMediaFrame(best, scope);
            if (!frame || frame.querySelector(".mdfi-checkbox-container")) return;
            try {
              if (window.getComputedStyle(frame).position === "static") {
                frame.style.position = "relative";
              }
            } catch (_) {
              frame.style.position = "relative";
            }
            U.Ti(frame, route.shortcode);
          }
          for (let i of t) e(i);
          mountActivePostMediaCheckbox();
          (U.posts_interval &&
            (clearInterval(U.posts_interval), (U.posts_interval = null)),
            (U.posts_interval = setInterval(function () {
              if (U.isCheckboxesHide || document.hidden) return;
              resolvePageRoute(function (t) {
                if (!t) return;
                let i = document.querySelectorAll(
                  'a[href*="/p/"] ,a[href*="/reel/"]',
                );
                if (i && i.length) for (let t of i) e(t);
                mountActivePostMediaCheckbox();
              });
            }, 500)));
          let i = document.querySelectorAll(
            'div[role*="button"] img,div[role*="button"] video',
          );
          if (i && i.length)
            for (let t of i) {
              if (
                "img" === t.tagName.toLowerCase() &&
                (t.width < 200 || t.height < 200)
              )
                continue;
              if (t.querySelector(".mdfi-mark-checkbox-base")) continue;
              const btnWrap = t.closest && t.closest('div[role*="button"]');
              if (!btnWrap || btnWrap.querySelector(".mdfi-mark-checkbox-base"))
                continue;
              const r = getCurrentRoute();
              let e = r.type === "post" || r.type === "reel" ? r.shortcode : null;
              e && U.Ti(t.parentElement.parentElement, e);
            }
        }
        static Si() {
          let t = document.querySelectorAll("video:not([mdfi-check])"),
            e = null;
          for (let i of t)
            if (!i.paused) {
              e = i;
              break;
            }
          if (!e && t.length) {
            const vw = window.innerWidth || 1280;
            const vh = window.innerHeight || 720;
            let bestArea = 0;
            for (const v of t) {
              const r = v.getBoundingClientRect();
              const w = Math.max(0, Math.min(vw, r.right) - Math.max(0, r.left));
              const h = Math.max(0, Math.min(vh, r.bottom) - Math.max(0, r.top));
              const area = w * h;
              if (area > bestArea) {
                bestArea = area;
                e = v;
              }
            }
          }
          if (!e) return !1;
          let s = getReelShortcode();
          let i = document.createElement("input");
          ((i.type = "checkbox"),
            (i.className = "mdfi-mark-checkbox-base"),
            i.setAttribute("aria-label", s ? `Select reel ${s}` : "Select reel"),
            i.addEventListener("change", D));
          let n = document.createElement("span");
          n.className = "mdfi-checkbox-checkmark";
          let r = document.createElement("label");
          ((r.className = "mdfi-checkbox-container"),
            r.addEventListener("click", (ev) => ev.stopPropagation()),
            r.appendChild(i),
            r.appendChild(n));
          const host = U.findOutermostMediaFrame(e, document.body);
          if (host && !host.querySelector(".mdfi-checkbox-container")) {
            try {
              if (window.getComputedStyle(host).position === "static") {
                host.style.position = "relative";
              }
            } catch (_) {
              host.style.position = "relative";
            }
            host.appendChild(r);
          } else if (e.parentElement && !e.parentElement.querySelector(".mdfi-checkbox-container")) {
            try {
              if (window.getComputedStyle(e.parentElement).position === "static") {
                e.parentElement.style.position = "relative";
              }
            } catch (_) {
              e.parentElement.style.position = "relative";
            }
            e.parentElement.appendChild(r);
          }
          return (
            s && r.setAttribute("shortcode", s),
            e.setAttribute("mdfi-check", "true"),
            s && C.Pi(s) > -1 && ((i.checked = !0), syncTileCheckedState(i)),
            !0
          );
        }
        static Ni() {
          return (
            document
              .querySelectorAll(
                'section main [role="navigation"] div[aria-label],section main a[aria-label]',
              )
              .forEach(function (t) {
                if (!t.parentElement) return;
                let e = (t.innerText || "").trim();
                if (!e) return;
                if (
                  t.parentElement.querySelector(".mdfi-checkbox-container[collection-name]")
                ) {
                  return;
                }
                let i = document.createElement("input");
                ((i.type = "checkbox"),
                  (i.className = "mdfi-mark-checkbox-base"),
                  i.setAttribute("aria-label", `Select collection ${e}`),
                  i.addEventListener("change", D));
                let n = document.createElement("span");
                n.className = "mdfi-checkbox-checkmark";
                let r = document.createElement("label");
                ((r.className = "mdfi-checkbox-container"),
                  r.addEventListener("click", (ev) => ev.stopPropagation()),
                  r.appendChild(i),
                  r.appendChild(n),
                  r.setAttribute("collection-name", e));
                try {
                  if (window.getComputedStyle(t.parentElement).position === "static") {
                    t.parentElement.style.position = "relative";
                  }
                } catch (_) {
                  t.parentElement.style.position = "relative";
                }
                t.parentNode.insertBefore(r, t.parentNode.firstElementChild);
                if (C.Pi(e) > -1) {
                  i.checked = !0;
                  syncTileCheckedState(i);
                }
              }),
            !0
          );
        }
        static Ve() {
          let t = document.querySelectorAll(".mdfi-checkbox-container");
          (t.forEach(function (t) {
            t.style.display = "none";
          }),
            document.querySelectorAll(".iv-tile-checked").forEach(function (el) {
              el.classList.remove("iv-tile-checked");
            }),
            t && t.length && (U.isCheckboxesHide = !0));
        }
        static Je() {
          (document
            .querySelectorAll(".mdfi-checkbox-container")
            .forEach(function (t) {
              t.style.display = "inline-flex";
              const cb = t.querySelector(".mdfi-mark-checkbox-base");
              if (cb) syncTileCheckedState(cb);
            }),
            (U.isCheckboxesHide = !1));
        }
        static ki() {
          ivLastClickedCb = null;
          ((C.shortcodesToDw = []),
            document
              .querySelectorAll(".mdfi-checkbox-container")
              .forEach(function (t) {
                t.remove();
              }),
            document
              .querySelectorAll(".iv-tile-checked")
              .forEach(function (t) {
                t.classList.remove("iv-tile-checked");
              }),
            document
              .querySelectorAll("video[mdfi-check]")
              .forEach(function (t) {
                t.removeAttribute("mdfi-check");
              }),
            (U.isCheckboxesHide = !1),
            U.posts_interval &&
              (clearInterval(U.posts_interval), (U.posts_interval = null)),
            E.updateEdgeBadge(0));
        }
      }
      class C {
        static shortcodesToDw = [];
        static Di(t, e, i) {
          function n() {
            (s && clearTimeout(s),
              (s = null),
              r && clearInterval(r),
              (r = null));
          }
          getCurrentCapabilities().isReelsFeed || chrome.runtime.onMessage.removeListener(C.Di);
          let r = null,
            s = null;
          return (
            "reelFeedScroll" === t.message &&
              (n(),
              (r = setInterval(function () {
                U.Si() && n();
              }, 100)),
              setTimeout(function () {
                n();
              }, 3e3)),
            !0
          );
        }
        static Tt() {
          (chrome.runtime.onMessage.removeListener(C.Di),
            (C.shortcodesToDw = []),
            (U.isCheckboxesHide = !1),
            (() => {
              const caps = getCurrentCapabilities();
              caps.isHomeOrTimeline
                ? U.Ii()
                : caps.isReelsAudio
                  ? U.Ai()
                  : caps.isReelsFeed
                    ? (U.Si(), chrome.runtime.onMessage.addListener(C.Di))
                    : caps.isSavedPreview
                      ? U.Ni()
                      : U.Ai();
            })());
        }
        static xi(t) {
          if (t && !C.shortcodesToDw.includes(t)) {
            C.shortcodesToDw.push(t);
          }
        }
        static Ei(t) {
          const e = C.shortcodesToDw.indexOf(t);
          return e > -1 && (C.shortcodesToDw.splice(e, 1), !0);
        }
        static gi() {
          C.shortcodesToDw.splice(0, 1);
        }
        static bi() {
          return C.shortcodesToDw[0];
        }
        static ci() {
          return C.shortcodesToDw.length;
        }
        static Pi(t) {
          return C.shortcodesToDw.indexOf(t);
        }
      }
      class B {
        static Ui() {
          return Promise.resolve({});
        }
        static wi(t) {
          return new Promise(function (t, e) {
            chrome.runtime.sendMessage(
              { title: "get_user_saved_collection_base_info" },
              function (i) {
                if (!i || (i && i.err)) return e();
                t(i);
              },
            );
          });
        }
        static ne(t, e, i) {
          return new Promise(function (n, r) {
            chrome.runtime.sendMessage(
              { title: "get_user_posts_alt", userName: e, endCursor: i },
              function (s) {
                return !s || (s && s.err)
                  ? r()
                  : s.tryUserPost
                    ? n(B.Ci(t, e, i))
                    : void n(s);
              },
            );
          });
        }
        static Ci(t, e, i) {
          return new Promise(function (n, r) {
            chrome.runtime.sendMessage(
              { title: "get_user_posts", userId: t, userName: e, endCursor: i },
              function (t) {
                if (!t || (t && t.err)) return r();
                n(t);
              },
            );
          });
        }
        static re(t, e) {
          return new Promise(function (i, n) {
            chrome.runtime.sendMessage(
              { title: "get_user_saved_posts", userId: t, endCursor: e },
              function (t) {
                if (!t || (t && t.err)) return i({ err: !0 });
                i(t);
              },
            );
          });
        }
        static oe(t, e) {
          return new Promise(function (i, n) {
            chrome.runtime.sendMessage(
              {
                title: "get_user_saved_collection_posts",
                collectionId: t,
                endCursor: e,
              },
              function (t) {
                if (!t || (t && t.err)) return i({ err: !0 });
                i(t);
              },
            );
          });
        }
        static se(t) {
          return new Promise(function (e, i) {
            chrome.runtime.sendMessage(
              { title: "get_user_saved_posts_alt", endCursor: t },
              function (t) {
                if (!t || (t && t.err)) return i();
                e(t);
              },
            );
          });
        }
        static ae(t, e) {
          return new Promise(function (i, n) {
            chrome.runtime.sendMessage(
              { title: "get_user_tag_posts", userId: t, maxId: e },
              function (t) {
                if (!t || (t && t.err)) return n();
                i(t);
              },
            );
          });
        }
        static ue(t, e = null) {
          return new Promise(function (i, n) {
            chrome.runtime.sendMessage(
              { title: "get_reels_posts", userId: t, maxId: e },
              function (t) {
                if (!t || (t && t.err)) return n();
                i(t);
              },
            );
          });
        }
        static Xt(t, e = null) {
          return new Promise(function (i, n) {
            chrome.runtime.sendMessage(
              { title: "get_reels_audio", audioId: t, maxId: e },
              function (t) {
                if (!t || (t && t.err)) return n();
                i(t);
              },
            );
          });
        }
        static $i(t) {
          let e = t.closest("article");
          e || (e = t.parentElement);
          if (!e) return null;
          let i = e.querySelector('a[href*="/p/"], a[href*="/reel/"]');
          if (!i) return null;
          let n = null;
          if (!i.href) {
            n = getReelShortcode();
          } else if (
            window.InstaVaultDomHelpers &&
            typeof window.InstaVaultDomHelpers.extractShortcodeFromHref === "function"
          ) {
            n = window.InstaVaultDomHelpers.extractShortcodeFromHref(i.href);
          } else {
            const match = i.href.match(/\/(?:p|reel)\/([^/?#]+)/);
            n = (match && match[1]) || null;
          }
          return n || null;
        }
        static jt(t) {
          return new Promise(function (e, i) {
            chrome.runtime.sendMessage(
              { title: "get_post_info", postId: t },
              function (t) {
                if (!t || (t && t.err)) return i();
                e(t);
              },
            );
          });
        }
        static Ht(t) {
          return new Promise(function (e, i) {
            let n = shortcodeToPk(t);
            chrome.runtime.sendMessage(
              {
                title: "get_media_from_post",
                pk: n,
                userName: R.Ot(),
                collectionName: R.Lt(),
                pageType: getCurrentRoute().type || null,
                toDwThumb: f.Ut,
              },
              function (t) {
                if (!t || (t && t.err)) return e({ err: !0 });
                e(t);
              },
            );
          });
        }
        static yi() {
          return new Promise(async function (t, e) {
            let i = [],
              n = null;
            function r(t) {
              return (
                !(!t.media_or_ad || !t.media_or_ad.code) &&
                C.Ei(t.media_or_ad.code)
              );
            }
            const caps = getCurrentCapabilities();
            if (caps.isSavedAll) {
              let t = await R.di(r);
              if ((t && t.maxId && (n = t.maxId), t && t.postInfoToDownload))
                for (let e of t.postInfoToDownload) {
                  let t = await d.Wt(e);
                  i = i.concat(t);
                }
            }
            let s = null;
            void 0 !== R.At() && (s = R.At());
            let a = null;
            (void 0 !== R.Ot() && (a = R.Ot()),
              caps.isUserRoute && !s && (s = await l.At()));
            let u = R.pi() ?? !0;
            const f = C.ci();
            for (; C.ci() && u; ) {
              let t = (i.length / f) * 50;
              c.Pt(t);
              let e = await v(r, n, a, s);
              if (!e) {
                c.Et(chrome.i18n.getMessage("smthWentWrong"));
                break;
              }
              ((u = e.hasNextPage),
                (n = e.maxId),
                (i = i.concat(e.postInfoToDownload)));
            }
            t(i);
          });
        }
      }
      class R {
        static info = {};
        static async Tt() {
          R.info = {};
          const route = getCurrentRoute();
          const caps = getCurrentCapabilities(route);
          if (caps.isSavedAll) {
            let t = await l.At();
            t &&
              (R.info = await B.Ui(t).catch(function () {
                c.Et(chrome.i18n.getMessage("additionalInfoErr"));
              }));
          } else if (caps.isUserRoute) {
            let t = getRouteUsername(route);
            (t &&
              (R.info = await l.St(t).catch(function () {
                c.Et(chrome.i18n.getMessage("additionalInfoErr"));
              })),
              caps.isSavedCollection &&
                (R.info || (R.info = {}),
                (R.info.collectionInfo = await B.wi().catch(function () {
                  c.Et(chrome.i18n.getMessage("additionalInfoErr"));
                }))));
          }
        }
        static async di(t) {
          R.info || (await R.Tt());
          let e = "",
            i = [];
          if (!getCurrentCapabilities().isUserRoute) return null;
          if (!R.info) return null;
          if (
            (R.info.maxId && R.info.hasNextPage && (e = R.info.maxId),
            R.info.endCursor && R.info.hasNextPage && (e = R.info.endCursor),
            R.info && R.info.postsFeedInfo)
          )
            for (let e of R.info.postsFeedInfo) {
              let n = t(e);
              if (n === FILTER_OK) i.push(e);
              else if (n === FILTER_STOP) break;
            }
          return { maxId: e, postInfoToDownload: i };
        }
        static Ye() {
          const route = getCurrentRoute();
          if (
            getCurrentCapabilities(route).isSavedCollection &&
            R.info &&
            Array.isArray(R.info.collectionInfo)
          )
            for (let t of R.info.collectionInfo)
              if (t.collection_id == getCollectionId(route)) return t.feed_posts_count;
          return (R.info && R.info.postsAmount) || null;
        }
        static pi() {
          return (R.info && R.info.hasNextPage) || null;
        }
        static At() {
          return (R.info && R.info.userId) || null;
        }
        static Ot() {
          return (R.info && R.info.userName) || null;
        }
        static Lt() {
          if (!R.info || !R.info.collectionInfo) return null;
          let t = getCollectionId();
          if (!t) return null;
          for (let e of R.info.collectionInfo)
            if (e.collection_id == t) return e.collection_name;
          return null;
        }
      }
      class F {
        Fi;
        Oi;
        constructor() {
          ((this.Fi = null), (this.Oi = {}));
        }
        async Tt() {
          let t = this,
            e = await f.Ct();
          t.Fi = (e && e.fileNamePattern) || f.Dt.fileNamePattern;
        }
        Li(t) {
          const e = /[\x00-\x1F.]+/g,
            i = 255;
          return (
            (t = t.replace(e, "_")).length > i && (t = t.slice(0, 245) + "..."),
            t
          );
        }
        Mi(t, e) {
          this.Oi || (this.Oi = {});
          let i = $.We(this.Fi),
            n = this.Wi(t, i);
          (e.includes("saved") &&
            t.collectionName &&
            (n = `${t.collectionName}/${n}`),
            (n = this.Li(n)),
            null !== t.index &&
              void 0 !== t.index &&
              (n += `${f.Nt}${t.index}`));
          let r = `${n}.${t.fileExt}`;
          if (void 0 !== this.Oi[r]) {
            let e;
            r = `${n}${++this.Oi[r]}.${t.fileExt}`;
          } else this.Oi[r] = 0;
          return r;
        }
        Wi(t, e) {
          return e
            .map((e) =>
              "field" === e.type
                ? t[e.value] || ""
                : "static" === e.type
                  ? e.value
                  : void 0,
            )
            .join("");
        }
      }
      class O {
        static downloadingFlag;
        static _i(t) {
          const route = getCurrentRoute();
          if (!(t && t.userName && t.takenAt && getCurrentCapabilities(route).isUserRoute))
            return;
          let e = t.userName + "_" + route.type;
          chrome.storage.local.get("inputDate", function (i) {
            let n = (i && i.inputDate) || {};
            n[e] > t.takenAt ||
              ((n[e] = t.takenAt), chrome.storage.local.set({ inputDate: n }));
          });
        }
        static Zi() {
          return (
            void 0 === O.downloadingFlag && (O.downloadingFlag = !1),
            O.downloadingFlag
          );
        }
        static de() {
          O.downloadingFlag = !0;
        }
        static he(t) {
          return new Promise(async function (i) {
            let r = new F();
            await r.Tt();
            let w = getCurrentRoute().type || "";
            const res = await window.InstaVaultClient.dispatchBatch(t, {
              buildFilename: (item) => r.Mi(item, w),
              isCancelled: () => c.isCancelState,
              onProgress: (pct) => c.Pt(pct),
            });
            O.downloadingFlag = !1;
            if (res.cancelled) return i();
            if (!res.notAllDw) c.Pt(100);
            i({ complete: !0, notAllDw: res.notAllDw });
          });
        }
      }
      const Z = 767;
      function G(t = !1) {
        E.si(null, t);
      }
      function H() {
        E.Ke();
        E.ii();
        E.syncLauncherTuckedState();
        const route = getCurrentRoute();
        if (route.type === "highlight") {
          E.removePostBar();
          G(!0);
        } else if (route.type === "story") {
          E.removePostBar();
          G(!1);
        } else {
          E.removeStoryBar();
          const shortcode = E.postShortcode();
          if (shortcode) E.siPost(shortcode);
          else E.removePostBar();
        }
        resolvePageRoute(function (resolved) {
          if (resolved && resolved.type === "story") {
            G(!1);
          } else if (resolved && resolved.type === "highlight") {
            G(!0);
          } else {
            const drawer = document.querySelector(".iv-edge-drawer.iv-open");
            const activeTab = drawer && drawer.querySelector(".iv-seg-tab.active");
            if (!(activeTab && activeTab.dataset.mode === "mark")) {
              U.Ve();
            }
          }
        });
      }
      function K() {
        if (window.InstaVaultClient) window.InstaVaultClient.startKeepAlive(5);
      }
      function J() {
        const initRoute = getCurrentRoute();
        let lastPageName = (initRoute.segments && initRoute.segments[0]) || null;
        function navKeyOf(href) {
          try {
            const u = new URL(href);
            u.searchParams.delete("img_index");
            u.hash = "";
            return u.toString();
          } catch (_) {
            return String(href || "").split("#")[0];
          }
        }
        let lastNavKey = navKeyOf(location.href);
        let resizeTimer = null;
        const postRouteNames = ["p", "reel"];
        E.Ke();
        (K(),
          H(),
          window.addEventListener(
            "resize",
            function (t) {
              if (resizeTimer || !(t && t.target && t.target.outerWidth > Z)) return;
              resizeTimer = setTimeout(() => {
                resizeTimer = null;
                H();
              }, 200);
            },
            !0,
          ));

        function handleNavigation(pageName) {
          const currentKey = navKeyOf(location.href);
          if (currentKey === lastNavKey) return;
          lastNavKey = currentKey;
          const resolvedPage =
            pageName !== undefined
              ? pageName
              : (getCurrentRoute().segments && getCurrentRoute().segments[0]) || null;
          const isPostModalRoute =
            resolvedPage !== null && postRouteNames.includes(resolvedPage);
          const sameContext =
            isPostModalRoute || resolvedPage === lastPageName;
          if (!sameContext) {
            U.ki();
            E.ke();
            x.ke();
          }
          if (!isPostModalRoute) {
            lastPageName = resolvedPage;
          }
          H();
          const openDrawer = document.querySelector(".iv-edge-drawer.iv-open");
          if (openDrawer) {
            if (typeof openDrawer._syncRouteContext === "function") {
              const navTotal = getCurrentCapabilities().isSaved
                ? null
                : R.Ye() || m.Qt() || null;
              openDrawer._syncRouteContext(navTotal);
            } else {
              const curRoute = getCurrentRoute();
              const curCaps = getCurrentCapabilities(curRoute);
              const pill = openDrawer.querySelector(".iv-route-pill");
              if (pill) pill.textContent = E.computeRouteLabel(curRoute, curCaps);
              E.updateEdgeBadge();
            }
          }
        }

        chrome.runtime.onMessage.addListener(function (i, n, r) {
          if ("url" === i.message) {
            handleNavigation(i.pageName);
            r(!0);
            return !0;
          }
          if ("isDownload" === i.message) {
            r({ isDownload: O.Zi() });
            return !0;
          }
          return !0;
        });

        const onPopState = () => handleNavigation(undefined);
        const onPollNav = () => {
          if (document.hidden) return;
          handleNavigation(undefined);
        };
        window.addEventListener("popstate", onPopState);
        setInterval(onPollNav, 800);
        window.addEventListener("beforeunload", () => {
          O.downloadingFlag = !1;
        });
      }
      J();
})();
