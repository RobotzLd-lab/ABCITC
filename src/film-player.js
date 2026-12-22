import {chapters,FILM_STAGES,filmPhase,phaseText,renderStats,renderColonyFrame} from './colony-film.js?v=lab1';

const titles = {
  zh: ['初始化与连接','从首批样本建立区域','结算已有反馈','雇佣蜂比较中心','侦察蜂替换停滞区域','观察蜂分配名额','逐槽撒点并接入搜索'],
  en: ['Initialize and connect','Establish regions from the first batch','Settle eligible feedback','Employed bees compare centers','Scouts replace a stagnant region','Onlookers allocate slots','Draw points and resume search'],
};
const labels = {
  zh:{play:'播放',pause:'暂停',replay:'重播',prev:'上一阶段',next:'下一阶段',seek:'影片进度',expand:'全屏播放',shrink:'退出全屏',speed:'播放速度',error:'影片未能载入。',open:'单独打开影片'},
  en:{play:'Play',pause:'Pause',replay:'Replay',prev:'Previous chapter',next:'Next chapter',seek:'Film position',expand:'Enter full screen',shrink:'Exit full screen',speed:'Playback speed',error:'The film could not be loaded.',open:'Open the film'},
};
const strokes = {
  play:'<path d="M6.5 3.5 16.5 10l-10 6.5z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M7 4v12m6-12v12" stroke-width="3"/>',
  prev:'<path d="M4.5 4v12m11-12-8 6 8 6z"/>',
  next:'<path d="M15.5 4v12m-11-12 8 6-8 6z"/>',
  expand:'<path d="M7 3H3v4m10-4h4v4M3 13v4h4m10-4v4h-4"/>',
  shrink:'<path d="M3 7h4V3m6 0v4h4M7 17v-4H3m14 0h-4v4"/>',
};
const icon = key => '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+strokes[key]+'</svg>';

const duration = FILM_STAGES.at(-1).end;
const clock = seconds => Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
const language = () => window.siteLang==='zh'?'zh':'en';
export const filmUrl = lang => new URL('../assets/film/abcitc-colony-'+lang+'.mp4',import.meta.url).href;
export const chapterTitle = index => titles[language()][index];

export function createFilmPlayer(host,{method=false,onChapterChange}={}) {
  host.innerHTML = `<div class="colony-player">
    <div class="cf-screen"><canvas class="cf-frame" width="1332" height="1200" role="img"></canvas>
      <button type="button" class="cf-overlay">${icon('play')}<b></b></button>
      <div class="cf-error" hidden><span></span> <a target="_blank" rel="noopener"></a></div>
    </div>
    <div class="cf-controls">
      <div class="cf-transport"><button type="button" class="cf-prev">${icon('prev')}</button>
        <button type="button" class="cf-play"></button><button type="button" class="cf-next">${icon('next')}</button></div>
      <div class="cf-track"><div aria-hidden="true" class="cf-ticks">${chapters.slice(1).map(start=>'<i style="left:'+start/duration*100+'%"></i>').join('')}</div>
        <input type="range" min="0" max="${duration}" step="0.05" value="0" class="cf-seek"></div>
      <output class="cf-clock"></output><button type="button" class="cf-speed">2×</button><button type="button" class="cf-expand"></button>
    </div>
    <div class="cf-caption"><div class="cf-copy"><strong></strong><p></p></div><canvas class="cf-stats" width="520" height="296" aria-hidden="true"></canvas></div></div>`;
  const find = selector=>host.querySelector(selector);
  const shell=find('.colony-player'),canvas=find('.cf-frame'),overlay=find('.cf-overlay'),play=find('.cf-play'),range=find('.cf-seek');
  const prev=find('.cf-prev'),next=find('.cf-next'),speed=find('.cf-speed'),expand=find('.cf-expand');
  const ctx=canvas.getContext('2d',{alpha:false});
  const stats=find('.cf-stats').getContext('2d');
  let pointer=null,resumeAfterScrub=false;
  let lang=language(),stage=-1,lastProgress=-1,position=0,running=false,rate=1.5,lastClock='',raf=0;
  let lastTick=null,lastFrame=-1;
  function label(el,name){el.setAttribute('aria-label',name);el.title=name;}
  function controls(){
    const w=labels[lang];
    const action=running?w.pause:position>=duration?w.replay:w.play;
    play.innerHTML=icon(running?'pause':'play');label(play,action);
    overlay.hidden=!ctx||running||(position<duration&&position>.12);
    overlay.querySelector('b').textContent=action;label(overlay,action);
    label(prev,w.prev);label(next,w.next);label(range,w.seek);
    label(speed,w.speed+' · '+rate+'×');speed.textContent=rate+'×';
    const full=document.fullscreenElement===shell;
    expand.innerHTML=icon(full?'shrink':'expand');label(expand,full?w.shrink:w.expand);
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
    const step=chapters.findLastIndex(start=>start<=t);
    prev.disabled=step===0;next.disabled=step===chapters.length-1;
    const changed=stage!==idx||force;
    const part=filmPhase(idx,t);
    if(changed||part!==lastProgress) find('.cf-caption p').textContent=phaseText(lang,idx,part);
    if(stats)renderStats(stats,t,idx,lang);
    if(changed){
      stage=idx;
      find('.cf-caption strong').textContent=titles[lang][idx];
      canvas.setAttribute('aria-label','ABCITC* · '+titles[lang][idx]);

      onChapterChange?.(idx);
    }
    // Notify the architecture only when a relevant pseudocode segment changes.
    if(method&&(changed||part!==lastProgress))window.dispatchEvent(new CustomEvent('bee:active-stage',{detail:{stage:idx,part}}));
    lastProgress=part;
    if(pointer===null)range.value=t;
    host.style.setProperty('--cf-position',(100*t/duration)+'%');
    const time=clock(t)+' / '+clock(duration);
    if(time!==lastClock||force){lastClock=time;find('.cf-clock').textContent=time;range.setAttribute('aria-valuetext',time);}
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
    if(!ctx||running||pointer!==null)return;
    window.dispatchEvent(new CustomEvent('bee:play-film',{detail:host}));
    if(position>=duration)seekTo(0);
    running=true;
    if(method)paint(true);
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
  canvas.addEventListener('click',toggle);overlay.addEventListener('click',toggle);play.addEventListener('click',toggle);
  function jump(delta){
    const i=chapters.findLastIndex(start=>start<=position);
    seekTo(chapters[i+delta]);start();
  }
  prev.addEventListener('click',()=>jump(-1));next.addEventListener('click',()=>jump(1));
  range.addEventListener('pointerdown',event=>{
    if(event.button!==0||pointer!==null)return;
    pointer=event.pointerId;
    range.setPointerCapture(pointer);
    resumeAfterScrub=running;
    pause();
  });
  range.addEventListener('input',()=>seekTo(Number(range.value)));
  function finishScrub(event){
    if(event.pointerId!==pointer)return;
    pointer=null;
    seekTo(Number(range.value));
    if(resumeAfterScrub&&position<duration)start();
    resumeAfterScrub=false;
  }
  for(const event of ['pointerup','pointercancel','lostpointercapture'])range.addEventListener(event,finishScrub);
  speed.addEventListener('click',()=>{const rates=[1,1.5,2,.75];rate=rates[(rates.indexOf(rate)+1)%rates.length];controls();});
  expand.addEventListener('click',async()=>{
    if(document.fullscreenElement===shell){await document.exitFullscreen();return;}
    if(shell.requestFullscreen){try{await shell.requestFullscreen();return;}catch{}}
    window.open(filmUrl(lang),'_blank','noopener');
  });
  document.addEventListener('fullscreenchange',controls);
  window.addEventListener('site:language',()=>{lang=language();paint(true);controls();});
  window.addEventListener('bee:play-film',e=>{if(e.detail!==host){resumeAfterScrub=false;pause();}});
  if(method)window.addEventListener('bee:seek-stage',e=>{
    if(Number.isFinite(e.detail.time)){seekTo(e.detail.time);start();}
    else seekChapter(e.detail.stage);
  });
  if(method)new IntersectionObserver(([entry])=>{
    if(!entry.isIntersecting && !document.fullscreenElement)pause();
  }).observe(host);
  paint(true);controls();
  return {seekChapter};
}
