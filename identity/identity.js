const slider=document.getElementById('blend');
slider.addEventListener('input',()=>{
  document.querySelector('.morph').style.setProperty('--b',Number(slider.value)/100);
  slider.setAttribute('aria-valuetext',slider.value+'% 蜜蜂');
});
document.querySelectorAll('[data-tone]').forEach(button=>button.addEventListener('click',()=>{
  document.querySelector('.word-panel').classList.toggle('dark',button.dataset.tone==='dark');
  document.querySelectorAll('[data-tone]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
}));
