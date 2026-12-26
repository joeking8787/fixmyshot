// Small page behaviours: the segmented timeline, the camera menu, and checklists that open row by row.
/* Timeline as segments: a short gap at each key moment; each segment fills as playback passes it. */
(function(){
  var bars=new Map();
  function build(pb){
    var tr=pb.querySelector('.track'),inp=tr&&tr.querySelector('input'),mk=tr&&tr.querySelector('.marks');if(!inp||!mk)return;
    var st=bars.get(pb);if(!st){st={segs:document.createElement('div')};st.segs.className='segs';tr.insertBefore(st.segs,tr.firstChild);bars.set(pb,st);
      new MutationObserver(function(){build(pb);}).observe(mk,{childList:true});}
    var cuts=[].slice.call(mk.querySelectorAll('i:not(.minor)')).map(function(i){return parseFloat(i.style.left);}).filter(function(v){return v>1&&v<99;}).sort(function(a,b){return a-b;});
    var pts=[0];cuts.forEach(function(v){if(v-pts[pts.length-1]>=1.5)pts.push(v);});if(100-pts[pts.length-1]<1.5)pts.pop();pts.push(100);
    st.pts=pts;st.inp=inp;st.segs.innerHTML='';
    for(var k=0;k<pts.length-1;k++){var s=document.createElement('i'),a=pts[k],b=pts[k+1];
      s.style.left='calc('+a+'% + '+(k?2:0)+'px)';s.style.width='calc('+(b-a)+'% - '+((k?2:0)+(k<pts.length-2?2:0))+'px)';
      s.appendChild(document.createElement('b'));st.segs.appendChild(s);}
    st.last=-1;
  }
  function tick(){
    bars.forEach(function(st,pb){if(!pb.isConnected){bars.delete(pb);return;}
      var p=+st.inp.value*100;if(p===st.last)return;st.last=p;
      var segs=st.segs.children;for(var k=0;k<segs.length;k++){var a=st.pts[k],b=st.pts[k+1];segs[k].firstChild.style.width=Math.max(0,Math.min(100,(p-a)/(b-a)*100))+'%';}});
    requestAnimationFrame(tick);
  }
  function scan(){document.querySelectorAll('.pb').forEach(function(pb){if(!bars.has(pb))build(pb);});}
  new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true});
  scan();requestAnimationFrame(tick);
})();
/* Camera angles as a dropdown in the top-left pill: it mirrors the visible screen's camera buttons and presses them. */
(function(){
  var ICON='<svg class="camico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.2l1.5-2h7.6l1.5 2h2.2A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><circle cx="12" cy="12.5" r="3.6"/></svg>';
  var CHEV='<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  var busy=false;
  function row(){var s=document.querySelector('section[data-screen]:not([hidden]) .stageslot .camrow');return s&&s.querySelector('button')?s:null;}
  function build(){
    if(busy)return;busy=true;
    var top=document.querySelector('.top'),r=row(),d=document.getElementById('camPick');
    if(!r){if(d)d.remove();busy=false;return;}
    if(!d){d=document.createElement('details');d.id='camPick';d.className='campick';
      d.addEventListener('keydown',function(e){if(e.key==='Escape'&&d.open){d.open=false;d.querySelector('summary').focus();e.stopPropagation();}});}
    if(d.parentElement!==top)top.append(d);
    var btns=[].slice.call(r.querySelectorAll('button')),cur=btns.find(function(b){return b.getAttribute('aria-pressed')==='true';});
    var label=cur?cur.textContent:'Camera',open=d.open;
    d.innerHTML='<summary aria-label="Camera angle: '+label.replace(/[<>&"]/g,'')+'">'+ICON+'<span class="camlbl"></span>'+CHEV+'</summary><div class="simmenu cammenu" role="menu"></div>';
    d.querySelector('.camlbl').textContent=label;
    var m=d.querySelector('.cammenu');
    btns.forEach(function(b){var a=document.createElement('button');a.type='button';a.setAttribute('role','menuitem');a.textContent=b.textContent;
      if(b===cur)a.setAttribute('aria-current','true');
      a.onclick=function(){d.open=false;b.click();};m.append(a);});
    d.open=open;busy=false;
  }
  var t=0;function soon(){clearTimeout(t);t=setTimeout(build,30);}
  new MutationObserver(function(ms){for(var i=0;i<ms.length;i++){var n=ms[i].target;if(n.closest&&n.closest('#camPick'))continue;if(n.closest&&(n.closest('.camrow')||n.matches('section[data-screen]')||n.closest('.top')||n.classList&&n.classList.contains('camrow'))){soon();return;}}}).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-pressed','hidden']});
  document.addEventListener('click',function(e){var d=document.getElementById('camPick');if(d&&d.open&&!d.contains(e.target))d.open=false;});
  addEventListener('hashchange',soon);soon();
})();
/* Setup checklists become accordions wherever the app draws them (every sim, every rebuild). */
(function(){
  function toggle(li){var o=!li.classList.contains('open');li.classList.toggle('open',o);var b=li.querySelector(':scope>b');if(b)b.setAttribute('aria-expanded',String(o));}
  function enhance(ul){
    if(ul.dataset.acc)return;ul.dataset.acc='1';ul.classList.add('acc');
    ul.querySelectorAll(':scope>li').forEach(function(li,i){
      var b=li.querySelector(':scope>b'),d=li.querySelector(':scope>div');if(!b||!d)return;
      b.setAttribute('role','button');b.tabIndex=0;b.setAttribute('aria-expanded','false');
      if(li.classList.contains('adj')){var dot=document.createElement('span');dot.className='dot';dot.title='Changed for this setup';b.append(dot);}
      b.addEventListener('click',function(){toggle(li);});
      if(i===0)toggle(li);
      /* rows that freeze a moment: the inner button leaves the tab order, and the row's own Enter both opens it and jumps there */
      var sb=b.querySelector('.seekbtn');if(sb)sb.tabIndex=-1;
      b.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle(li);if(li.onclick)li.onclick();}});
    });
  }
  /* a panel's title and its tabs become one header that stays put while the panel scrolls */
  function pinHead(panel){var t=panel.querySelector(':scope>.tabs');if(!t)return;var hd=t.previousElementSibling;if(!hd||hd.classList.contains('phead')||!hd.querySelector('h2'))return;var w=document.createElement('div');w.className='phead';panel.insertBefore(w,hd);w.append(hd,t);}
  function scan(root){(root.querySelectorAll?root:document).querySelectorAll('ul.check').forEach(enhance);if(root.matches&&root.matches('ul.check'))enhance(root);document.querySelectorAll('.panel').forEach(pinHead);}
  new MutationObserver(function(ms){ms.forEach(function(m){m.addedNodes.forEach(function(n){if(n.nodeType===1)scan(n);});});}).observe(document.documentElement,{childList:true,subtree:true});
  scan(document);
})();
