import {FILM_STAGES,filmPhase,phaseText,renderStats,renderColonyFrame} from './colony-film.js?v=scout-flight';

const titles = {
  zh: ['初始化与连接','从首批样本建立区域','结算已有反馈','雇佣蜂比较中心','侦察蜂替换停滞区域','观察蜂分配名额','整批撒点并接入搜索'],
  en: ['Initialize and connect','Establish regions from the first batch','Settle eligible feedback','Employed bees compare centers','Scouts replace a stagnant region','Onlookers allocate slots','Draw a batch and resume search'],
};
const labels = {
  zh:{play:'播放',pause:'暂停',replay:'重播',prev:'上一阶段',next:'下一阶段',error:'影片未能载入。',open:'单独打开影片'},
  en:{play:'Play',pause:'Pause',replay:'Replay',prev:'Previous chapter',next:'Next chapter',error:'The film could not be loaded.',open:'Open the film'},
};
const strokes = {
  play:'<path d="M6.5 3.5 16.5 10l-10 6.5z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M7 4v12m6-12v12" stroke-width="3"/>',
  prev:'<path d="M17 10H3m6-6-6 6 6 6"/>',
  next:'<path d="M3 10h14m-6-6 6 6-6 6"/>',
};
const icon = key => '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+strokes[key]+'</svg>';
const duration = FILM_STAGES.at(-1).end;
const language = () => window.siteLang==='zh'?'zh':'en';
export const filmUrl = lang => new URL('../assets/film/hbt-colony-'+lang+'.mp4',import.meta.url).href;
export const chapterTitle = index => titles[language()][index];

export function createFilmPlayer(host,{method=false,onChapterChange}={}) {
  host.innerHTML = `<div class="colony-player">
    <div class="cf-screen"><canvas class="cf-frame" width="1332" height="1200" role="img"></canvas>
      <div class="cf-error" hidden><span></span> <a target="_blank" rel="noopener"></a></div>
    </div>
    <div class="cf-controls">
      <div class="cf-transport"><button type="button" class="cf-prev">${icon('prev')}</button>
        <button type="button" class="cf-play"></button><button type="button" class="cf-next">${icon('next')}</button></div>
      <div class="cf-steps" role="group">${FILM_STAGES.map(({id})=>
        `<button type="button" data-step="${id}">${id+1}</button>`).join('')}</div>
      <output class="cf-count"></output>
    </div>
    <div class="cf-caption"><div class="cf-copy"><strong></strong><p></p></div><canvas class="cf-stats" width="520" height="296" aria-hidden="true"></canvas></div></div>`;
  const find = selector=>host.querySelector(selector);
  const canvas=find('.cf-frame'),play=find('.cf-play');
  const prev=find('.cf-prev'),next=find('.cf-next');
  const steps=find('.cf-steps');
  const ctx=canvas.getContext('2d',{alpha:false});
  const stats=find('.cf-stats').getContext('2d');
  let lang=language(),stage=-1,lastProgress=-1,position=0,running=false,rate=2,raf=0;
  let lastTick=null,lastFrame=-1;
  function label(el,name){el.setAttribute('aria-label',name);el.title=name;}
  function controls(){
    const w=labels[lang];
    const action=running?w.pause:position>=duration?w.replay:w.play;
    play.innerHTML=icon(running?'pause':'play')+action;
    label(play,action);
    label(prev,w.prev);
    label(next,w.next);
    steps.setAttribute('aria-label',lang==='zh'?'选择步骤':'Choose a step');
    for(const button of steps.children){
      const index=Number(button.dataset.step);
      label(button,(index+1)+' · '+titles[lang][index]);
      button.setAttribute('aria-pressed',String(index===stage));
    }
    find('.cf-count').textContent=(stage+1)+' / '+FILM_STAGES.length;
    const error=find('.cf-error');
    error.hidden=!!ctx;
    error.querySelector('span').textContent=w.error;
    error.querySelector('a').textContent=w.open;error.querySelector('a').href=filmUrl(lang);
  }
  function paint(force=false){
    const t=position;
    const frameNumber=Math.floor(t*24);
    if(ctx&&(force||frameNumber!==lastFrame)){
      renderColonyFrame(ctx,t,{lang});
      lastFrame=frameNumber;
    }
    const idx=FILM_STAGES.findLastIndex(s=>s.start<=t);
    const changed=stage!==idx||force;
    const part=filmPhase(idx,t);
    if(changed||part!==lastProgress) find('.cf-caption p').textContent=phaseText(lang,idx,part);
    if(stats)renderStats(stats,t,idx,lang);
    if(changed){
      stage=idx;
      find('.cf-caption strong').textContent=titles[lang][idx];
      canvas.setAttribute('aria-label','HBT* · '+titles[lang][idx]);
      prev.disabled=idx===0;next.disabled=idx===FILM_STAGES.length-1;
      controls();
      onChapterChange?.(idx);
    }
    // Notify the architecture only when a relevant pseudocode segment changes.
    if(method&&(changed||part!==lastProgress))window.dispatchEvent(new CustomEvent('bee:active-stage',{detail:{stage:idx,part}}));
    lastProgress=part;
  }
  function frame(now){
    if(lastTick!==null)position=Math.min(duration,position+Math.min(now-lastTick,100)*rate/1000);
    lastTick=now;
    paint();
    if(position<duration)raf=requestAnimationFrame(frame);
    else pause();
  }
  function pause(){
    running=false;
    lastTick=null;
    cancelAnimationFrame(raf);
    controls();
  }
  function start(){
    if(!ctx||running)return;
    window.dispatchEvent(new CustomEvent('bee:play-film',{detail:host}));
    if(position>=duration)seekTo(0);
    running=true;
    controls();
    raf=requestAnimationFrame(frame);
  }
  function toggle(){
    if(running)pause();
    else start();
  }
  function seekTo(t){
    position=Math.max(0,Math.min(duration,t));
    lastTick=null;
    lastFrame=-1;
    paint();controls();
  }
  function seekChapter(index,playNow=true){
    if(!FILM_STAGES[index])return;
    seekTo(FILM_STAGES[index].start);
    if(playNow)start();
  }
  canvas.addEventListener('click',toggle);
  play.addEventListener('click',toggle);
  prev.addEventListener('click',()=>seekChapter(stage-1,running));
  next.addEventListener('click',()=>seekChapter(stage+1,running));
  steps.addEventListener('click',event=>{
    const button=event.target.closest('[data-step]');
    if(button)seekChapter(Number(button.dataset.step),running);
  });
  window.addEventListener('site:language',()=>{lang=language();paint(true);controls();});
  window.addEventListener('bee:play-film',e=>{if(e.detail!==host){pause();}});
  if(method)window.addEventListener('bee:seek-stage',e=>{
    if(Number.isFinite(e.detail.time)){seekTo(e.detail.time);start();}
    else seekChapter(e.detail.stage);
  });
  paint(true);controls();
  if(method){
    const visibility = new IntersectionObserver(([entry])=>{
      if(entry.intersectionRatio >= 0.5) start();
      else if(!entry.isIntersecting && running) pause();
    },{threshold:[0,0.5]});
    visibility.observe(canvas);
  }
  return {seekChapter};
}
