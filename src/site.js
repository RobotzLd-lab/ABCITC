const root = document.documentElement;
const header = document.querySelector('.topbar');
const menu = document.querySelector('#menu');
const langButton = document.querySelector('#lang');
const films = [...document.querySelectorAll('.film')];
const filmOrder = films.map(film => film.dataset.platform);
const toggle = document.querySelector('#film-toggle');
const mediaSection = document.querySelector('.hero-media');
const heroTitle = document.querySelector('#hero-title');
const heroBee = heroTitle.querySelector('.bee-glyph');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const footage = document.createElement('video');
const platforms = {
  r1pro: {name:'Galaxea R1 Pro', dim:'18D', en:'Cabinet transfer', zh:'柜内跨层搬运'},
  g1: {name:'Unitree G1', dim:'14D', en:'Display gap retrieval', zh:'显示屏夹缝取物'},
  agilex_dual_arm: {name:'AgileX Dual-Arm', dim:'12D', en:'Loading box', zh:'半开盖实验箱装载'}
};
let selected = 'r1pro';
let wantsPlayback = !reduceMotion.matches;
let heroVisible = false;
let beeTimer;
let locale = 'en';
try { if (localStorage.getItem('hbt-language') === 'zh') locale = 'zh'; } catch {}
const requestedLang = new URLSearchParams(location.search).get('lang');
if (requestedLang === 'en' || requestedLang === 'zh') locale = requestedLang;
const tx = (en,zh) => window.siteLang === 'zh' ? zh : en;

footage.muted = true;
footage.playsInline = true;
footage.preload = 'metadata';
footage.setAttribute('aria-hidden','true');
footage.tabIndex = -1;
footage.disablePictureInPicture = true;

function updatePlayControl() {
  const playing = !footage.paused;
  toggle.classList.toggle('is-playing',playing);
  toggle.setAttribute('aria-label',playing ? tx('Pause footage','暂停影像') : tx('Play footage','播放影像'));
}
function updateHero() {
  const platform = platforms[selected];
  document.querySelector('#film-name').textContent = platform.name;
  document.querySelector('#film-task').textContent = platform[window.siteLang];
  document.querySelector('#film-dimension').textContent = platform.dim;
  document.querySelector('#filmstrip').setAttribute('aria-label',tx('Choose a robot','选择机器人'));
  for (const film of films) {
    const robot = platforms[film.dataset.platform];
    film.setAttribute('aria-label',robot.name + ' · ' + robot[window.siteLang]);
  }
  updatePlayControl();
}
function matchPlayback() {
  if (wantsPlayback && heroVisible && !document.hidden) {
    footage.play().catch(updatePlayControl);
  } else { footage.pause(); }
}
function useFilm(id) {
  const source = './assets/hardware/' + id + '-hero-loop.mp4';
  const sameSource = footage.getAttribute('src') === source;
  selected = id;
  for (const film of films) {
    const active = film.dataset.platform === id;
    film.classList.toggle('active',active);
    if (!active || !sameSource) film.classList.remove('has-frame');
    film.setAttribute('aria-pressed',String(active));
    if (active) film.append(footage);
  }
  if (sameSource) {
    if (footage.readyState > 0) footage.currentTime = 0;
  } else {
    footage.src = source;
    footage.load();
  }
  document.querySelector('#film-clock').textContent = '0:00';
  mediaSection.style.setProperty('--played','0');
  updateHero();
  matchPlayback();
}
films.forEach((film,index) => {
  film.addEventListener('click',() => useFilm(film.dataset.platform));
  film.addEventListener('keydown',event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    const next = films[(index + (event.key === 'ArrowRight' ? 1 : -1) + films.length) % films.length];
    next.focus(); useFilm(next.dataset.platform);
  });
});
toggle.addEventListener('click',() => {wantsPlayback = footage.paused;matchPlayback();});
document.querySelector('#hardware-link').addEventListener('click',async () => {
  const platform = selected;
  await hardwareReady;
  window.dispatchEvent(new CustomEvent('site:platform',{detail:platform}));
});
footage.addEventListener('loadeddata',() => {
  if (footage.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) footage.parentElement?.classList.add('has-frame');
});
footage.addEventListener('ended',() => {
  if (footage.ended && wantsPlayback) useFilm(filmOrder[(filmOrder.indexOf(selected) + 1) % filmOrder.length]);
});
footage.addEventListener('play',updatePlayControl);
footage.addEventListener('pause',updatePlayControl);
footage.addEventListener('timeupdate',() => {
  const t = Math.floor(footage.currentTime || 0);
  document.querySelector('#film-clock').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2,'0');
  mediaSection.style.setProperty('--played',String(footage.duration ? footage.currentTime / footage.duration : 0));
});
new IntersectionObserver(entries => {
  heroVisible = entries[0].isIntersecting; matchPlayback();
}).observe(mediaSection);
function shakeHeroBee() {
  if (reduceMotion.matches || document.hidden) return;
  heroBee.classList.add('bee-wiggling');
  const [animation] = heroBee.getAnimations();
  if (!animation) return;
  animation.currentTime = 0;
  animation.play();
}
function scheduleHeroBee() {
  clearInterval(beeTimer);
  if (heroTitle.classList.contains('bee-in-view') && !reduceMotion.matches && !document.hidden) {
    beeTimer = setInterval(shakeHeroBee, 5000);
  }
}
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) {
    heroTitle.classList.remove('bee-in-view');
    heroBee.classList.remove('bee-wiggling');
  } else if (entry.intersectionRatio >= .7 && !heroTitle.classList.contains('bee-in-view')) {
    heroTitle.classList.add('bee-in-view');
    shakeHeroBee();
  } else return;
  scheduleHeroBee();
}, {rootMargin: '-60px 0px 0px', threshold: [0, .7]}).observe(heroTitle);
heroBee.closest('a').addEventListener('pointerenter', event => {
  if (event.pointerType !== 'mouse') return;
  shakeHeroBee();
  scheduleHeroBee();
});
document.addEventListener('visibilitychange',() => {
  matchPlayback();
  scheduleHeroBee();
});
reduceMotion.addEventListener('change',event => {
  wantsPlayback = !event.matches;
  matchPlayback();
  scheduleHeroBee();
});

function setLanguage(lang) {
  window.siteLang = lang;
  root.lang = lang === 'zh' ? 'zh-CN' : 'en';
  for (const el of document.querySelectorAll('[data-en][data-zh]')) el.textContent = el.dataset[lang];
  langButton.title = tx('切换为中文','Switch to English');
  langButton.setAttribute('aria-label',tx('切换为中文','Switch to English'));
  document.querySelector('#site-nav').setAttribute('aria-label',tx('Sections','网站导航'));
  menu.setAttribute('aria-label',tx('Navigation menu','导航菜单'));
  document.querySelector('#copy-status').textContent = '';
  updateHero();
  window.dispatchEvent(new Event('site:language'));
}
setLanguage(locale);
langButton.addEventListener('click',() => {
  const lang = window.siteLang === 'en' ? 'zh' : 'en';
  try {localStorage.setItem('hbt-language',lang);} catch {}
  const url = new URL(location.href);
  url.searchParams.set('lang',lang);
  history.replaceState(null,'',url);
  setLanguage(lang);
});
useFilm(filmOrder[0]);

function closeMenu() {header.classList.remove('menu-open');menu.setAttribute('aria-expanded','false');}
menu.addEventListener('click',() => {
  const open = header.classList.toggle('menu-open');menu.setAttribute('aria-expanded',String(open));
});
document.querySelectorAll('#site-nav a').forEach(link => link.addEventListener('click',closeMenu));
document.addEventListener('keydown',event => { if(event.key === 'Escape' && header.classList.contains('menu-open')) {closeMenu();menu.focus();} });
document.addEventListener('click',event => {if(!header.contains(event.target)) closeMenu();});
const anchors = [...document.querySelectorAll('#site-nav a')];
let scheduled = false;
function trackReading() {
  const mark = header.offsetHeight + Math.min(innerHeight * .3,200);
  let current = anchors[0];
  for (const anchor of anchors) {
    const target = document.querySelector(anchor.hash);
    if (target.getBoundingClientRect().top <= mark) current = anchor;
  }
  for (const anchor of anchors) {
    if (anchor === current) anchor.setAttribute('aria-current','location'); else anchor.removeAttribute('aria-current');
  }
  root.style.setProperty('--read',String(scrollY / Math.max(1,document.documentElement.scrollHeight-innerHeight)));
  scheduled = false;
}
function scheduleReading(){if(!scheduled){scheduled=true;requestAnimationFrame(trackReading);}}
addEventListener('scroll',scheduleReading,{passive:true});addEventListener('resize',scheduleReading);
document.querySelector('#copy-citation').addEventListener('click',async () => {
  const field = document.querySelector('#bibtex');
  const status = document.querySelector('#copy-status');
  try {
    await navigator.clipboard.writeText(field.textContent);
    status.textContent = tx('Copied','已复制');
  } catch {
    const range=document.createRange();range.selectNodeContents(field);
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
    status.textContent = tx('Selected for copying','已选中，可复制');
  }
});

const hardwareReady = import('./hardware.js?v=trial-annotations').then(module => module.initHardware());
await Promise.all([
  Promise.all([import('./method.js?v=method-inter1'),import('./film-player.js?v=method-inter1')]).then(([module,film])=>{
    module.initMethod();
    film.createFilmPlayer(document.getElementById('bee-method-player'),{method:true});
  }),
  hardwareReady,
  import("./recordings.js?v=end-hold").then(m=>m.initRecordings()),
  import('./benchmark.js?v=headings1').then(m=>m.initBenchmark()),
]);
// Anchor navigation can occur before modules finish populating their sections.
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior:'instant'});
scheduleReading();
