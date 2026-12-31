const $ = id => document.getElementById(id);

// phone menu
$('menu').onclick = () => {
  const open = $('nav').classList.toggle('open');
  $('menu').setAttribute('aria-expanded', open);
};
$('nav').onclick = e => {
  if (e.target.closest('a')) { $('nav').classList.remove('open'); $('menu').setAttribute('aria-expanded', false); }
};
