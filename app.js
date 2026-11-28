(function () {
  "use strict";

  const core = window.Game24Core;
  if (!core) {
    console.error("Game24Core 未加载，游戏无法启动。");
    return;
  }

  const SUITS = [
    { symbol: "♠", name: "黑桃", color: "black" },
    { symbol: "♥", name: "红桃", color: "red" },
    { symbol: "♦", name: "方块", color: "red" },
    { symbol: "♣", name: "梅花", color: "black" },
  ];
  const TILTS = [-1.15, 0.75, -0.6, 1.05];
  const BEST_KEY = "game24.best.v1";
  const ROUND_DELAY = 1550;

  const elements = {
    cards: document.getElementById("cards"),
    form: document.getElementById("answer-form"),
    input: document.getElementById("expression"),
    inputWrap: document.getElementById("input-wrap"),
    clear: document.getElementById("clear-button"),
    submit: document.getElementById("submit-button"),
    submitLabel: document.querySelector("#submit-button span"),
    newRound: document.getElementById("new-round"),
    feedback: document.getElementById("feedback"),
    feedbackTitle: document.getElementById("feedback-title"),
    feedbackText: document.getElementById("feedback-text"),
    score: document.getElementById("score"),
    streak: document.getElementById("streak"),
    best: document.getElementById("best"),
    roundLabel: document.getElementById("round-label"),
  };

  const state = {
    score: 0,
    streak: 0,
    best: loadBest(),
    round: 1,
    cards: [],
    locked: false,
    hasInteracted: false,
    nextTimer: null,
    lastPuzzleKey: "",
  };

  function loadBest() {
    try {
      const saved = Number(window.localStorage.getItem(BEST_KEY));
      return Number.isFinite(saved) && saved > 0 ? Math.floor(saved) : 0;
    } catch (error) {
      return 0;
    }
  }

  function saveBest() {
    try {
      window.localStorage.setItem(BEST_KEY, String(state.best));
    } catch (error) {
      /* Storage can be unavailable in private or file contexts. */
    }
  }

  function popElement(element) {
    element.classList.remove("is-popping");
    void element.offsetWidth;
    element.classList.add("is-popping");
  }

  function updateStats(options) {
    const settings = options || {};

    elements.score.textContent = String(state.score);
    elements.streak.textContent = String(state.streak);
    elements.best.textContent = String(state.best);

    if (settings.popScore) popElement(elements.score);
    if (settings.popStreak) popElement(elements.streak);
    if (settings.popBest) popElement(elements.best);
  }

  function makeSpan(className, text) {
    const span = document.createElement("span");
    span.className = className;
    span.textContent = text;
    span.setAttribute("aria-hidden", "true");
    return span;
  }

  function renderCards() {
    elements.cards.innerHTML = "";
    elements.cards.classList.remove("is-success");

    state.cards.forEach(function (value, index) {
      const suit = SUITS[Math.floor(Math.random() * SUITS.length)];
      const card = document.createElement("button");
      card.type = "button";
      card.className = "card is-" + suit.color;
      card.dataset.value = String(value);
      card.style.setProperty("--tilt", TILTS[index] + "deg");
      card.style.setProperty("--card-index", String(index));
      card.setAttribute(
        "aria-label",
        "第 " + (index + 1) + " 张牌：" + value + "，" + suit.name +
          "。点击填入算式"
      );

      const topCorner = document.createElement("span");
      topCorner.className = "card-corner card-corner--top";
      topCorner.append(
        makeSpan("corner-rank", String(value)),
        makeSpan("corner-suit", suit.symbol)
      );

      const center = document.createElement("span");
      center.className = "card-center";
      center.append(
        makeSpan("card-center-rank", String(value)),
        makeSpan("card-center-suit", suit.symbol)
      );

      const bottomCorner = document.createElement("span");
      bottomCorner.className = "card-corner card-corner--bottom";
      bottomCorner.append(
        makeSpan("corner-rank", String(value)),
        makeSpan("corner-suit", suit.symbol)
      );

      card.append(topCorner, center, bottomCorner);
      card.addEventListener("click", function () {
        if (state.locked) return;
        state.hasInteracted = true;
        insertCardValue(value);
      });

      elements.cards.appendChild(card);
    });
  }

  function insertCardValue(value) {
    const input = elements.input;
    const start = typeof input.selectionStart === "number"
      ? input.selectionStart
      : input.value.length;
    const end = typeof input.selectionEnd === "number"
      ? input.selectionEnd
      : start;
    const before = input.value.slice(0, start);
    const after = input.value.slice(end);

    let insert = String(value);
    if (before && /[0-9)]/.test(before.slice(-1))) {
      insert = " " + insert;
    }
    if (after && /^[0-9(]/.test(after)) {
      insert += " ";
    }

    input.value = before + insert + after;
    const cursor = start + insert.length;
    input.focus({ preventScroll: true });
    input.setSelectionRange(cursor, cursor);
  }

  function makeFreshPuzzle() {
    let values = core.makePuzzle();
    let key = values.slice().sort(function (a, b) {
      return a - b;
    }).join("-");
    let attempts = 0;

    while (key === state.lastPuzzleKey && attempts < 6) {
      values = core.makePuzzle();
      key = values.slice().sort(function (a, b) {
        return a - b;
      }).join("-");
      attempts += 1;
    }

    state.lastPuzzleKey = key;
    return values;
  }

  function hideFeedback() {
    elements.feedback.hidden = true;
    elements.feedback.removeAttribute("data-kind");
    elements.feedbackTitle.textContent = "";
    elements.feedbackText.textContent = "";
  }

  function showFeedback(kind, title, message) {
    elements.feedback.dataset.kind = kind;
    elements.feedbackTitle.textContent = title;
    elements.feedbackText.textContent = message;
    elements.feedback.hidden = false;

    elements.feedback.style.animation = "none";
    void elements.feedback.offsetWidth;
    elements.feedback.style.animation = "";

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.requestAnimationFrame(function () {
      elements.feedback.scrollIntoView({
        block: "nearest",
        behavior: reducedMotion ? "auto" : "smooth",
      });
    });
  }

  function shakeInput() {
    elements.inputWrap.classList.remove("is-shaking");
    void elements.inputWrap.offsetWidth;
    elements.inputWrap.classList.add("is-shaking");
    window.setTimeout(function () {
      elements.inputWrap.classList.remove("is-shaking");
    }, 380);
  }

  function startRound(advance) {
    if (state.nextTimer !== null) {
      window.clearTimeout(state.nextTimer);
      state.nextTimer = null;
    }

    if (advance) state.round += 1;

    state.locked = false;
    state.cards = makeFreshPuzzle();

    elements.input.value = "";
    elements.input.disabled = false;
    elements.submit.disabled = false;
    elements.submitLabel.textContent = "验证答案";
    elements.newRound.disabled = false;
    elements.cards.classList.remove("is-success");
    elements.roundLabel.textContent = "第 " + state.round + " 题";

    hideFeedback();
    renderCards();
    updateStats();

    if (state.hasInteracted) {
      elements.input.focus({ preventScroll: true });
    }
  }

  function handleSuccess(result) {
    state.locked = true;
    state.score += 10;
    state.streak += 1;

    const isRecord = state.score > state.best;
    if (isRecord) {
      state.best = state.score;
      saveBest();
    }

    updateStats({
      popScore: true,
      popStreak: true,
      popBest: isRecord,
    });

    elements.cards.classList.add("is-success");
    elements.submit.disabled = true;
    elements.newRound.disabled = true;
    elements.submitLabel.textContent = "下一题…";

    showFeedback(
      "success",
      result.title + " · +10 分",
      "漂亮，四张牌都用上了。下一题马上开始。"
    );

    state.nextTimer = window.setTimeout(function () {
      state.nextTimer = null;
      startRound(true);
    }, ROUND_DELAY);
  }

  function handleFailure(result) {
    showFeedback("error", result.title, result.message);
    shakeInput();
    elements.input.focus({ preventScroll: true });
  }

  function submitAnswer() {
    if (state.locked) return;

    state.hasInteracted = true;
    const result = core.checkAnswer(elements.input.value, state.cards);

    if (result.ok) {
      handleSuccess(result);
    } else {
      handleFailure(result);
    }
  }

  elements.form.addEventListener("submit", function (event) {
    event.preventDefault();
    submitAnswer();
  });

  elements.newRound.addEventListener("click", function () {
    if (state.locked) return;
    state.hasInteracted = true;
    state.streak = 0;
    startRound(true);
  });

  elements.clear.addEventListener("click", function () {
    if (state.locked) return;
    elements.input.value = "";
    hideFeedback();
    elements.input.focus({ preventScroll: true });
  });

  elements.input.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      event.preventDefault();
      elements.input.value = "";
      hideFeedback();
    }
  });

  window.addEventListener("beforeunload", function () {
    if (state.nextTimer !== null) {
      window.clearTimeout(state.nextTimer);
    }
  });

  updateStats();
  startRound(false);
})();
