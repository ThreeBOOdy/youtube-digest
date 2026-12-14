const KEY = 'ytd_learning_sessions_v2';
const VERSION = 1;

function clone(value) {
  return value == null ? value : structuredClone(value);
}

function idFor(videoId) {
  return `learning-${videoId}`;
}

function base(input) {
  const now = Date.now();
  return {
    version: VERSION,
    id: idFor(input.videoId),
    instance: input.instance || crypto.randomUUID(),
    videoId: input.videoId,
    title: input.title || '',
    goal: input.goal || 'explain',
    stage: input.stage || 'ready',
    status: input.status || 'active',
    position: Number.isFinite(input.position) ? input.position : 0,
    segments: clone(input.segments || []),
    units: clone(input.units || []),
    selectedId: input.selectedId || null,
    draft: input.draft || '',
    rounds: clone(input.rounds || []),
    reviews: clone(input.reviews || []),
    memories: clone(input.memories || []),
    reports: clone(input.reports || []),
    material: input.material || '',
    recovery: clone(input.recovery || []),
    reminders: input.reminders ?? true,
    sendUnit: typeof input.sendUnit === 'boolean' ? input.sendUnit : null,
    updatedAt: input.updatedAt || now,
    revision: input.revision || 0,
  };
}

export function repository(storage, locks = { request: (_, run) => run() }) {
  async function readAll() {
    const result = await storage.get(KEY);
    return result?.[KEY] || {};
  }
  async function writeAll(value) {
    await storage.set({[KEY]: value});
  }
  return {
    async open(input) {
      return locks.request(KEY, async () => {
        const all = await readAll();
        const existing = all[idFor(input.videoId)];
        const session = base(existing || input);
        const hydrate = existing && !session.segments.length && input.segments?.length;
        if (hydrate) { session.segments = clone(input.segments); session.revision++; }
        if (!existing || hydrate) {
          all[session.id] = session;
          await writeAll(all);
        }
        return clone(session);
      });
    },
    async save(previous, patch) {
      return locks.request(KEY, async () => {
        const all = await readAll();
        const current = all[previous.id];
        if (!current || current.instance !== previous.instance || current.revision !== previous.revision) {
          throw new Error('学习会话已更新，请重新打开后再保存。');
        }
        const next = base({...current, ...clone(patch), videoId: current.videoId, instance: current.instance,
          revision: current.revision + 1, updatedAt: Date.now()});
        all[next.id] = next;
        await writeAll(all);
        return clone(next);
      });
    },
    async list() {
      return Object.values(await readAll()).map(clone).sort((a,b) => b.updatedAt - a.updatedAt);
    },
    async remove(session) {
      return locks.request(KEY, async () => {
        const all = await readAll();
        if (all[session.id]?.instance !== session.instance || all[session.id].revision !== session.revision) {
          throw new Error('学习会话已更新或不存在。');
        }
        delete all[session.id];
        await writeAll(all);
      });
    },
  };
}

export function needsRecall(session, now = Date.now()) {
  return session.status !== 'completed' && now - session.updatedAt >= 24 * 60 * 60 * 1000;
}

export function backup(session) {
  return JSON.stringify({type:'youtube-digest-learning-session',version:VERSION,session:base(session)}, null, 2);
}

export function restore(text) {
  const parsed = JSON.parse(text);
  if (parsed?.type !== 'youtube-digest-learning-session' || parsed.version !== VERSION || !parsed.session?.videoId) {
    throw new Error('学习会话备份格式不受支持。');
  }
  const s=parsed.session;
  const list=(items,check)=>Array.isArray(items)&&items.every(item=>item && typeof item==='object' && check(item));
  if (!/^[\w-]{6,20}$/.test(s.videoId) || !['explain','apply','verify'].includes(s.goal) ||
      !list(s.segments,x=>Number.isFinite(x.start)&&typeof x.text==='string') ||
      !list(s.units,u=>typeof u.id==='string'&&typeof u.title==='string'&&Number.isInteger(u.first)&&Number.isInteger(u.last)&&u.last>=u.first&&s.segments[u.first]?.start===u.start&&Number.isFinite(u.end)&&s.segments[u.last]) ||
      !list(s.rounds,r=>typeof r.question==='string'&&list(r.attempts,a=>typeof a.text==='string')&&list(r.hints,()=>true)) ||
      !list(s.reviews,r=>Number.isFinite(r.dueAt)) || !list(s.memories,m=>typeof m.text==='string') ||
      !list(s.reports,()=>true)|| !list(s.recovery,()=>true)) throw Error('备份内容损坏');
  return base({...s,sendUnit:false,instance:crypto.randomUUID()});
}

export function markdown(session) {
  const lines = [`# ${session.title || 'YouTube 学习会话'}`, '', `- 视频：${session.videoId}`, `- 目标：${session.goal}`, `- 阶段：${session.stage}`, `- 状态：${session.status}`, ''];
  if (session.units?.length) lines.push('## 知识单元', '', ...session.units.map(unit => `- ${unit.title} (${unit.start}s-${unit.end}s)`), '');
  if (session.rounds?.length) {
    lines.push('## 学习证据', '');
    session.rounds.forEach((round, index) => {
      lines.push(`### ${index + 1}. ${round.question}`, '', `单元：${round.unitId} · ${round.kind}`);
      for(const a of round.attempts) lines.push(`- ${a.independent?'独立':'辅助'}回答：${a.text}`,`  - 反馈：${JSON.stringify(a.feedback ?? '待评价')}`);
      for(const h of round.hints) lines.push(`- 提示：${h.text}`);
    });
  }
  const url=`https://www.youtube.com/watch?v=${session.videoId}`;
  lines.push('## 课程来源',url,...session.units.map(u=>`- [${u.title}](${url}&t=${Math.floor(u.start)}s)`),
    '## 第 7 天复测',...session.reviews.map(r=>`- ${new Date(r.dueAt).toLocaleDateString()} · ${r.completedAt?'已完成':'待复测'} · ${r.unitId}`),
    '## 学习记录', ...session.memories.map(m=>`- ${m.status} · ${m.source} · ${m.text}`),session.draft);
  return lines.join('\n');
}
