// CSP-INLINE-HANDLERS: on*="…" اتحوّل لتفويض حدث
(function(){
const H = {
  1: function(event){ var n=this.parentNode.querySelector('.dz-nav');var on=n.classList.toggle('open');this.setAttribute('aria-expanded',on?'true':'false') },
};
document.addEventListener('click', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onclick]') : null;
  if(!el) return; const n=el.getAttribute('data-onclick'); if(H[n]) H[n].call(el,e);
});
})();
