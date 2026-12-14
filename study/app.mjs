import {repository, backup, restore, markdown, needsRecall} from './session.mjs';
import {renderUnits} from './units.mjs';
import {renderTutor} from './tutor.mjs';
import {ask, renderPrivacy} from './privacy.mjs';

const storage = chrome.storage.local;
const db = repository(storage, navigator.locks);
const root = document.querySelector('#study');
const start = document.querySelector('#studyStart');
const status = document.createElement('div');
status.setAttribute('role','status');
const goals = {explain:'理解并解释', apply:'独立应用', verify:'发现错误并验证'};
const states = {active:'学习中', paused:'已暂停', completed:'已结束', abandoned:'已放弃'};
let current;
let busy = false;

function add(parent,tag,text='',cls='') {
  const item=document.createElement(tag);
  item.className=cls;
  item.textContent=text;
  parent.append(item);
  return item;
}
const row = parent => add(parent,'div','','row');
function button(parent,label,action,primary=false) {
  const btn=add(parent,'button',label,primary?'primary':'');
  btn.type='button';
  btn.onclick=()=>run(action);
  return btn;
}
function notice(text) {
  status.textContent=text;
  if (text) status.scrollIntoView({block:'nearest'});
}
async function run(action) {
  if (busy) return;
  busy=true;
  root.inert=true;
  notice('');
  try {
    await current?.pending;
    await action();
  } catch(error) {
    notice(error.message || '操作失败，请重试');
  } finally {
    busy=false;
    root.inert=false;
  }
}

const usageKey='ytd_study_usage';
async function usage(change={}) {
  return navigator.locks.request(usageKey,async()=>{
    const day=new Date().toLocaleDateString();
    const stored=(await storage.get(usageKey))[usageKey];
    const info=stored?.day===day ? stored : {day, count:0, tokens:0, unknown:0, limit:stored?.limit ?? 30};
    if (change.reserve) {
      if (info.count>=info.limit) throw Error('已达到今日教学请求上限，可继续本地练习和导出。');
      info.count++;
    }
    if (change.limit!=null) info.limit=change.limit;
    if (change.day===day) {
      if (Number.isSafeInteger(change.tokens)) info.tokens+=change.tokens;
      else info.unknown++;
    }
    if (Object.keys(change).length) await storage.set({[usageKey]:info});
    return info;
  });
}

function makeContext(session) {
  const ctx={session, now:Date.now, run, pending:Promise.resolve(),
    page:session.selectedId?'训练':'单元', recovery:needsRecall(session),
    seek(seconds) {
      if (start) return window.studySeek(seconds);
      return chrome.tabs.create({url:`https://www.youtube.com/watch?v=${session.videoId}&t=${Math.floor(seconds)}s`});
    },
    async request(payload) {
      if (current!==ctx) throw Error('会话已切换');
      const {day}=await usage({reserve:true});
      notice('正在等待导师回复…');
      let result;
      try {
        result=await chrome.runtime.sendMessage({action:'studyCompletion',...payload});
      } finally {
        await usage({day,tokens:result?.tokens});
        notice('');
      }
      if (current!==ctx) throw Error('会话已切换');
      if (!result?.value) throw Error(result?.error || '请求失败，请稍后重试。');
      return result.value;
    },
    ask:(...args)=>ask(ctx,...args),
    draft(text) {
      ctx.pending=ctx.pending.then(async()=>{
        ctx.session=await db.save(ctx.session,{draft:text});
      }).catch(err=>notice(err.message));
    },
    async save(patch) {
      if (current!==ctx) return;
      const old=ctx.session;
      const switching='selectedId' in patch && patch.selectedId!==old.selectedId;
      if (switching || patch.goal) {
        if (old.draft && !confirm('切换会清除当前未提交的草稿，继续吗？')) return;
        patch={...patch,draft:'',stage:'ready'};
      }
      if (patch.units && old.reviews.some(r=>!r.completedAt && !patch.units.some(u=>u.id===r.unitId))) {
        throw Error('请保留仍有待复测任务的单元。');
      }
      const next=await db.save(old,patch);
      if (current!==ctx) return;
      ctx.session=next;
      if (switching) ctx.page=next.selectedId?'训练':'单元';
      if (patch.recovery) ctx.recovery=false;
      render(ctx);
    },
  };
  return ctx;
}

function exportsFor(parent,s) {
  for (const [name,ext,format] of [['Markdown','md',markdown],['JSON','json',backup]]) {
    button(parent,`导出 ${name}`,()=>{
      const record=current?.session ?? s;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([format(record)],{type:'text/plain;charset=utf-8'}));
      link.download=`${record.videoId}-learning.${ext}`;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    });
  }
}

function recovery(ctx) {
  const s=ctx.session;
  add(root,'h2','回来先回忆一下');
  const input=add(add(root,'label','用 30 至 60 秒说说你还记得什么？'),'textarea');
  const finish=skipped=>{
    if (!skipped && !input.value.trim()) throw Error('请填写回忆或选择跳过');
    return ctx.save({status:'active',recovery:[...s.recovery,{at:Date.now(),skipped,text:skipped?'':input.value}]});
  };
  button(root,'提交回忆并继续',()=>finish(false),true);
  button(root,'跳过检查',()=>finish(true));
}

function render(ctx) {
  const s=ctx.session;
  root.replaceChildren(status);
  add(root,'div',`深度学习   /   ${states[s.status]}   ·   ${s.rounds.length} 次练习`,'eyebrow');
  add(root,'h1',s.title || s.videoId);
  if (!start) button(root,'返回学习中心',home);
  if (ctx.recovery) recovery(ctx);
  else if (s.status!=='active') button(root,'继续学习',()=>ctx.save({status:'active'}),true);
  else {
    const select=add(add(root,'label','目标 '),'select');
    for (const [value,title] of Object.entries(goals)) add(select,'option',title).value=value;
    select.value=s.goal;
    select.onchange=()=>run(()=>ctx.save({goal:select.value}));
    const tabs=row(root);
    for (const page of ['单元','训练','导师与档案']) {
      button(tabs,page,()=>{ctx.page=page; render(ctx);},ctx.page===page);
    }
    const body=add(root,'div');
    if (ctx.page==='单元') {
      add(body,'small','预计 30 至 60 分钟 · 划分单元 → 回忆与反馈 → 复述或迁移');
      const options=row(body);
      const ready=s.units.filter(u=>!u.pending);
      const here=ready.find(u=>u.start<=s.position && u.end>s.position);
      if (here) button(options,'当前位置开始',()=>ctx.save({selectedId:here.id}).then(()=>{ctx.page='训练';render(ctx);}));
      if (ready.length) button(options,'从首单元开始',async()=>{
        await ctx.save({selectedId:ready[0].id});
        if(ctx.session.selectedId===ready[0].id){ctx.page='训练';render(ctx);await ctx.seek(ready[0].start);}
      });
      renderUnits(body,ctx);
    } else if (ctx.page==='导师与档案') renderPrivacy(body,ctx);
    else if (s.units.some(u=>u.id===s.selectedId&&!u.pending)) renderTutor(body,ctx);
    else add(body,'p','请选择一个已确认的知识单元。');
  }
  const tools=add(root,'section');
  const actions=row(tools);
  if (start) button(actions,'专注训练',()=>chrome.tabs.create({url:chrome.runtime.getURL(`study/index.html#${s.videoId}`)}));
  button(actions,'回看上次位置',()=>ctx.seek(s.position));
  exportsFor(row(tools),s);
  if (s.status==='active') {
    button(tools,'保存并暂停',async()=>{
      const position=start?(await window.studyVideo()).position:s.position;
      await ctx.save({status:'paused',position});
    });
    button(tools,'结束并保存',()=>ctx.save({status:'completed'}));
    button(tools,'放弃',()=>confirm('放弃会话并保留已有记录？')&&ctx.save({status:'abandoned'}));
  }
  const weak=[...s.rounds].reverse().find(r=>r.attempts.some(a=>!a.feedback?.correct||!a.independent)&&s.units.some(u=>u.id===r.unitId));
  if(weak && !ctx.recovery) button(tools,'从薄弱点继续',async()=>{
    ctx.page='训练'; await ctx.save({selectedId:weak.unitId,status:'active'});
  });
  const reminders=add(add(tools,'label','轻度复测提醒 '),'input');
  reminders.type='checkbox'; reminders.checked=s.reminders;
  reminders.onchange=()=>run(()=>ctx.save({reminders:reminders.checked}));
  for(const r of s.reviews.filter(r=>!r.completedAt && r.dueAt<=Date.now())) {
    if(s.reminders) button(tools,`复测已到期 · ${s.units.find(u=>u.id===r.unitId)?.title}`,async()=>{
      ctx.page='训练';await ctx.save({selectedId:r.unitId,status:'active'});
    });
  }
  const meter=add(tools,'small');
  usage().then(info=>{meter.textContent=`今日教学请求 ${info.count}/${info.limit} · 已知 ${info.tokens} tokens · 费用未知`;});
}

function open(s) {
  current=makeContext(s);
  render(current);
}
async function home() {
  current=null;
  history.replaceState(null,'',location.pathname);
  root.replaceChildren(status);
  add(root,'h1','学习中心');
  const records=await db.list();
  const info=await usage();
  const limit=add(add(root,'label','每日教学请求上限 '),'input');
  limit.type='number';limit.min='0';limit.value=info.limit;
  button(root,'保存上限',async()=>{
    if (!Number.isSafeInteger(limit.valueAsNumber)||limit.valueAsNumber<0) throw Error('请输入非负整数');
    await usage({limit:limit.valueAsNumber});notice('已保存');
  });
  add(root,'small',`今日 ${info.count} 次 · 已知 ${info.tokens} tokens · ${info.unknown} 次用量未知 · 费用未知`);
  const file=add(add(root,'label','导入学习会话 '),'input');
  file.type='file';file.accept='.json';
  file.onchange=()=>run(async()=>{
    if (!file.files.length) return;
    const imported=restore(await file.files[0].text());
    const previous=records.find(r=>r.videoId===imported.videoId);
    if(previous) throw Error('同一视频已有会话，请先备份并删除旧会话。');
    open(await db.open(imported));
  });
  add(root,'h2',`最近学习 · ${records.length}`);
  for(const s of records) {
    const item=add(root,'article');
    add(item,'h3',s.title || s.videoId);
    add(item,'small',`${states[s.status]} · ${s.rounds.length} 次练习 · ${new Date(s.updatedAt).toLocaleString()}`);
    for(const review of s.reviews) {
      const state=review.completedAt?'已复测':review.dueAt<=Date.now()?'复测已到期':'待复测';
      add(item,'p',`${state} · ${new Date(review.dueAt).toLocaleDateString()} · ${s.units.find(u=>u.id===review.unitId)?.title || ''}`);
    }
    button(item,'继续学习',()=>open(s),true);
    exportsFor(item,s);
    button(item,'删除记录',async()=>{
      if(confirm('删除此视频的学习记录？普通笔记不受影响。')){await db.remove(s);await home();}
    });
  }
}

function exit() {
  current=null;
  document.querySelector('dialog[open]')?.close();
  root.hidden=true;
  root.replaceChildren();
  document.body.classList.remove('studying');
  start.textContent='进入深度学习';
}
if (start) {
  document.addEventListener('studyExit',exit);
  start.onclick=()=>{
    if(!root.hidden) return exit();
    document.body.classList.add('studying');
    start.textContent='返回普通观看';
    root.hidden=false;
    root.replaceChildren(status);
    run(async()=>{
      const record=await db.open(await window.studyVideo());
      if(!root.hidden) open(record);
    });
  };
} else {
  root.append(status);
  run(async()=>{
    const record=(await db.list()).find(s=>s.videoId===location.hash.slice(1));
    if(record) open(record); else await home();
  });
}
