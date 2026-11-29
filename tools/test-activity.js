const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf('    function chooseQuestion() {');
const end = html.indexOf('    function guideReply(', start);
assert(start >= 0 && end > start);
const activityFunctions = html.slice(start, end);

function harness() {
  const storage = new Map();
  const answerList = {
    children: [],
    replaceChildren() { this.children = []; },
    appendChild(button) { this.children.push(button); }
  };
  const elements = new Map();
  const element = (id) => {
    if (id === 'answer-list') return answerList;
    if (!elements.has(id)) elements.set(id, {
      textContent: '', style: {}, opened: 0,
      classList: { add() {}, remove() {} },
      showModal() { this.opened++; }
    });
    return elements.get(id);
  };
  const context = {
    Math,
    questionPoolForStage: Array.from({ length: 6 }, (_, id) => ({
      id, type: 'ทดสอบ', text: `ข้อ ${id + 1}`,
      options: ['ก', 'ข', 'ค'], answer: 2, hint: 'ใบ้', explain: 'คำอธิบาย'
    })),
    questionBag: [], pendingQuestionIndex: -1,
    currentQuestion: null, currentAnswerIndex: -1,
    roundAnswered: 0, roundCorrect: 0,
    firstAttemptMade: false, questionResolved: false,
    activityCount: 0, stagePassed: false, reviewRequired: false,
    foundEvidence: new Set(['clue']), evidenceDataForStage: { clue: {} },
    currentUser: '1111', currentStageId: 'oldstone',
    document: {
      getElementById: element,
      querySelectorAll(selector) { return selector === '.answer-option' ? answerList.children : []; },
      createElement() { return { disabled: false, textContent: '', classList: { add() {} }, addEventListener() {} }; }
    },
    sessionStorage: {
      setItem(key, value) { storage.set(key, value); },
      removeItem(key) { storage.delete(key); }
    },
    quizRoundStorageKey() { return 'quiz'; },
    saveQuizRound() { storage.set('quiz', JSON.stringify({ answered:context.roundAnswered, correct:context.roundCorrect, bag:context.questionBag, pending:context.pendingQuestionIndex })); },
    saveOldStoneProgress() {}, renderGameProgress() {}, renderStageUnlocks() {},
    showNotice() {}
  };
  vm.createContext(context);
  vm.runInContext(activityFunctions, context);
  return { context, answerList, element, storage };
}

function run(h, expression) { return vm.runInContext(expression, h.context); }
function choose(h, correct) {
  const index = correct ? h.context.currentAnswerIndex : (h.context.currentAnswerIndex + 1) % 3;
  h.context.selected = h.answerList.children[index];
  h.context.selectedIndex = index;
  run(h, 'answerQuestion(selected, selectedIndex)');
}

const pass = harness();
const seen = new Set();
for (let i = 0; i < 5; i++) {
  run(pass, 'openActivity()');
  seen.add(pass.context.currentQuestion.id);
  assert.equal(pass.answerList.children[pass.context.currentAnswerIndex].textContent, 'ค');
  if (i === 0) {
    choose(pass, false);
    assert.equal(pass.context.roundAnswered, 1);
    assert.equal(pass.context.roundCorrect, 0);
    assert.match(pass.element('answer-feedback').textContent, /คำตอบคือ “ค”/);
    choose(pass, true);
    assert.equal(pass.context.roundCorrect, 0, 'a correct retry must not earn a point');
  } else if (i <= 3) {
    choose(pass, true);
  } else {
    choose(pass, false);
  }
  assert.equal(pass.context.roundAnswered, i + 1);
}
assert.equal(seen.size, 5, 'questions should not repeat in a round');
assert.equal(pass.context.roundCorrect, 3);
assert.equal(pass.context.activityCount, 3);
assert.equal(pass.context.stagePassed, false, 'stage stays locked until the round is finished');
run(pass, 'finishActivityRound()');
assert.equal(pass.context.stagePassed, true);
assert.equal(pass.context.activityCount, 5);
assert.equal(pass.context.reviewRequired, false);
assert.match(pass.element('activity-result-message').textContent, /3 จาก 5/);

const fail = harness();
for (let i = 0; i < 5; i++) {
  run(fail, 'openActivity()');
  choose(fail, false);
}
run(fail, 'finishActivityRound()');
assert.equal(fail.context.stagePassed, false);
assert.equal(fail.context.activityCount, 0);
assert.equal(fail.context.reviewRequired, true);
assert.equal(fail.storage.get('naksueb.review:1111:oldstone'), 'true');
assert.match(fail.element('activity-result-message').textContent, /0 จาก 5/);

const resume = harness();
run(resume, 'openActivity()');
const pending = resume.context.currentQuestion.id;
run(resume, 'openActivity()');
assert.equal(resume.context.currentQuestion.id, pending, 'closing an unanswered question must not skip it');
console.log('Five-question scoring, retry, pass, fail, and resume OK');
