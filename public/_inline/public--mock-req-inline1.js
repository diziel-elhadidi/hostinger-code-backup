document.querySelectorAll('.sec>button').forEach(function(b){
    b.onclick = function(){
      var sec = b.parentElement, open = sec.classList.contains('open');
      document.querySelectorAll('.sec').forEach(function(s){ s.classList.remove('open'); });
      if (!open) sec.classList.add('open');
    };
  });
