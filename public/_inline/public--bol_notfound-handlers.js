// CSP-INLINE-HANDLERS: on*="…" اتحوّل لتفويض حدث
(function(){
const H = {
  1: function(event){ event.preventDefault();var v=this.c.value.trim();if(v)location.href='/b/'+encodeURIComponent(v) },
};
document.addEventListener('click', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onclick]') : null;
  if(!el) return; const n=el.getAttribute('data-onclick'); if(H[n]) H[n].call(el,e);
});
})();
