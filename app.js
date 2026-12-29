const dataPromises = {
  ru: fetch("/russian-words.json"),
  es: fetch("/spanish-words.json"),
};
for (const [language, response] of Object.entries(dataPromises)) {
  dataPromises[language] = response.then((result) => {
    if (!result.ok) throw new Error(`Could not load the ${language} word list.`);
    return result.json();
  });
}

const startView = document.querySelector("#start-view");
const questionView = document.querySelector("#question-view");
const resultsView = document.querySelector("#results-view");
const answerForm = document.querySelector("#answer-form");
const answerInput = document.querySelector("#answer-input");
const submitButton = document.querySelector("#submit-button");
const skipButton = document.querySelector("#skip-button");
const nextButton = document.querySelector("#next-button");
const synonymButton = document.querySelector("#synonym-button");
const feedback = document.querySelector("#feedback");
const roundSizeInput = document.querySelector("#round-size");
const languagePicker = document.querySelector("#language-picker");
const resumePrompt = document.querySelector("#resume-prompt");
const resumeCopy = document.querySelector("#resume-copy");
const PROGRESS_KEY = "russian-word-quiz.progress.v1";
const PROGRESS_VERSION = 4;
const MAX_SYNONYM_ATTEMPTS = 50;
const MAX_SYNONYM_FAILURE_STREAK = 10;
const languageNames = { ru: "Russian", es: "Spanish" };
let selectedLanguage = "ru";

let round = [];
let index = 0;
let score = 0;
let missed = [];
let answered = false;
let currentAnswer = "";
let canCheckSynonym = false;
let synonymAttempts = 0;
let synonymFailureStreak = 0;
let questionHadSynonymFailure = false;
let phase = "setup";
let resumableProgress = null;
let startedAt = null;
let finishedAt = null;
let timerHandle = null;

function normalize(value) {
  return value.toLocaleLowerCase("en-US")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function answerVariants(translation) {
  const variants = new Set([translation]);
  for (const part of translation.split(/[;,]/u)) {
    const withoutNotes = part.replace(/\([^)]*\)/gu, " ").trim();
    if (withoutNotes) variants.add(withoutNotes);
    if (part.trim()) variants.add(part.trim());
  }
  const noNotes = translation.replace(/\([^)]*\)/gu, " ").trim();
  if (noNotes) variants.add(noNotes);
  return [...variants].map(normalize).filter(Boolean);
}

function translationVariants(item) {
  return [...new Set([
    item.translation,
    ...(item.dictionaryTranslations || []),
  ].flatMap(answerVariants))];
}

function editDistanceAtMost(left, right, limit) {
  if (Math.abs(left.length - right.length) > limit) return false;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length] <= limit;
}

function localMatch(answer, item) {
  const normalized = normalize(answer);
  const variants = translationVariants(item);
  if (!normalized) return false;
  if (variants.includes(normalized)) return true;
  return normalized.length > 5 && variants.some((variant) =>
    variant.length > 5 && editDistanceAtMost(normalized, variant, 2));
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function formatElapsed(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function updateElapsedDisplay() {
  if (startedAt !== null) {
    document.querySelector("#elapsed-clock").textContent = formatElapsed((finishedAt ?? Date.now()) - startedAt);
  }
}

function startElapsedTimer() {
  window.clearInterval(timerHandle);
  updateElapsedDisplay();
  timerHandle = window.setInterval(updateElapsedDisplay, 1000);
}

function stopElapsedTimer() {
  window.clearInterval(timerHandle);
  timerHandle = null;
  updateElapsedDisplay();
}

function clearProgress() {
  try {
    localStorage.removeItem(PROGRESS_KEY);
  } catch {
    // The quiz remains usable when browser storage is unavailable.
  }
}

function saveProgress() {
  if (!round.length) return;
  const state = {
    version: PROGRESS_VERSION,
    language: selectedLanguage,
    phase,
    roundRanks: round.map((item) => item.rank),
    index,
    score,
    missed: missed.map((item) => ({ rank: item.rank, answer: item.answer })),
    answered,
    currentAnswer,
    canCheckSynonym,
    synonymAttempts,
    synonymFailureStreak,
    questionHadSynonymFailure,
    startedAt,
    finishedAt,
    savedAt: Date.now(),
  };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
  } catch {
    // The quiz remains usable when browser storage is full or unavailable.
  }
}

function readProgress(words) {
  let state;
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return null;
    state = JSON.parse(raw);
  } catch {
    clearProgress();
    return null;
  }

  if (state?.version === 1 && Number.isFinite(state.savedAt)) {
    state = {
      ...state,
      version: PROGRESS_VERSION,
      language: "ru",
      synonymAttempts: 0,
      synonymFailureStreak: 0,
      questionHadSynonymFailure: false,
      startedAt: state.savedAt,
      finishedAt: state.phase === "results" ? state.savedAt : null,
    };
  }

  const wordByRank = new Map(words.map((item) => [item.rank, item]));
  if (state?.version !== PROGRESS_VERSION || !["ru", "es"].includes(state.language) ||
      !["question", "results"].includes(state.phase) ||
      !Array.isArray(state.roundRanks) || state.roundRanks.length < 1 || state.roundRanks.length > 1000 ||
      !Number.isInteger(state.index) || state.index < 0 || state.index >= state.roundRanks.length ||
      !Number.isInteger(state.score) || state.score < 0 || state.score > state.roundRanks.length ||
      !Array.isArray(state.missed) || typeof state.answered !== "boolean" ||
      typeof state.currentAnswer !== "string" || state.currentAnswer.length > 120 ||
      typeof state.canCheckSynonym !== "boolean" || !Number.isFinite(state.startedAt) ||
      !Number.isInteger(state.synonymAttempts) || state.synonymAttempts < 0 ||
      (Array.isArray(state.roundRanks) && state.synonymAttempts > Math.min(MAX_SYNONYM_ATTEMPTS, state.roundRanks.length)) ||
      !Number.isInteger(state.synonymFailureStreak) || state.synonymFailureStreak < 0 || state.synonymFailureStreak > MAX_SYNONYM_FAILURE_STREAK ||
      typeof state.questionHadSynonymFailure !== "boolean" ||
      !(state.finishedAt === null || Number.isFinite(state.finishedAt)) ||
      (state.finishedAt !== null && state.finishedAt < state.startedAt)) {
    clearProgress();
    return null;
  }

  const ranks = state.roundRanks;
  const uniqueRanks = new Set(ranks);
  if (uniqueRanks.size !== ranks.length || ranks.some((rank) => !Number.isInteger(rank) || !wordByRank.has(rank)) ||
      state.missed.some((item) => !item || !uniqueRanks.has(item.rank) || typeof item.answer !== "string" || item.answer.length > 120) ||
      (state.phase === "results" && (state.index !== ranks.length - 1 || !state.answered)) ||
      (state.canCheckSynonym && (!state.answered || state.phase !== "question" || !state.missed.some((item) => item.rank === ranks[state.index])))) {
    clearProgress();
    return null;
  }

  return {
    ...state,
    round: ranks.map((rank) => wordByRank.get(rank)),
    missed: state.missed.map((item) => ({ ...wordByRank.get(item.rank), answer: item.answer })),
  };
}

function showResults() {
  phase = "results";
  canCheckSynonym = false;
  finishedAt ??= Date.now();
  stopElapsedTimer();
  questionView.hidden = true;
  resultsView.hidden = false;
  const title = document.querySelector("#results-title");
  title.textContent = score === round.length ? "Perfect round!" : score >= Math.ceil(round.length * 0.7) ? "Nice work." : "Good practice.";
  document.querySelector("#results-score").textContent = `${Math.round((score / round.length) * 100)}% correct`;
  document.querySelector("#results-time").textContent = `Time: ${formatElapsed(finishedAt - startedAt)}`;
  const missedWrap = document.querySelector("#missed-wrap");
  const missedList = document.querySelector("#missed-list");
  missedList.replaceChildren();
  missedWrap.hidden = missed.length === 0;
  for (const item of missed) {
    const li = document.createElement("li");
    const word = document.createElement("strong");
    word.lang = "ru";
    word.textContent = item.word;
    li.append(word, ` — ${item.translation}`);
    missedList.append(li);
  }
  saveProgress();
  document.querySelector("#again-button").focus();
}

function showQuestion() {
  const item = round[index];
  phase = "question";
  answered = false;
  currentAnswer = "";
  canCheckSynonym = false;
  questionHadSynonymFailure = false;
  document.querySelector("#question-count").textContent = `WORD ${index + 1} OF ${round.length}`;
  const accuracy = index === 0 ? 0 : Math.round((score / index) * 100);
  document.querySelector("#score-count").textContent = `${accuracy}% correct`;
  document.querySelector("#progress-fill").style.width = `${((index + 1) / round.length) * 100}%`;
  const quizWord = document.querySelector("#quiz-word");
  quizWord.textContent = item.word;
  quizWord.lang = selectedLanguage;
  answerInput.value = "";
  answerInput.disabled = false;
  submitButton.hidden = false;
  submitButton.disabled = false;
  submitButton.textContent = "Check";
  skipButton.hidden = false;
  nextButton.hidden = true;
  synonymButton.hidden = true;
  synonymButton.disabled = false;
  synonymButton.textContent = "Check for synonym with AI";
  feedback.textContent = "";
  feedback.className = "feedback";
  updateElapsedDisplay();
  answerInput.focus();
  saveProgress();
}

function showAnswerFeedback(isCorrect, correctAnswer, note = "") {
  if (isCorrect) {
    feedback.textContent = `Correct!${note}`;
    feedback.className = "feedback correct";
    return;
  }
  feedback.replaceChildren();
  feedback.append(document.createTextNode("Incorrect. The correct answer is “"));
  const answer = document.createElement("strong");
  answer.textContent = correctAnswer;
  feedback.append(answer, document.createTextNode(`”.${note}`));
  feedback.className = `feedback ${isCorrect ? "correct" : "incorrect"}`;
}

async function beginRound() {
  selectedLanguage = languagePicker.querySelector('input[name="language"]:checked').value;
  const words = await dataPromises[selectedLanguage];
  const maxWords = words.length;
  const requestedSize = roundSizeInput.valueAsNumber;
  const sizeIsValid = roundSizeInput.value.trim() !== "" && Number.isInteger(requestedSize) && requestedSize >= 1 && requestedSize <= maxWords;
  const sizeError = document.querySelector("#round-size-error");
  if (!sizeIsValid) {
    roundSizeInput.setAttribute("aria-invalid", "true");
    sizeError.hidden = false;
    roundSizeInput.focus();
    return;
  }

  roundSizeInput.removeAttribute("aria-invalid");
  sizeError.hidden = true;
  const roundSize = requestedSize;
  round = shuffle(words).slice(0, roundSize);
  index = 0;
  score = 0;
  missed = [];
  answered = false;
  currentAnswer = "";
  canCheckSynonym = false;
  synonymAttempts = 0;
  synonymFailureStreak = 0;
  questionHadSynonymFailure = false;
  phase = "question";
  startedAt = Date.now();
  finishedAt = null;
  resumableProgress = null;
  resumePrompt.hidden = true;
  startView.hidden = true;
  resultsView.hidden = true;
  questionView.hidden = false;
  startElapsedTimer();
  showQuestion();
}

async function modelMatch(item, answer) {
  const response = await fetch("/api/check-synonym", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      word: item.word,
      language: selectedLanguage,
      answer,
      translations: translationVariants(item),
    }),
  });
  if (!response.ok) throw new Error("Could not check this answer.");
  const result = await response.json();
  return result.correct === true;
}

function finishAnswer(isCorrect, answer, note = "", allowSynonymCheck = false) {
  answered = true;
  currentAnswer = answer;
  canCheckSynonym = allowSynonymCheck;
  answerInput.disabled = true;
  submitButton.disabled = true;
  submitButton.hidden = true;
  skipButton.hidden = true;
  if (isCorrect) {
    score += 1;
    showAnswerFeedback(true, round[index].translation, note);
  } else {
    missed.push({ ...round[index], answer });
    showAnswerFeedback(false, round[index].translation, note);
  }
  document.querySelector("#score-count").textContent = `${Math.round((score / (index + 1)) * 100)}% correct`;
  nextButton.textContent = index === round.length - 1 ? "See results →" : "Next word →";
  nextButton.hidden = false;
  updateSynonymButton();
  saveProgress();
  (allowSynonymCheck ? synonymButton : nextButton).focus();
}

function synonymLockMessage() {
  if (synonymAttempts >= synonymAttemptLimit()) {
    return `The ${synonymAttemptLimit()} synonym checks for this quiz have been used.`;
  }
  if (synonymFailureStreak >= MAX_SYNONYM_FAILURE_STREAK) {
    return "Synonym checking is locked after 10 consecutive questions with rejected suggestions.";
  }
  return "";
}

function synonymAttemptLimit() {
  return Math.min(MAX_SYNONYM_ATTEMPTS, round.length);
}

function updateSynonymButton() {
  synonymButton.hidden = !canCheckSynonym;
  if (!canCheckSynonym) return;
  const lockMessage = synonymLockMessage();
  synonymButton.disabled = Boolean(lockMessage);
  synonymButton.textContent = lockMessage
    ? "Synonym checking locked"
    : `Check for synonym with AI (${synonymAttemptLimit() - synonymAttempts} left)`;
  synonymButton.title = lockMessage;
}

answerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (answered) return;
  const answer = answerInput.value.trim();
  if (!answer) {
    feedback.textContent = "Type an English translation first.";
    feedback.className = "feedback incorrect";
    answerInput.focus();
    return;
  }

  const item = round[index];
  if (localMatch(answer, item)) {
    finishAnswer(true, answer);
    return;
  }
  finishAnswer(false, answer, "If you believe your answer is a synonym, you can check your answer with AI.", true);
});

skipButton.addEventListener("click", () => {
  if (answered) return;
  finishAnswer(false, "Skipped", " You skipped this word.");
});

synonymButton.addEventListener("click", async () => {
  if (synonymButton.disabled || !canCheckSynonym || synonymLockMessage() || missed.at(-1)?.rank !== round[index].rank) return;
  const item = round[index];
  const answer = missed.at(-1).answer;
  synonymAttempts += 1;
  synonymButton.disabled = true;
  synonymButton.textContent = "Checking…";
  saveProgress();
  feedback.textContent = "Checking whether your answer is a synonym…";
  feedback.className = "feedback waiting";
  try {
    const correct = await modelMatch(item, answer);
    synonymButton.hidden = true;
    canCheckSynonym = false;
    if (correct) {
      score += 1;
      missed.pop();
      synonymFailureStreak = 0;
      questionHadSynonymFailure = false;
      canCheckSynonym = false;
      showAnswerFeedback(true, item.translation, " Your answer was accepted as a synonym.");
      document.querySelector("#score-count").textContent = `${Math.round((score / (index + 1)) * 100)}% correct`;
    } else {
      if (!questionHadSynonymFailure) synonymFailureStreak += 1;
      questionHadSynonymFailure = true;
      const lockMessage = synonymLockMessage();
      showAnswerFeedback(false, item.translation, lockMessage
        ? ` Your answer was not accepted. ${lockMessage}`
        : " Your answer was not accepted as a synonym.");
    }
    updateSynonymButton();
    saveProgress();
  } catch {
    updateSynonymButton();
    if (!synonymButton.disabled) synonymButton.textContent = `Retry synonym check (${synonymAttemptLimit() - synonymAttempts} left)`;
    showAnswerFeedback(false, item.translation, " Synonym check unavailable. You can retry or continue.");
    saveProgress();
  }
});

nextButton.addEventListener("click", () => {
  if (!answered) return;
  if (index < round.length - 1) {
    if (!questionHadSynonymFailure) synonymFailureStreak = 0;
    index += 1;
    showQuestion();
    return;
  }
  showResults();
});

document.querySelector("#start-button").addEventListener("click", beginRound);
roundSizeInput.addEventListener("input", () => {
  const value = roundSizeInput.valueAsNumber;
  if (roundSizeInput.value.trim() !== "" && Number.isInteger(value) && value >= 1 && value <= 1000) {
    roundSizeInput.removeAttribute("aria-invalid");
    document.querySelector("#round-size-error").hidden = true;
  }
});
document.querySelector("#again-button").addEventListener("click", () => {
  stopElapsedTimer();
  clearProgress();
  resumableProgress = null;
  phase = "setup";
  startedAt = null;
  finishedAt = null;
  resultsView.hidden = true;
  startView.hidden = false;
  resumePrompt.hidden = true;
  roundSizeInput.focus();
});

languagePicker.addEventListener("change", async () => {
  selectedLanguage = languagePicker.querySelector('input[name="language"]:checked').value;
  const maxWords = (await dataPromises[selectedLanguage]).length;
  roundSizeInput.max = String(maxWords);
  roundSizeInput.value = String(Math.min(Number(roundSizeInput.value) || 10, maxWords));
  document.querySelector("#round-size-hint").textContent = `Choose 1–${maxWords} words`;
  document.querySelector("#language-description").textContent = `Pick a short practice round or test yourself on all ${maxWords} ${languageNames[selectedLanguage]} words. Words are presented in random order.`;
});

answerInput.addEventListener("input", () => {
  if (!answered) {
    currentAnswer = answerInput.value;
    saveProgress();
  }
});

document.querySelector("#resume-button").addEventListener("click", async () => {
  const saved = resumableProgress;
  if (!saved) return;
  selectedLanguage = saved.language;
  languagePicker.querySelector(`input[name="language"][value="${selectedLanguage}"]`).checked = true;
  round = saved.round;
  index = saved.index;
  score = saved.score;
  missed = saved.missed;
  answered = saved.answered;
  currentAnswer = saved.currentAnswer;
  canCheckSynonym = saved.canCheckSynonym;
  synonymAttempts = saved.synonymAttempts;
  synonymFailureStreak = saved.synonymFailureStreak;
  questionHadSynonymFailure = saved.questionHadSynonymFailure;
  phase = saved.phase;
  startedAt = saved.startedAt;
  finishedAt = saved.finishedAt;
  startView.hidden = true;
  resumePrompt.hidden = true;
  if (phase === "results") {
    showResults();
    return;
  }

  resultsView.hidden = true;
  questionView.hidden = false;
  startElapsedTimer();
  showQuestion();
  questionHadSynonymFailure = saved.questionHadSynonymFailure;
  answerInput.value = saved.currentAnswer;
  if (saved.answered) {
    answered = true;
    currentAnswer = saved.currentAnswer;
    canCheckSynonym = saved.canCheckSynonym;
    answerInput.disabled = true;
    submitButton.hidden = true;
    submitButton.disabled = true;
    skipButton.hidden = true;
    const isIncorrect = missed.some((item) => item.rank === round[index].rank);
    showAnswerFeedback(!isIncorrect, round[index].translation, isIncorrect && canCheckSynonym
      ? " You can ask AI to check whether it is a synonym."
      : isIncorrect && currentAnswer === "Skipped" ? " You skipped this word." : "");
    document.querySelector("#score-count").textContent = `${Math.round((score / (index + 1)) * 100)}% correct`;
    nextButton.textContent = index === round.length - 1 ? "See results →" : "Next word →";
    nextButton.hidden = false;
    updateSynonymButton();
    (canCheckSynonym ? synonymButton : nextButton).focus();
    saveProgress();
  } else {
    currentAnswer = saved.currentAnswer;
    answerInput.value = saved.currentAnswer;
    saveProgress();
  }
});

document.querySelector("#discard-progress-button").addEventListener("click", () => {
  clearProgress();
  resumableProgress = null;
  resumePrompt.hidden = true;
  roundSizeInput.focus();
});

Promise.all(Object.values(dataPromises)).then(async () => {
  let saved;
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    const previousLanguage = raw ? JSON.parse(raw)?.language || "ru" : "ru";
    saved = await readProgressFromLanguage(previousLanguage);
  } catch {
    clearProgress();
  }
  if (!saved) return;
  resumableProgress = saved;
  selectedLanguage = saved.language;
  languagePicker.querySelector(`input[name="language"][value="${selectedLanguage}"]`).checked = true;
  const maxWords = (await dataPromises[selectedLanguage]).length;
  roundSizeInput.max = String(maxWords);
  document.querySelector("#round-size-hint").textContent = `Choose 1–${maxWords} words`;
  document.querySelector("#language-description").textContent = `Pick a short practice round or test yourself on all ${maxWords} ${languageNames[selectedLanguage]} words. Words are presented in random order.`;
  roundSizeInput.value = String(saved.round.length);
  resumeCopy.textContent = saved.phase === "results"
    ? `Your ${saved.round.length}-word test is complete. You can view the results or start a new test.`
    : `You have an unfinished ${saved.round.length}-word test. Resume where you left off or start fresh.`;
  document.querySelector("#resume-button").textContent = saved.phase === "results" ? "View last results" : "Resume test";
  resumePrompt.hidden = false;
}).catch(() => {});

function readProgressFromLanguage(language) {
  return dataPromises[language].then((words) => {
    const raw = localStorage.getItem(PROGRESS_KEY);
    const state = raw ? JSON.parse(raw) : null;
    if (state?.version === 2 || state?.version === 3) {
      const previousVersion = state.version;
      state.version = PROGRESS_VERSION;
      if (previousVersion === 2) state.language = "ru";
      state.synonymAttempts = 0;
      state.synonymFailureStreak = 0;
      state.questionHadSynonymFailure = false;
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
    }
    return readProgress(words);
  });
}

Promise.all(Object.values(dataPromises)).catch(() => {
  const button = document.querySelector("#start-button");
  button.disabled = true;
  button.textContent = "Word list unavailable";
});
