const grid = document.querySelector("#kanji-grid");
const homeView = document.querySelector("#home-view");
const listView = document.querySelector("#list-view");
const quizView = document.querySelector("#quiz-view");
const strokeQuizView = document.querySelector("#stroke-quiz-view");
const historyView = document.querySelector("#history-view");
const reviewView = document.querySelector("#review-view");
const dialog = document.querySelector("#detail-dialog");
const learningStorageKey = "kanjiMaster.learning.v1";
let kanjiData = [];
let strokeOrderData;
let learningData = { sessions: [], kanji: {} };
let learningStorageAvailable = true;
let quizQuestions = [];
let quizOutcomes = [];
let quizIndex = 0;
let quizScore = 0;
let answered = false;
let wrongAttempts = 0;
let quizReviewMode = false;
let audioContext;
let strokeQuestions = [];
let strokeOutcomes = [];
let strokeQuestionIndex = 0;
let strokeQuestionScore = 0;
let strokeWrongAttempts = 0;
let strokeAnswered = false;
let strokeQuizReviewMode = false;
let strokeChoices = [];
let strokeCorrectIndex = 0;

function showView(view) {
  [homeView, listView, quizView, strokeQuizView, historyView, reviewView].forEach((section) => {
    section.hidden = section !== view;
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function loadLearningData() {
  try {
    const saved = window.localStorage.getItem(learningStorageKey);
    if (!saved) return;
    const parsed = JSON.parse(saved);
    learningData = {
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      kanji: parsed.kanji && typeof parsed.kanji === "object" ? parsed.kanji : {},
    };
  } catch (error) {
    learningStorageAvailable = false;
    console.warn("まなびの きろくを よみこめませんでした", error);
  }
}

function saveLearningData() {
  try {
    window.localStorage.setItem(learningStorageKey, JSON.stringify(learningData));
    learningStorageAvailable = true;
    return true;
  } catch (error) {
    learningStorageAvailable = false;
    console.warn("まなびの きろくを ほぞんできませんでした", error);
    return false;
  }
}

function saveQuizSession(mode, outcomes, score, isReview) {
  if (!outcomes.length) return;
  const date = new Date().toISOString();
  learningData.sessions.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mode,
    review: isReview,
    date,
    total: outcomes.length,
    correct: score,
  });
  outcomes.forEach((outcome) => {
    const existingProgress = learningData.kanji[outcome.kanji];
    const progress = existingProgress && Array.isArray(existingProgress.events) ? existingProgress : { events: [] };
    progress.events.push({
      mode,
      date,
      solved: outcome.solved,
      firstTryCorrect: outcome.firstTryCorrect,
      misses: outcome.misses,
    });
    progress.events = progress.events.slice(-10);
    learningData.kanji[outcome.kanji] = progress;
  });

  saveLearningData();
  updateHomeReviewHint();
}

function getWeakCharacters() {
  return kanjiData.map((item) => {
    const savedEvents = learningData.kanji[item.kanji]?.events;
    const events = Array.isArray(savedEvents) ? savedEvents : [];
    const recent = events.slice(-3);
    const needsReview = recent.some((event) => !event.solved || !event.firstTryCorrect);
    const difficulty = recent.reduce((total, event) => total + (event.solved ? (event.firstTryCorrect ? 0 : 1) : 2), 0);
    return { item, recent, needsReview, difficulty };
  }).filter((entry) => entry.needsReview)
    .sort((first, second) => second.difficulty - first.difficulty);
}

function updateHomeReviewHint() {
  const count = getWeakCharacters().length;
  document.querySelector("#home-review-hint").textContent = count
    ? `${count}もじ ふくしゅう できるよ`
    : "まちがえた かんじを もういちど";
}

function renderHistory() {
  const sessions = learningData.sessions;
  const allQuestions = sessions.reduce((total, session) => total + session.total, 0);
  const allCorrect = sessions.reduce((total, session) => total + session.correct, 0);
  document.querySelector("#history-session-count").textContent = sessions.length;
  document.querySelector("#history-accuracy").textContent = allQuestions
    ? `${Math.round((allCorrect / allQuestions) * 100)}%`
    : "--%";
  document.querySelector("#history-answer-count").textContent = allQuestions
    ? `${allCorrect} / ${allQuestions} もん せいかい`
    : "まだ きろくが ないよ";
  document.querySelector("#history-storage-note").hidden = learningStorageAvailable;
  document.querySelector("#history-empty").hidden = sessions.length > 0;

  const sessionList = document.querySelector("#history-session-list");
  sessionList.replaceChildren(...sessions.slice(0, 20).map((session) => {
    const row = document.createElement("article");
    row.className = "history-session";
    const mode = document.createElement("strong");
    const modeName = session.mode === "stroke" ? "かきじゅん" : "よみかた";
    mode.textContent = `${modeName}${session.review ? "（ふくしゅう）" : ""}`;
    const date = document.createElement("time");
    date.dateTime = session.date;
    date.textContent = new Date(session.date).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
    const score = document.createElement("span");
    score.textContent = `${session.correct} / ${session.total} もん`;
    row.append(mode, date, score);
    return row;
  }));

  const progressGrid = document.querySelector("#history-kanji-grid");
  progressGrid.replaceChildren(...kanjiData.map((item) => {
    const card = document.createElement("article");
    card.className = "progress-card";
    const kanji = document.createElement("span");
    kanji.className = "progress-kanji";
    kanji.textContent = item.kanji;
    const savedEvents = learningData.kanji[item.kanji]?.events;
    const events = Array.isArray(savedEvents) ? savedEvents : [];
    const correct = events.filter((event) => event.solved).length;
    const summary = document.createElement("span");
    summary.className = "progress-rate";
    summary.textContent = events.length
      ? `${Math.round((correct / events.length) * 100)}% (${correct}/${events.length})`
      : "--";
    card.append(kanji, summary);
    if (getWeakCharacters().some((entry) => entry.item.kanji === item.kanji)) card.classList.add("needs-review");
    return card;
  }));
}

function renderReview() {
  const weakCharacters = getWeakCharacters();
  const list = document.querySelector("#review-kanji-list");
  document.querySelector("#review-empty").hidden = weakCharacters.length > 0;
  document.querySelector("#review-reading-quiz").disabled = weakCharacters.length === 0;
  document.querySelector("#review-stroke-quiz").disabled = weakCharacters.length === 0 || !strokeOrderData;
  list.replaceChildren(...weakCharacters.map(({ item, recent }) => {
    const card = document.createElement("article");
    card.className = "review-kanji-card";
    const kanji = document.createElement("span");
    kanji.className = "review-kanji-character";
    kanji.textContent = item.kanji;
    const reading = document.createElement("span");
    reading.className = "review-kanji-reading";
    reading.textContent = item.readings;
    const count = document.createElement("small");
    count.textContent = `さいきん ${recent.length}かい ちょうせん`;
    card.append(kanji, reading, count);
    return card;
  }));
}

async function loadKanji() {
  try {
    const response = await fetch("data/kanji.json");
    if (!response.ok) throw new Error("漢字データを よみこめませんでした");
    kanjiData = await response.json();
    renderKanji();
    updateHomeReviewHint();
    try {
      const strokeResponse = await fetch("data/stroke-order.json");
      if (!strokeResponse.ok) throw new Error("筆画データを よみこめませんでした");
      strokeOrderData = await strokeResponse.json();
    } catch (error) {
      document.querySelector("#open-stroke-quiz").disabled = true;
      console.error(error);
    }
  } catch (error) {
    grid.innerHTML = '<p class="load-error">データを よみこめませんでした。\nREADMEの ほうほうで アプリを ひらいてね。</p>';
    console.error(error);
  }
}

function renderKanji() {
  document.querySelector("#count-label").textContent = `${kanjiData.length} もじ`;
  grid.replaceChildren(...kanjiData.map((item, index) => {
    const button = document.createElement("button");
    button.className = "kanji-tile";
    button.type = "button";
    button.setAttribute("aria-label", `${item.kanji}。くわしくみる`);
    button.innerHTML = `<span class="tile-kanji">${item.kanji}</span><span class="tile-hint">${String(index + 1).padStart(2, "0")}</span>`;
    button.addEventListener("click", () => showDetail(item));
    return button;
  }));
}

function getQuizReading(item) {
  return item.readings.split("・")[0];
}

function playQuizSound(isCorrect) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  try {
    audioContext ??= new AudioContextClass();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});

    const notes = isCorrect
      ? [{ frequency: 988, duration: 0.17 }, { frequency: 740, duration: 0.25 }]
      : [{ frequency: 196, duration: 0.16 }, { frequency: 147, duration: 0.2 }];
    let startAt = audioContext.currentTime;

    notes.forEach((note) => {
      const oscillator = audioContext.createOscillator();
      const volume = audioContext.createGain();
      const endAt = startAt + note.duration;
      oscillator.type = isCorrect ? "sine" : "sawtooth";
      oscillator.frequency.setValueAtTime(note.frequency, startAt);
      volume.gain.setValueAtTime(0.0001, startAt);
      volume.gain.exponentialRampToValueAtTime(isCorrect ? 0.09 : 0.055, startAt + 0.015);
      volume.gain.setValueAtTime(isCorrect ? 0.09 : 0.055, endAt - 0.035);
      volume.gain.exponentialRampToValueAtTime(0.0001, endAt);
      oscillator.connect(volume);
      volume.connect(audioContext.destination);
      oscillator.start(startAt);
      oscillator.stop(endAt);
      startAt = endAt + 0.045;
    });
  } catch (error) {
    console.warn("おとを さいせいできませんでした", error);
  }
}

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
  }
  return shuffled;
}

function startQuiz(questionPool = kanjiData, isReview = false) {
  quizReviewMode = isReview;
  quizQuestions = shuffle(questionPool).slice(0, 10);
  quizOutcomes = [];
  quizIndex = 0;
  quizScore = 0;
  document.querySelector("#quiz-result").hidden = true;
  document.querySelector("#quiz-panel").hidden = false;
  showQuestion();
  showView(quizView);
}

function showQuestion() {
  const item = quizQuestions[quizIndex];
  const answer = getQuizReading(item);
  const otherReadings = [...new Set(kanjiData.map(getQuizReading))].filter((reading) => reading !== answer);
  const choices = shuffle([answer, ...shuffle(otherReadings).slice(0, 3)]);
  answered = false;
  wrongAttempts = 0;

  document.querySelector("#quiz-progress-label").textContent = `${quizIndex + 1}もんめ / ${quizQuestions.length}もん`;
  document.querySelector("#quiz-score-label").textContent = `せいかい ${quizScore}`;
  document.querySelector("#quiz-progress-bar").style.width = `${(quizIndex / quizQuestions.length) * 100}%`;
  document.querySelector("#quiz-kanji").textContent = item.kanji;
  document.querySelector("#quiz-feedback").textContent = "";

  const choicesContainer = document.querySelector("#quiz-choices");
  choicesContainer.replaceChildren(...choices.map((reading, index) => {
    const button = document.createElement("button");
    button.className = "quiz-choice";
    button.type = "button";
    button.textContent = reading;
    button.addEventListener("click", () => answerQuestion(button, reading, answer));
    return button;
  }));
  const nextButton = document.querySelector("#quiz-next");
  nextButton.disabled = true;
  nextButton.innerHTML = quizIndex === quizQuestions.length - 1
    ? 'けっかを みる <span aria-hidden="true">→</span>'
    : 'つぎへ <span aria-hidden="true">→</span>';
}

function answerQuestion(selectedButton, selectedReading, answer) {
  if (answered) return;
  const isCorrect = selectedReading === answer;
  if (isCorrect) {
    answered = true;
    quizScore += 1;
    quizOutcomes.push({ kanji: quizQuestions[quizIndex].kanji, solved: true, firstTryCorrect: wrongAttempts === 0, misses: wrongAttempts });
    playQuizSound(true);
    document.querySelectorAll(".quiz-choice").forEach((button) => {
      button.disabled = true;
      if (button.textContent === answer) button.classList.add("is-correct");
    });
    document.querySelector("#quiz-feedback").textContent = "せいかい！ そのちょうし！";
    document.querySelector("#quiz-next").disabled = false;
  } else {
    wrongAttempts += 1;
    playQuizSound(false);
    selectedButton.disabled = true;
    selectedButton.classList.add("is-incorrect");
    if (wrongAttempts === 1) {
      document.querySelector("#quiz-feedback").textContent = "ちがうよ。もういちど えらんでね。";
    } else {
      answered = true;
      quizOutcomes.push({ kanji: quizQuestions[quizIndex].kanji, solved: false, firstTryCorrect: false, misses: wrongAttempts });
      document.querySelectorAll(".quiz-choice").forEach((button) => {
        button.disabled = true;
        if (button.textContent === answer) button.classList.add("is-correct");
      });
      document.querySelector("#quiz-feedback").textContent = `2かい まちがえたよ。せいかいは「${answer}」だよ。`;
      document.querySelector("#quiz-next").disabled = false;
    }
  }
  document.querySelector("#quiz-score-label").textContent = `せいかい ${quizScore}`;
}

function advanceQuiz() {
  if (!answered) return;
  quizIndex += 1;
  if (quizIndex < quizQuestions.length) {
    showQuestion();
    return;
  }
  saveQuizSession("reading", quizOutcomes, quizScore, quizReviewMode);
  document.querySelector("#quiz-panel").hidden = true;
  document.querySelector("#quiz-result").hidden = false;
  document.querySelector("#quiz-result-total").textContent = `${quizQuestions.length}もん ちゅう`;
  document.querySelector("#quiz-result-score").textContent = quizScore;
  document.querySelector("#quiz-progress-bar").style.width = "100%";
  document.querySelector("#quiz-restart").focus();
}

function makeStrokeSvg(item, highlightedPath = "") {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", strokeOrderData.viewBox);
  svg.setAttribute("aria-hidden", "true");

  strokeOrderData.kanji[item.kanji].strokes.forEach((pathData) => {
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", pathData);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "#d5dce1");
    path.setAttribute("stroke-width", "3.5");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
  });

  if (highlightedPath) {
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", highlightedPath);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "#ee9a4c");
    path.setAttribute("stroke-width", "4.5");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
  }
  return svg;
}

function getStrokeChoices(item, correctPath) {
  const sameKanjiStrokes = strokeOrderData.kanji[item.kanji].strokes;
  const distractors = [];
  const usedPaths = new Set([correctPath]);
  const addDistractor = (path) => {
    if (!usedPaths.has(path) && distractors.length < 3) {
      usedPaths.add(path);
      distractors.push(path);
    }
  };

  shuffle(sameKanjiStrokes).forEach(addDistractor);
  const allStrokes = Object.values(strokeOrderData.kanji).flatMap((entry) => entry.strokes);
  shuffle(allStrokes).forEach(addDistractor);
  return shuffle([correctPath, ...distractors]);
}

function startStrokeQuiz(questionPool = kanjiData, isReview = false) {
  if (!strokeOrderData) return;
  strokeQuizReviewMode = isReview;
  strokeQuestions = shuffle(questionPool).slice(0, 10);
  strokeOutcomes = [];
  strokeQuestionIndex = 0;
  strokeQuestionScore = 0;
  document.querySelector("#stroke-quiz-result").hidden = true;
  document.querySelector("#stroke-quiz-panel").hidden = false;
  showStrokeQuestion();
  showView(strokeQuizView);
}

function showStrokeQuestion() {
  const item = strokeQuestions[strokeQuestionIndex];
  const strokes = strokeOrderData.kanji[item.kanji].strokes;
  const strokeIndex = Math.floor(Math.random() * strokes.length);
  const correctPath = strokes[strokeIndex];
  strokeChoices = getStrokeChoices(item, correctPath);
  strokeCorrectIndex = strokeChoices.indexOf(correctPath);
  strokeWrongAttempts = 0;
  strokeAnswered = false;

  document.querySelector("#stroke-progress-label").textContent = `${strokeQuestionIndex + 1}もんめ / ${strokeQuestions.length}もん`;
  document.querySelector("#stroke-score-label").textContent = `せいかい ${strokeQuestionScore}`;
  document.querySelector("#stroke-progress-bar").style.width = `${(strokeQuestionIndex / strokeQuestions.length) * 100}%`;
  document.querySelector("#stroke-kanji").textContent = item.kanji;
  document.querySelector("#stroke-question-label").textContent = `この かんじの ${strokeIndex + 1}ばんめの せんは どれ？`;
  document.querySelector("#stroke-feedback").textContent = "";

  const choiceGrid = document.querySelector("#stroke-choice-grid");
  choiceGrid.replaceChildren(...strokeChoices.map((pathData, index) => {
    const button = document.createElement("button");
    button.className = "stroke-choice";
    button.type = "button";
    button.setAttribute("aria-label", `せんの えらびかた ${index + 1}`);
    button.append(makeStrokeSvg(item, pathData));
    button.addEventListener("click", () => answerStrokeQuestion(button, index));
    return button;
  }));

  const nextButton = document.querySelector("#stroke-quiz-next");
  nextButton.disabled = true;
  nextButton.innerHTML = strokeQuestionIndex === strokeQuestions.length - 1
    ? 'けっかを みる <span aria-hidden="true">→</span>'
    : 'つぎへ <span aria-hidden="true">→</span>';
}

function answerStrokeQuestion(selectedButton, selectedIndex) {
  if (strokeAnswered) return;
  if (selectedIndex === strokeCorrectIndex) {
    strokeAnswered = true;
    strokeQuestionScore += 1;
    strokeOutcomes.push({ kanji: strokeQuestions[strokeQuestionIndex].kanji, solved: true, firstTryCorrect: strokeWrongAttempts === 0, misses: strokeWrongAttempts });
    playQuizSound(true);
    document.querySelectorAll(".stroke-choice").forEach((button, index) => {
      button.disabled = true;
      if (index === strokeCorrectIndex) button.classList.add("is-correct");
    });
    document.querySelector("#stroke-feedback").textContent = "せいかい！ そのちょうし！";
    document.querySelector("#stroke-quiz-next").disabled = false;
  } else {
    strokeWrongAttempts += 1;
    playQuizSound(false);
    selectedButton.disabled = true;
    selectedButton.classList.add("is-incorrect");
    if (strokeWrongAttempts === 1) {
      document.querySelector("#stroke-feedback").textContent = "ちがうよ。もういちど えらんでね。";
    } else {
      strokeAnswered = true;
      strokeOutcomes.push({ kanji: strokeQuestions[strokeQuestionIndex].kanji, solved: false, firstTryCorrect: false, misses: strokeWrongAttempts });
      document.querySelectorAll(".stroke-choice").forEach((button, index) => {
        button.disabled = true;
        if (index === strokeCorrectIndex) button.classList.add("is-correct");
      });
      document.querySelector("#stroke-feedback").textContent = "2かい まちがえたよ。みどりの せんが せいかいだよ。";
      document.querySelector("#stroke-quiz-next").disabled = false;
    }
  }
  document.querySelector("#stroke-score-label").textContent = `せいかい ${strokeQuestionScore}`;
}

function advanceStrokeQuiz() {
  if (!strokeAnswered) return;
  strokeQuestionIndex += 1;
  if (strokeQuestionIndex < strokeQuestions.length) {
    showStrokeQuestion();
    return;
  }
  saveQuizSession("stroke", strokeOutcomes, strokeQuestionScore, strokeQuizReviewMode);
  document.querySelector("#stroke-quiz-panel").hidden = true;
  document.querySelector("#stroke-quiz-result").hidden = false;
  document.querySelector("#stroke-result-total").textContent = `${strokeQuestions.length}もん ちゅう`;
  document.querySelector("#stroke-result-score").textContent = strokeQuestionScore;
  document.querySelector("#stroke-progress-bar").style.width = "100%";
  document.querySelector("#stroke-quiz-restart").focus();
}

function showDetail(item) {
  document.querySelector("#detail-kanji").textContent = item.kanji;
  document.querySelector("#detail-readings").textContent = item.readings;
  document.querySelector("#detail-meaning").textContent = item.meaning;
  document.querySelector("#detail-word").textContent = item.word;
  document.querySelector("#detail-example").textContent = item.example;
  dialog.hidden = false;
  document.body.style.overflow = "hidden";
  dialog.querySelector(".dialog-close").focus();
}

function closeDetail() {
  dialog.hidden = true;
  document.body.style.overflow = "";
}

function startReviewReadingQuiz() {
  const reviewItems = getWeakCharacters().map((entry) => entry.item);
  if (reviewItems.length) startQuiz(reviewItems, true);
}

function startReviewStrokeQuiz() {
  const reviewItems = getWeakCharacters().map((entry) => entry.item);
  if (reviewItems.length) startStrokeQuiz(reviewItems, true);
}

document.querySelector("#open-list").addEventListener("click", () => {
  showView(listView);
  document.querySelector("#back-home").focus();
});
document.querySelector("#back-home").addEventListener("click", () => {
  showView(homeView);
  document.querySelector("#open-list").focus();
});
document.querySelector("#open-history").addEventListener("click", () => {
  renderHistory();
  showView(historyView);
});
document.querySelector("#back-history-home").addEventListener("click", () => showView(homeView));
document.querySelector("#open-review").addEventListener("click", () => {
  renderReview();
  showView(reviewView);
});
document.querySelector("#back-review-home").addEventListener("click", () => showView(homeView));
document.querySelector("#review-reading-quiz").addEventListener("click", startReviewReadingQuiz);
document.querySelector("#review-stroke-quiz").addEventListener("click", startReviewStrokeQuiz);
document.querySelector("#open-quiz").addEventListener("click", () => startQuiz());
document.querySelector("#open-stroke-quiz").addEventListener("click", () => startStrokeQuiz());
document.querySelector("#back-quiz-home").addEventListener("click", () => {
  showView(homeView);
  document.querySelector("#open-quiz").focus();
});
document.querySelector("#back-stroke-quiz-home").addEventListener("click", () => {
  showView(homeView);
  document.querySelector("#open-stroke-quiz").focus();
});
document.querySelector("#quiz-next").addEventListener("click", advanceQuiz);
document.querySelector("#quiz-restart").addEventListener("click", () => {
  if (quizReviewMode) startReviewReadingQuiz();
  else startQuiz();
});
document.querySelector("#stroke-quiz-next").addEventListener("click", advanceStrokeQuiz);
document.querySelector("#stroke-quiz-restart").addEventListener("click", () => {
  if (strokeQuizReviewMode) startReviewStrokeQuiz();
  else startStrokeQuiz();
});
dialog.querySelectorAll("[data-close-dialog]").forEach((element) => element.addEventListener("click", closeDetail));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !dialog.hidden) closeDetail();
});
loadLearningData();
updateHomeReviewHint();
loadKanji();
