(function () {
  const cfg = window.AI_OFFICE_CONFIG || {};
  const TOKEN_KEY = "ai_office_session_token";
  const EMAIL_KEY = "ai_office_user_email";
  const MODE_KEY = "ai_office_meeting_mode";
  const TURNS_KEY = "ai_office_meeting_turns";
  const HIDE_BEFORE_KEY = "ai_office_hide_before";

  let feedTimer = null;
  let briefTimer = null;

  const els = {
    loginGate: document.getElementById("login-gate"),
    loginError: document.getElementById("login-error"),
    googleBtnWrap: document.getElementById("google-btn-wrap"),
    appShell: document.getElementById("app-shell"),
    userEmailLabel: document.getElementById("user-email-label"),
    logoutBtn: document.getElementById("logout-btn"),
    syncNowBtn: document.getElementById("sync-now-btn"),
    tabBtns: document.querySelectorAll(".tab-btn"),
    tabRoom: document.getElementById("tab-room"),
    tabBrief: document.getElementById("tab-brief"),
    roomStatus: document.getElementById("room-status"),
    chatFeed: document.getElementById("chat-feed"),
    hideOldBtn: document.getElementById("hide-old-btn"),
    restoreAllBtn: document.getElementById("restore-all-btn"),
    modeSingleBtn: document.getElementById("mode-single-btn"),
    modeMeetingBtn: document.getElementById("mode-meeting-btn"),
    turnPills: document.getElementById("turn-pills"),
    turnPillBtns: document.querySelectorAll(".turn-pill"),
    modeHint: document.getElementById("mode-hint"),
    roomInput: document.getElementById("room-input"),
    roomSendBtn: document.getElementById("room-send-btn"),
    briefInput: document.getElementById("brief-input"),
    briefSendBtn: document.getElementById("brief-send-btn"),
    briefStatus: document.getElementById("brief-status"),
    briefList: document.getElementById("brief-list")
  };

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || "";
  }

  function logout(msg) {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(EMAIL_KEY);
    if (feedTimer) clearInterval(feedTimer);
    if (briefTimer) clearInterval(briefTimer);
    els.appShell.classList.add("hidden");
    els.loginGate.classList.remove("hidden");
    if (msg) {
      els.loginError.textContent = msg;
      els.loginError.classList.remove("hidden");
    }
  }

  async function api(path, options = {}) {
    const token = getToken();
    const headers = Object.assign(
      { "Content-Type": "application/json" },
      options.headers || {},
      token ? { Authorization: `Bearer ${token}` } : {}
    );
    const res = await fetch(cfg.RELAY_URL.replace(/\/$/, "") + path, {
      ...options,
      headers
    });
    if (res.status === 401) {
      logout("세션이 만료되었습니다. 다시 로그인해 주세요.");
      throw new Error("Unauthorized");
    }
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(txt || `HTTP ${res.status}`);
    }
    return res.json();
  }

  function stripMeetingHeader(text) {
    return (text || "").replace(/^\[자동 회의\s+\d+\/\d+\]\s*/i, "");
  }

  function getMeetingMode() {
    return sessionStorage.getItem(MODE_KEY) === "meeting";
  }

  function getMeetingTurns() {
    const n = Number(sessionStorage.getItem(TURNS_KEY) || "4");
    return [4, 6, 8].includes(n) ? n : 4;
  }

  function syncComposerUI() {
    const isMeeting = getMeetingMode();
    const turns = getMeetingTurns();
    els.modeSingleBtn.classList.toggle("active", !isMeeting);
    els.modeMeetingBtn.classList.toggle("active", isMeeting);
    els.turnPills.classList.toggle("hidden", !isMeeting);
    els.turnPillBtns.forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.turns) === turns);
    });
    if (isMeeting) {
      els.modeHint.textContent = `뮤즈 ↔ 피클 AI가 번갈아 ${turns}턴 자동 회의를 진행합니다.`;
      els.roomInput.placeholder = `${turns}턴 자동 회의 주제를 입력하세요`;
    } else {
      els.modeHint.textContent = "메타 뮤즈에게 1회 질문을 보냅니다.";
      els.roomInput.placeholder = "메타 뮤즈에게 보낼 질문을 입력하세요";
    }
  }

  function renderFeed(items) {
    const hideBefore = sessionStorage.getItem(HIDE_BEFORE_KEY) || "";
    const visible = hideBefore ? items.filter((it) => (it.created_at || "") > hideBefore) : items;
    els.restoreAllBtn.classList.toggle("hidden", !hideBefore);
    els.chatFeed.innerHTML = "";

    let hasPending = false;
    visible.forEach((it) => {
      if (it.status === "pending") hasPending = true;
      const isMeeting = Number(it.max_turns || 1) >= 2;
      const turn = Number(it.turn_index || 1);
      const maxTurns = Number(it.max_turns || 1);

      if (isMeeting && turn >= 2) {
        const relay = document.createElement("div");
        relay.className = "relay-pill";
        const who = it.source === "pickle" ? "피클 AI" : "메타 뮤즈";
        relay.textContent = `🤝 회의 ${turn}/${maxTurns} · ${who}에게 전달 중`;
        els.chatFeed.appendChild(relay);
      } else {
        const row = document.createElement("div");
        row.className = "msg-row me";
        row.innerHTML = `
          <div class="avatar me">나</div>
          <div class="msg-body">
            <div class="sender-name">
              <span>소연</span>
              ${isMeeting ? `<span class="turn-badge">회의 ${turn}/${maxTurns}</span>` : ""}
            </div>
            <div class="bubble me"></div>
          </div>
        `;
        const content = isMeeting ? (it.topic || stripMeetingHeader(it.message)) : it.message;
        row.querySelector(".bubble").textContent = content;
        els.chatFeed.appendChild(row);
      }

      if (it.status === "done" && it.reply) {
        const isPickle = it.source === "pickle";
        const roleClass = isPickle ? "pickle" : "muse";
        const roleLabel = isPickle ? "피클 AI" : "메타 뮤즈";
        const avatarChar = isPickle ? "ㅋ" : "M";
        const rRow = document.createElement("div");
        rRow.className = "msg-row";
        rRow.innerHTML = `
          <div class="avatar ${roleClass}">${avatarChar}</div>
          <div class="msg-body">
            <div class="sender-name">
              <span>${roleLabel}</span>
              ${isMeeting ? `<span class="turn-badge">회의 ${turn}/${maxTurns}</span>` : ""}
            </div>
            <div class="bubble ${roleClass}"></div>
          </div>
        `;
        rRow.querySelector(".bubble").textContent = it.reply;
        els.chatFeed.appendChild(rRow);
      }
    });

    els.roomStatus.textContent = hasPending ? "다음 답변을 기다려요" : `동기화 완료 (${visible.length}건)`;
    els.chatFeed.scrollTop = els.chatFeed.scrollHeight;
  }

  async function refreshFeed() {
    try {
      const data = await api("/api/agent-chat/feed");
      renderFeed(data.items || []);
    } catch (e) {
      if (e.message !== "Unauthorized") {
        els.roomStatus.textContent = "피드 조회 실패";
      }
    }
  }

  async function refreshBriefReplies() {
    try {
      const data = await api("/api/muse-chat/replies");
      const items = (data.items || []).filter((it) => Number(it.max_turns || 1) === 1);
      els.briefList.innerHTML = "";
      const unacked = [];
      items.slice(-20).reverse().forEach((it) => {
        if (!it.acked) unacked.push(it.id);
        const card = document.createElement("div");
        card.className = "brief-item";
        const who = it.source === "pickle" ? "피클 AI" : "메타 뮤즈";
        card.innerHTML = `
          <div class="brief-item-head"><span>${who}</span><span>${(it.replied_at || "").slice(11, 19)}</span></div>
          <div class="brief-item-q"></div>
          <div class="brief-item-a"></div>
        `;
        card.querySelector(".brief-item-q").textContent = it.message;
        card.querySelector(".brief-item-a").textContent = it.reply || "";
        els.briefList.appendChild(card);
      });
      if (unacked.length > 0) {
        await api("/api/muse-chat/ack", {
          method: "POST",
          body: JSON.stringify({ ids: unacked })
        });
      }
    } catch (_) {}
  }

  function enterApp(email) {
    els.userEmailLabel.textContent = email;
    els.loginGate.classList.add("hidden");
    els.appShell.classList.remove("hidden");
    syncComposerUI();
    refreshFeed();
    refreshBriefReplies();
    feedTimer = setInterval(refreshFeed, 28000);
    briefTimer = setInterval(refreshBriefReplies, 25000);
  }

  async function handleGoogleCredential(response) {
    try {
      els.loginError.classList.add("hidden");
      const res = await fetch(cfg.RELAY_URL.replace(/\/$/, "") + "/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_token: response.credential })
      });
      if (!res.ok) {
        throw new Error("허용되지 않은 계정이거나 로그인에 실패했어요.");
      }
      const data = await res.json();
      sessionStorage.setItem(TOKEN_KEY, data.token);
      sessionStorage.setItem(EMAIL_KEY, data.email);
      enterApp(data.email);
    } catch (err) {
      els.loginError.textContent = err.message;
      els.loginError.classList.remove("hidden");
    }
  }

  function initGoogle() {
    if (!window.google || !window.google.accounts) {
      setTimeout(initGoogle, 200);
      return;
    }
    window.google.accounts.id.initialize({
      client_id: cfg.GOOGLE_CLIENT_ID,
      callback: handleGoogleCredential
    });
    window.google.accounts.id.renderButton(els.googleBtnWrap, {
      theme: "outline",
      size: "large",
      width: 260
    });
  }

  els.tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      els.tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
      els.tabRoom.classList.toggle("active", target === "room");
      els.tabBrief.classList.toggle("active", target === "brief");
    });
  });

  els.modeSingleBtn.addEventListener("click", () => {
    sessionStorage.setItem(MODE_KEY, "single");
    syncComposerUI();
  });

  els.modeMeetingBtn.addEventListener("click", () => {
    sessionStorage.setItem(MODE_KEY, "meeting");
    syncComposerUI();
  });

  els.turnPillBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      sessionStorage.setItem(TURNS_KEY, btn.dataset.turns);
      syncComposerUI();
    });
  });

  els.hideOldBtn.addEventListener("click", () => {
    sessionStorage.setItem(HIDE_BEFORE_KEY, new Date().toISOString());
    refreshFeed();
  });

  els.restoreAllBtn.addEventListener("click", () => {
    sessionStorage.removeItem(HIDE_BEFORE_KEY);
    refreshFeed();
  });

  els.roomSendBtn.addEventListener("click", async () => {
    const message = els.roomInput.value.trim();
    if (!message) return;
    const isMeeting = getMeetingMode();
    const meeting_turns = isMeeting ? getMeetingTurns() : 1;
    els.roomSendBtn.disabled = true;
    try {
      await api("/api/muse-chat/send", {
        method: "POST",
        body: JSON.stringify({
          message,
          source: isMeeting ? "agent-room" : "web",
          meeting_turns
        })
      });
      els.roomInput.value = "";
      await refreshFeed();
    } catch (e) {
      els.roomStatus.textContent = "전송 실패: " + e.message;
    } finally {
      els.roomSendBtn.disabled = false;
    }
  });

  els.briefSendBtn.addEventListener("click", async () => {
    const message = els.briefInput.value.trim();
    if (!message) return;
    const targetEl = document.querySelector('input[name="brief-target"]:checked');
    const source = targetEl ? targetEl.value : "web";
    els.briefSendBtn.disabled = true;
    try {
      await api("/api/muse-chat/send", {
        method: "POST",
        body: JSON.stringify({ message, source, meeting_turns: 1 })
      });
      els.briefInput.value = "";
      els.briefStatus.textContent = "지시 전송 완료! 답변 대기 중";
    } catch (e) {
      els.briefStatus.textContent = "전송 실패: " + e.message;
    } finally {
      els.briefSendBtn.disabled = false;
    }
  });

  els.syncNowBtn.addEventListener("click", () => {
    refreshFeed();
    refreshBriefReplies();
  });

  els.logoutBtn.addEventListener("click", () => logout());

  const existingToken = getToken();
  const existingEmail = sessionStorage.getItem(EMAIL_KEY);
  if (existingToken && existingEmail) {
    enterApp(existingEmail);
  } else {
    initGoogle();
  }
})();
