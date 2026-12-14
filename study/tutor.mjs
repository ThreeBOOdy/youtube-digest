const WEEK = 7 * 86400000;
const goals = { explain: '理解并解释', apply: '独立应用', verify: '发现错误并验证' };
const names = { question: '主动回忆', teach: '费曼复述', transfer: '陌生迁移', retest: '第 7 天复测', redo: '离线重练' };
const errors = { knowledge: '知识', reasoning: '推理', execution: '执行', careless: '粗心', uncertain: '待确认' };
const hints = ['指出思考方向', '指出遗漏的条件', '示范第一步，留给学习者完成'];
const tasks = {
  question: '提出一道主动回忆题。',
  teach: '请学习者用自己的话向初学者解释原理并举例。',
  transfer: '设计一道不同情境下的迁移题。',
  retest: '设计一道第 7 天陌生变式，改变情境和条件，不得复述旧题或仅替换数字。',
};

function check(ok, message = '当前步骤不可用，请检查学习进度。') {
  if (!ok) throw new Error(message);
}

function required(value) {
  check(typeof value === 'string' && value.trim(), 'AI 响应无效，请重试或使用本地练习。');
  return value.trim();
}

function state(s, now, roundId) {
  const history = s.rounds.filter(r => r.unitId === s.selectedId && Object.hasOwn(names, r.kind));
  const round = history.findLast(r => r.goal === s.goal && (!roundId || r.id === roundId));
  const review = s.reviews.find(r => r.unitId === s.selectedId);
  const due = review && review.completedAt == null && now >= review.dueAt;
  const active = round && round.skippedAt == null;
  const last = active && round.attempts.at(-1);
  const graded = !!last?.feedback;
  const testing = active && round.kind === 'retest' && review?.completedAt == null;
  const repeated = graded && last.feedback.correct === false && round.attempts.at(-2)?.feedback?.correct === false;
  const strategy = repeated ? '连续出错，先用简单例子拆解。' : last?.feedback?.correct
    ? '已经答对，尝试反例或陌生任务。' : graded ? '先修正关键缺口，再用自己的话复述。' : '先独立回忆，检验能否脱离原文作答。';
  return { history, round, review, due, active, last, graded, testing, strategy };
}

export async function tutorAction(ctx, type, fields = {}) {
  const s = ctx.session;
  const { selectedId: unitId, goal } = s;
  check(s.units.some(u => u.id === unitId), '请先选择单元。');
  const now = ctx.now();
  const retryId = type === 'feedback' && fields.roundId;
  const { history, round, review, due, active, last, graded, testing, strategy } = state(s, now, retryId);
  const ask = (data, instruction) => ctx.ask(type, data, `目标：${goals[goal]}。${instruction} 只返回中文内容的 JSON。`);
  function update(changes, stage, patch = {}) {
    return ctx.save({ rounds: s.rounds.map(r => r === round ? { ...r, ...changes } : r), stage, ...patch });
  }

  if (Object.hasOwn(tasks, type) || type === 'redo') {
    check(!testing && (!active || graded || type === 'redo'));
    if (type === 'retest') check(due, '复测尚未到期或已完成。');
    if (type === 'teach' || type === 'transfer') check(graded);
    let question;
    if (type === 'redo') {
      check(round);
      question = round.question;
    } else {
      const previous = [...new Set(history.map(r => r.question).filter(Boolean))];
      const data = type === 'retest' ? { previousQuestions: previous.slice(-5) } :
        type === 'question' ? {} : { question: round.question };
      const result = await ask(data, `${tasks[type]}${type === 'retest' ? '' : strategy}仅一道题，不给提示、反馈或答案。格式：{"question":"题目"}`);
      question = required(result?.question);
      if (type === 'retest') check(!previous.some(q => q.trim() === question), '复测题重复，请重新生成。');
    }
    const next = { id: crypto.randomUUID(), unitId, goal, kind: type, question, at: ctx.now(),
      attempts: [], hints: [], hintLevel: 0, feedback: '', solution: null, skippedAt: null };
    if (type === 'redo') next.redoOf = round.id;
    return ctx.save({ rounds: [...s.rounds, next], stage: 'answer', draft: '' });
  }

  check(active);
  if (type === 'skip') {
    check(!testing || !last);
    return update({ skippedAt: now }, 'ready', { draft: '' });
  }
  if (type === 'submit') {
    check(!last || graded);
    check(fields.text?.trim(), '请先填写回答。');
    check(['高', '中', '低'].includes(fields.confidence), '请选择作答前信心。');
    const attempt = { text: fields.text, confidence: fields.confidence, at: now, hintLevel: round.hints.length,
      independent: !last && !round.solution && !round.hints.length && round.kind !== 'redo',
      sawSolution: !!round.solution, feedback: null };
    return update({ attempts: [...round.attempts, attempt], feedback: '' }, 'feedback', { draft: '' });
  }

  check(last);
  const data = { question: round.question, answer: last.text };
  if (type === 'feedback') {
    check(!graded);
    const result = await ask(data, `${names[round.kind]}：指出最小理解缺口，最多追问一个关键问题，不给完整答案。只评文字，不宣称代码已运行。证据不足用 null。格式：{"correct":true,"feedback":"简短评价","errorType":"knowledge|reasoning|execution|careless|uncertain","followUp":"一个问题或空串"}`);
    const text = required(result?.feedback);
    check([true, false, null].includes(result.correct), '评价结果无效，请重试。');
    const at = ctx.now();
    const feedback = { correct: result.correct, feedback: text, at,
      errorType: result.correct ? null : Object.hasOwn(errors, result.errorType) ? result.errorType : 'uncertain',
      followUp: typeof result.followUp === 'string' ? result.followUp.trim().split(/(?<=[？?])/u)[0] : '' };
    const attempts = [...round.attempts.slice(0, -1), { ...last, feedback }];
    const patch = {};
    const finished = (round.kind === 'question' && feedback.correct === true) ||
      (['teach', 'transfer'].includes(round.kind) && feedback.correct !== null);
    if (!review && finished) {
      patch.reviews = [...s.reviews, { unitId, dueAt: at + WEEK, completedAt: null, sourceRoundId: round.id }];
    }
    // Later practice must never replace the delayed first-answer measurement.
    if (testing && attempts.length === 1) {
      check(due && round.at >= review.dueAt && last.at >= review.dueAt);
      patch.reviews = s.reviews.map(r => r === review ? { ...r, completedAt: at, roundId: round.id,
        correct: feedback.correct, independent: last.independent } : r);
    }
    return update({ attempts, feedback: text }, retryId ? s.stage : 'review', patch);
  }

  check(graded && !round.solution);
  if (type === 'hint') {
    const level = round.hints.length + 1;
    check(level <= hints.length);
    const result = await ask(data, `${strategy}只给第 ${level} 级提示：${hints[level - 1]}。不要完整答案。格式：{"hint":"提示"}`);
    const hint = { level, text: required(result?.hint), at: ctx.now() };
    return update({ hints: [...round.hints, hint], hintLevel: level }, 'answer');
  }
  check(type === 'solution');
  const result = await ask({ question: round.question }, '给出完整答案和理由。格式：{"solution":"完整答案"}');
  return update({ solution: { text: required(result?.solution), at: ctx.now() } }, 'answer');
}

const panels = new WeakMap();

export function renderTutor(root, ctx) {
  panels.get(root)?.remove();
  const s = ctx.session;
  const panel = add(root, 'section');
  panels.set(root, panel);
  const unit = s.units.find(u => u.id === s.selectedId);
  if (!unit) {
    add(panel, 'p', '请先选择知识单元。');
    return;
  }
  const { history, round, review, due, active, last, graded, testing, strategy } = state(s, ctx.now());
  function add(parent, tag, text = '', cls = '') {
    const node = root.ownerDocument.createElement(tag);
    node.textContent = text;
    node.className = cls;
    parent.append(node);
    return node;
  }
  const row = (parent = panel) => add(parent, 'div', '', 'row');
  function button(parent, label, type, primary = false, fields = () => ({})) {
    const b = add(parent, 'button', label, primary ? 'primary' : '');
    b.type = 'button';
    b.addEventListener('click', () => ctx.run(async () => tutorAction(ctx, type, fields())));
  }
  const date = ms => new Date(ms).toLocaleString('zh-CN');
  const outcome = value => value == null ? '待确认' : value ? '正确' : '需修正';
  function record(parent, r) {
    add(parent, 'p', r.question);
    r.attempts.forEach((a, index) => {
      const f = a.feedback;
      add(parent, 'small', `${index ? `修订 ${index}` : '首答'} · 信心${a.confidence} · ${a.independent ? '独立' : '非独立'} · 提示 ${a.hintLevel} 级${a.sawSolution ? ' · 已看答案' : ''} · ${date(a.at)}`);
      add(parent, 'p', a.text);
      if (!f) return;
      const label = ['transfer', 'retest'].includes(r.kind) ? '迁移结果' : '正确性';
      add(parent, 'strong', `${label}：${outcome(f.correct)}${f.errorType ? ` · 错因：${errors[f.errorType]}` : ''}`);
      add(parent, 'p', `AI 反馈：${f.feedback}`);
      if (f.followUp) add(parent, 'p', f.followUp);
    });
    for (const h of r.hints) add(parent, 'p', `第 ${h.level} 级提示：${h.text}`);
    if (r.solution) {
      add(parent, 'p', `完整答案：${r.solution.text}`);
      add(parent, 'small', '看过答案后的修订仍需无提示复测。');
    }
  }

  add(panel, 'h2', `${active ? names[round.kind] : names.question} · ${unit.title}`);
  add(panel, 'small', `${goals[s.goal]} · 预计 5 至 10 分钟 · 回忆 → 反馈与修订 → 复述或迁移`);
  if (review) {
    add(panel, 'p', `第 7 天复测：${date(review.dueAt)}`);
    if (review.completedAt != null) {
      add(panel, 'p', `${date(review.completedAt)} 已完成 · ${review.independent ? '独立' : '非独立'}首答 · ${outcome(review.correct)}`);
    } else if (due && !testing) {
      if (!active || graded) button(row(), '开始第 7 天复测', 'retest', true);
      else add(panel, 'small', '复测已到期，请先完成或跳过当前练习。');
    }
  }
  add(panel, 'p', testing ? '请独立回答陌生变式。复测只记录首答成绩。' : strategy);
  if (!active) {
    if (round) add(panel, 'small', '已跳过，不计通过。');
    button(row(), '生成回忆题', 'question', true);
  } else {
    record(panel, round);
    if (last && !graded) {
      add(panel, 'small', '回答已保存，等待反馈。服务恢复后可手动重试。');
      button(row(), '请求反馈', 'feedback', true);
    } else {
      if (graded && !round.solution) {
        const help = row();
        if (round.hints.length < hints.length) button(help, `请求第 ${round.hints.length + 1} 级提示`, 'hint');
        button(help, '查看完整答案', 'solution');
      }
      const confidence = add(add(panel, 'label', '作答前信心 '), 'select');
      for (const level of ['', '低', '中', '高']) add(confidence, 'option', level || '请选择').value = level;
      const input = add(add(panel, 'label', last ? '修订回答' : '你的回答'), 'textarea');
      input.value = s.draft || '';
      input.addEventListener('input', () => ctx.draft(input.value));
      button(row(), last ? '提交修订' : '提交回答', 'submit', true,
        () => ({ text: input.value, confidence: confidence.value }));
    }
    if (graded) {
      const choices = row();
      button(choices, '费曼复述', 'teach');
      button(choices, '陌生迁移', 'transfer');
      button(choices, '再来一道回忆题', 'question');
      add(panel, 'small', '仅评价文字内容，代码未经运行。');
    }
    if (!testing || !last) button(row(), graded ? '跳过后续训练' : '跳过本题', 'skip');
  }
  if (round && !testing && (last || !active)) button(row(), '离线重练', 'redo');
  if (testing && !last) return;
  for (const past of history.slice().reverse()) {
    if (active && past === round) continue;
    const details = add(panel, 'details');
    const pending = past.attempts.length && !past.attempts.at(-1).feedback;
    add(details, 'summary', `${names[past.kind]} · ${date(past.at)}${past.skippedAt != null ? ' · 已跳过' : pending ? ' · 待反馈' : ''}`);
    record(details, past);
    if (pending && past.skippedAt == null && past.goal === s.goal) {
      button(row(details), '重试反馈', 'feedback', false, () => ({ roundId: past.id }));
    }
  }
}
