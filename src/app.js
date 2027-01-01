const $ = id => document.getElementById(id);
const hour = 3600000, zero = Date.UTC(2027,0,1), start = waves[0][0], end = waves.at(-1)[0];
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const hhmm = (t,seconds=false) => new Date(t).toISOString().slice(11,seconds?19:16);
const date = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const names = new Intl.DisplayNames('en',{type:'region'});
const shortNames = {UM:'U.S. Outlying Islands',GS:'South Georgia & South Sandwich Islands',GB:'United Kingdom',US:'United States',CD:'DR Congo',CG:'Congo',FK:'Falkland Islands'};
const nameOf = code => shortNames[code] || names.of(code);
const byCountry = new Map();
for(const [time,codes] of waves) for(const code of codes){
  if(!byCountry.has(code)) byCountry.set(code,[]);
  byCountry.get(code).push(time);
}
byCountry.set('XK',[zero-hour]);
const stage=$('stage'), map=$('map'), beam=$('beam'), marker=$('marker'), tip=$('tip');
const ctx=map.getContext('2d'), fx=beam.getContext('2d');
let width,height,dpr,sx,sy,ox,oy,zoom=1,panX=0,panY=0;
let now=Date.now(), preview=null, playing=false, lastStep, index=-2, lastList, labelBand;
let mapDirty=true, viewDirty=true, lightLayer;
const colorNames=['day','night','ocean','border','accent'];
const presets={
  Midnight:['#b3cdec','#21375c','#18314c','#55769b','#ffcf78'],
  Aurora:['#b5e3d7','#164144','#13323b','#538784','#92ffdd'],
  Dusk:['#e4c4b1','#3c2e55','#312943','#82628f','#ffad85']
};
let theme=presets.Midnight.slice(),day,night,ocean,border,accent;
const storageKey='midnight2027.v2';
try{
  const saved=JSON.parse(localStorage.getItem(storageKey));
  if(Array.isArray(saved)&&saved.length===5&&saved.every(v=>/^#[a-f0-9]{6}$/i.test(v))) theme=saved;
}catch{}
function setTheme(values){
  theme=values.slice();
  [day,night,ocean,border,accent]=theme;
  colorNames.forEach((key,i)=>{
    document.documentElement.style.setProperty('--'+key,theme[i]);
    $('colors').children[i].querySelector('input').value=theme[i];
  });
  for(const btn of $('presets').children) btn.setAttribute('aria-pressed',String(String(presets[btn.textContent])===String(theme)));
  try{localStorage.setItem(storageKey,JSON.stringify(theme))}catch{}
  mapDirty=true;
  if(width) update();
}
for(const [name,colors] of Object.entries(presets)){
  const btn=document.createElement('button'), swatches=document.createElement('span');
  for(const c of colors){
    const i=document.createElement('i');i.style.background=c;swatches.append(i);
  }
  btn.append(name,swatches);btn.onclick=()=>setTheme(colors);$('presets').append(btn);
}
['Still in 2026','In 2027','Ocean','Borders','Midnight line'].forEach((name,i)=>{
  const label=document.createElement('label'), picker=document.createElement('input');
  picker.type='color';picker.oninput=()=>{theme[i]=picker.value;setTheme(theme)};
  label.append(name,picker);$('colors').append(label);
});
$('reset').onclick=()=>setTheme(presets.Midnight);
function openPanel(id,title){
  for(const key of ['details','options','about']) $(key).hidden=id!==key;
  $('heading').textContent=title;
  $('modal').showModal();$('modal').scrollTop=0;
}
$('close').onclick=()=>$('modal').close();
$('modal').onclick=e=>{if(e.target===$('modal')&&!e.target.matches(':hover'))e.target.close()};
$('info').onclick=()=>openPanel('about','How the map works');
$('palette').onclick=()=>openPanel('options','Map colors');
$('full').hidden=!document.fullscreenEnabled;
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
document.onfullscreenchange=()=>{
  const full=!!document.fullscreenElement;
  $('full').querySelector('use').setAttribute('href',full?'#collapse':'#expand');
  $('full').ariaLabel=$('full').title=full?'Exit full screen':'Full screen';
};
for(let i=0;i<16;i++){
  const long=i%2===0;
  $('spark').insertAdjacentHTML('beforeend','<g transform="rotate('+i*22.5+')"><path d="M0 -'+(long?9:6)+'V-'+(long?17:13)+'"/><circle fill="currentColor" stroke="none" cy="-'+(long?21:16.5)+'" r="'+(long?1.45:1)+'"/></g>');
}

// All projected paths use the same gently curved meridians.
const X=(lon,lat)=>570+3*lon*(1-.2*(lat/85)**2);
const Y=lat=>292-3.38*lat;
const px=(lon,lat)=>ox+sx*X(lon,lat), py=lat=>oy+sy*Y(lat);
let autoView=true;
function resize(){
  width=stage.clientWidth;height=stage.clientHeight;
  if(!width||!height)return;
  tip.hidden=true;
  dpr=Math.min(2.5,Math.max(1.5,devicePixelRatio));
  for(const layer of [map,beam]){
    layer.width=Math.round(width*dpr);layer.height=Math.round(height*dpr);
  }
  if(autoView){
    zoom=now<start||now>=end?1:clamp(height/width*1.72,1,2.35);
    panX=panY=0;
  }
  viewDirty=true;update();
}
function setView(){
  const scale=Math.min(width/1200,height/465);
  sx=scale*zoom;sy=Math.min(height/510,scale*1.17)*zoom;
  if(autoView&&zoom>1){
    const focus=now<start?X(200,0):now>=end?X(-150,0):X((zero-now)/hour*15,0);
    panX=(600-focus)*sx*.84;
  }
  panX=clamp(panX,-Math.max(0,(1200*sx-width)/2),Math.max(0,(1200*sx-width)/2));
  panY=clamp(panY,-Math.max(0,(510*sy-height)/2),Math.max(0,(510*sy-height)/2));
  ox=(width-1200*sx)/2+panX;oy=(height-500*sy)/2+panY;
  $('minus').disabled=zoom===1;$('plus').disabled=zoom>=6;
  $('fit').hidden=zoom===1;
  map.style.cursor=zoom>1?'grab':'default';
  viewDirty=false;mapDirty=true;
}
function zoomTo(z,x=width/2,y=height/2){
  autoView=false;z=clamp(z,1,6);
  panX=(panX+width/2-x)*z/zoom-width/2+x;
  panY=(panY+height/2-y)*z/zoom-height/2+y;
  zoom=z;viewDirty=true;tip.hidden=true;update();
}
$('plus').onclick=()=>zoomTo(zoom*1.5);
$('minus').onclick=()=>zoomTo(zoom/1.5);
$('fit').onclick=()=>zoomTo(1);
map.onwheel=e=>{
  if(e.ctrlKey||e.metaKey)return;
  e.preventDefault();zoomTo(zoom*Math.exp(clamp(-e.deltaY*.002,-.5,.5)),e.offsetX,e.offsetY);
};
map.ondblclick=e=>zoomTo(zoom>=6?1:zoom*2,e.offsetX,e.offsetY);
let drag,hoverPoint;
map.onpointerdown=e=>{
  drag={x:e.clientX,y:e.clientY,panX,panY,moved:false};
  map.setPointerCapture(e.pointerId);
};
map.onpointermove=e=>{
  if(drag){
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.hypot(dx,dy)>4) drag.moved=true;
    if(drag.moved&&zoom>1){
      autoView=false;tip.hidden=true;panX=drag.panX+dx;panY=drag.panY+dy;
      viewDirty=true;requestDraw();
    }
  }else if(e.pointerType==='mouse')showTip(e.offsetX,e.offsetY);
};
map.onpointerup=e=>{if(drag&&!drag.moved)showTip(e.offsetX,e.offsetY);drag=null};
map.onpointercancel=()=>{drag=null};
map.onpointerleave=e=>{if(e.pointerType==='mouse')tip.hidden=true};
function showTip(x,y){
  hoverPoint=[x,y];
  const u=(x-ox)/sx,v=(y-oy)/sy;
  const item=countries.findLast(([,path])=>ctx.isPointInPath(path,u,v,'evenodd'));
  tip.hidden=!item;
  if(!item)return;
  const [code]=item,times=byCountry.get(code);
  let instant=times.length===1?times[0]:zones.find(([t,path])=>times.includes(t)&&ctx.isPointInPath(path,u,v,'evenodd'))?.[0];
  const small=document.createElement('small');
  if(instant!=null){
    const local=now+zero-instant;
    small.textContent=date.format(local)+' · '+hhmm(local)+' local time';
  }else small.textContent=now>=times.at(-1)?'In 2027':now<times[0]?'Still in 2026':'Partly in 2027';
  tip.replaceChildren(nameOf(code),small);
  tip.style.left=clamp(x+12,4,width-tip.offsetWidth-4)+'px';
  tip.style.top=clamp(y+12,4,height-tip.offsetHeight-4)+'px';
}

// The lights are illustrative, seeded around urban areas and clipped to night land.
const hubs=[
 [-122,38],[-122,47],[-118,34],[-117,33],[-112,33],[-104,39],[-97,33],[-95,30],[-93,45],[-90,38],[-88,42],[-84,34],[-80,26],[-82,28],[-79,36],[-81,41],[-77,39],[-74,41],[-71,42],[-79,44],[-73,46],[-123,49],[-114,51],[-100,26],[-99,19],[-103,21],[-90,15],[-84,10],[-82,23],[-70,19],[-66,10],[-74,5],[-77,-12],[-78,0],[-68,-16],[-70,-33],[-58,-35],[-55,-32],[-47,-23],[-43,-22],[-44,-20],[-49,-16],[-51,-30],[-39,-13],[-35,-8],[-60,-3],
 [-9,39],[-4,40],[2,41],[-6,54],[-2,53],[0,51],[2,49],[4,51],[6,52],[7,51],[9,49],[9,45],[12,42],[14,41],[13,52],[14,48],[19,52],[21,51],[18,48],[16,45],[23,38],[26,45],[29,41],[32,39],[31,50],[27,54],[18,59],[12,56],[25,60],[30,60],[38,56],[40,47],[49,55],[60,56],[83,55],[104,52],[131,44],
 [-7,34],[3,36],[10,36],[31,30],[31,27],[32,25],[32,15],[35,32],[36,34],[44,33],[39,22],[47,25],[55,25],[51,36],[58,36],[46,41],[69,41],[67,25],[73,31],[74,34],[77,29],[80,27],[84,25],[88,23],[90,24],[73,19],[77,13],[78,17],[80,13],[76,10],[80,7],[85,28],
 [103,30],[106,30],[109,34],[114,38],[116,40],[117,36],[121,31],[119,32],[114,30],[112,28],[113,23],[118,25],[121,24],[123,42],[127,37],[129,35],[131,34],[135,35],[137,35],[140,36],[141,43],[106,21],[100,14],[96,17],[106,11],[121,15],[123,10],[101,4],[104,1],[107,-7],[110,-7],[113,-7],[116,-32],[145,-38],[151,-34],[153,-27],[174,-37],
 [-17,15],[-4,5],[0,6],[3,7],[7,10],[12,4],[15,-4],[13,-9],[39,9],[37,-1],[39,-7],[28,-16],[28,-26],[18,-34],[31,-30]
];
function lights(){
  if(lightLayer)return lightLayer;
  const layer=document.createElement('canvas');
  layer.width=3600;layer.height=1500;
  const c=layer.getContext('2d');c.scale(3,3);c.globalCompositeOperation='lighter';
  let seed=187;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const haze=(x,y,r,a)=>{
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba(255,160,60,'+a+')');g.addColorStop(1,'rgba(255,140,55,0)');
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
  };
  for(const [lon,lat] of hubs){
    const x=X(lon,lat),y=Y(lat);
    haze(x,y,13,.12);haze(x,y,4,.26);
    for(let i=0;i<145;i++){
      const a=rnd()*Math.PI*2,r=rnd()**1.6*20,u=x+Math.cos(a)*r,v=y+Math.sin(a)*r*.79;
      const size=.28+rnd()**3*.78;
      if(size>.95)haze(u,v,1.9,.15);
      c.fillStyle='rgba(255,'+Math.round(166+85*rnd())+',114,'+(.17+.66*rnd())+')';
      c.fillRect(u,v,size,size);
    }
  }
  return lightLayer=layer;
}
const cities=[
 ['New York',-74,40.71,-5,1],['London',-.12,51.5,0,-1],['Tokyo',139.7,35.68,9,1],['Sydney',151.2,-33.87,11,1],
 ['Los Angeles',-118.25,34.05,-8,-1],['São Paulo',-46.63,-23.55,-3,1],['Cape Town',18.42,-33.92,2,-1],
 ['Dubai',55.27,25.2,4,1],['Singapore',103.82,1.35,8,1],['Moscow',37.62,55.75,3,1],
 ['Mexico City',-99.13,19.43,-6,1],['Lagos',3.38,6.52,1,-1],['Beijing',116.4,39.9,8,-1],
 ['Auckland',174.76,-36.85,13,1],['Honolulu',-157.86,21.31,-10,1],['Buenos Aires',-58.38,-34.6,-3,-1],
 ['Mumbai',72.88,19.08,5.5,1],['Cairo',31.24,30.04,2,-1],['Paris',2.35,48.86,1,1],['Vancouver',-123.12,49.28,-7,-1],
 ['Kiritimati',202.6,1.87,14,-1],['Pago Pago',-170.7,-14.27,-11,1],['Nairobi',36.82,-1.29,3,1],['Bangkok',100.5,13.75,7,1],
 ['Anchorage',-149.9,61.2,-9,1],['Chicago',-87.63,41.88,-6,-1],['Madrid',-3.7,40.42,1,-1],
 ['Perth',115.86,-31.95,8,-1],['Lima',-77.04,-12.05,-5,-1],['Delhi',77.21,28.61,5.5,1]
];
function beamX(y){
  return px((zero-now)/hour*15,clamp((292-(y-oy)/sy)/3.38,-85,85));
}
function drawLabels(){
  const fs=clamp(sx*10.5,10.5,14);
  ctx.font='550 '+fs+'px "Inter",Arial,sans-serif';
  ctx.textBaseline='middle';ctx.lineJoin='round';
  const occupied=[];
  for(const [name,lon,lat,offset,preferred] of cities){
    const x=px(lon,lat),y=py(lat);
    if(x<5||x>width-5||y<15||y>height-12)continue;
    const arrived=now>=zero-offset*hour;
    const length=ctx.measureText(name).width+10;
    const line=beamX(y);
    const align=now>=start&&now<end&&(line-x)*preferred>0&&Math.abs(line-x)<length+5?-preferred:preferred;
    const left=align===1?x-3:x-length,right=align===1?x+length:x+3;
    if((right>width-85&&y>height-(zoom===1?98:138))||y<(width<=820?76:48))continue;
    if(left<5||right>width-5||occupied.some(([l,r,t])=>Math.abs(t-y)<fs+8&&right+8>l&&left-8<r))continue;
    if(occupied.length>=Math.max(5,Math.round(sx*18)))break;
    occupied.push([left,right,y]);
    ctx.textAlign=align===1?'left':'right';
    ctx.strokeStyle='#061126dc';ctx.lineWidth=3.2;
    ctx.strokeText(name,x+align*8,y+.5);
    ctx.fillStyle='#f3f6fe';ctx.fillText(name,x+align*8,y+.5);
    ctx.beginPath();ctx.arc(x,y,3.1,0,Math.PI*2);ctx.lineWidth=1.6;ctx.strokeStyle='#0a1529';ctx.stroke();
    ctx.fillStyle=arrived?accent:'#fff';
    ctx.shadowBlur=arrived?9:0;ctx.shadowColor=accent;ctx.fill();ctx.shadowBlur=0;
  }
}
function drawMap(){
  stage.style.background='radial-gradient(ellipse at 48% 45%,'+ocean+', #080f20 94%)';
  ctx.resetTransform();ctx.clearRect(0,0,map.width,map.height);
  ctx.save();ctx.scale(dpr,dpr);
  ctx.beginPath();
  for(let lon=-270;lon<=270;lon+=15){
    for(let lat=-120;lat<=120;lat+=2)ctx[lat===-120?'moveTo':'lineTo'](px(lon,clamp(lat,-85,85)),py(lat));
  }
  for(let lat=-120;lat<=120;lat+=15){
    ctx.moveTo(0,py(lat));ctx.lineTo(width,py(lat));
  }
  const grid=ctx.createLinearGradient(0,0,0,height);
  for(const [t,a] of [[0,'00'],[.15,'1a'],[.85,'1a'],[1,'00']])grid.addColorStop(t,'#94badb'+a);
  ctx.strokeStyle=grid;ctx.lineWidth=.75;ctx.stroke();
  ctx.save();ctx.translate(ox,oy);ctx.scale(sx,sy);
  const allLand=new Path2D(), crossed=new Path2D(), partial=new Path2D();
  let split=false;
  for(const [code,path] of countries){
    allLand.addPath(path);
    const times=byCountry.get(code);
    if(now>=times.at(-1))crossed.addPath(path);
    else if(now>=times[0]){partial.addPath(path);split=true}
  }
  function styleLand(base,shade){
    const g=ctx.createLinearGradient(0,0,0,500);
    g.addColorStop(0,base);g.addColorStop(.65,shade);g.addColorStop(1,base);
    return g;
  }
  ctx.lineJoin='round';
  ctx.lineWidth=clamp(.7/sx,.32,1.1);
  ctx.fillStyle=day;ctx.fill(allLand,'evenodd');
  ctx.save();ctx.clip(allLand,'evenodd');
  ctx.fillStyle=styleLand('#ffffff1f','#30498928');ctx.fillRect(0,0,1200,510);
  ctx.strokeStyle='#243d62a6';ctx.stroke(allLand);
  function drawNight(path,isPartial){
    ctx.save();ctx.clip(path,'evenodd');
    if(isPartial){
      const mask=new Path2D();
      for(const [t,p] of zones)if(t<=now)mask.addPath(p);
      ctx.clip(mask,'nonzero');
    }
    ctx.fillStyle=night;ctx.fillRect(0,0,1200,510);
    ctx.fillStyle=styleLand('#688dde24','#040a2040');ctx.fillRect(0,0,1200,510);
    ctx.strokeStyle=border;ctx.stroke(allLand);
    ctx.globalCompositeOperation='screen';ctx.drawImage(lights(),0,0,1200,500);ctx.restore();
  }
  if(index>=0)drawNight(crossed,false);
  if(split)drawNight(partial,true);
  ctx.restore();ctx.restore();
  drawLabels();ctx.restore();mapDirty=false;
}
function drawBeam(){
  const active=now>=start&&now<end;
  const lon=(zero-now)/hour*15;
  const x=px(lon,0);
  const at=beamX;
  fx.setTransform(dpr,0,0,dpr,0,0);fx.clearRect(0,0,width,height);

  const edge=[];
  if(active)for(let y=0;y<height+8;y+=8)edge.push(at(y).toFixed(1)+'px '+y+'px');
  $('shade').hidden=now<start;
  $('shade').style.clipPath=active?'polygon('+edge.join(',')+',100% 100%,100% 0)':'none';
  $('stamp').textContent=hhmm(now)+' UTC';
  marker.hidden=!active;
  if(!active)return;
  const y0=marker.offsetTop+marker.offsetHeight, cx=at(y0);
  const left=clamp(cx-marker.offsetWidth/2,8,width-marker.offsetWidth-8);
  marker.style.left=left+'px';marker.style.setProperty('--pin',clamp(cx-left,6,marker.offsetWidth-6)+'px');
  marker.hidden=cx<0||cx>width;
  fx.beginPath();fx.moveTo(at(0),0);
  for(let y=0;y<=height+5;y+=5)fx.lineTo(at(y),y);
  fx.strokeStyle=accent;
  for(const [w,alpha] of [[38,.026],[23,.045],[12,.095],[6,.16],[2.2,1]]){
    fx.lineWidth=w;fx.globalAlpha=alpha;fx.stroke();
  }
  fx.lineWidth=.85;fx.strokeStyle='#fffae6';fx.stroke();
  const y=py(0);
  fx.save();fx.translate(x,y);fx.scale(width<650?.7:.87,width<650?.7:.87);
  const halo=fx.createRadialGradient(0,0,0,0,0,30);
  halo.addColorStop(0,'#fff9df');halo.addColorStop(.15,accent+'ac');halo.addColorStop(1,accent+'00');
  fx.fillStyle=halo;fx.fillRect(-30,-30,60,60);
  fx.fillStyle='#fffbe7';fx.fill(new Path2D('M0 -22 Q1 -1 14 0 Q1 1 0 22 Q-1 1 -14 0 Q-1 -1 0 -22Z'));fx.restore();
}

function place(code){
  const node=document.createElement('span'),img=new Image();
  node.className='place';img.alt='';img.src='data:image/webp;base64,'+flags[code];
  node.append(img,nameOf(code));return node;
}
// One copy fills the viewport. The second lets the first loop without a gap.
function fitTicker(list){
  const strip=list.querySelector('.strip');
  if(!strip)return;
  const belt=strip.parentElement;
  const overflow=strip.getBoundingClientRect().width>list.getBoundingClientRect().width;
  list.classList.toggle('scrolling',overflow);
  list.parentElement.querySelector('.more').hidden=!overflow;
  if(!overflow){
    strip.nextElementSibling?.remove();
    return;
  }
  if(!strip.nextElementSibling){
    const copy=strip.cloneNode(true);
    copy.setAttribute('aria-hidden','true');
    belt.append(copy);
  }
  // Travel at the same speed for both short and long lists.
  const distance=strip.getBoundingClientRect().width+parseFloat(getComputedStyle(belt).columnGap);
  belt.style.setProperty('--duration',distance/34+'s');
}
const tickerObserver=new ResizeObserver(entries=>{
  for(const {target} of entries){
    const list=target.closest('.wave-list');
    if(list)fitTicker(list);
  }
});
function showList(id,i){
  const list=$(id+'List'),wave=waves[i];
  const heading=list.parentElement.querySelector('.wave-title');
  const oldStrip=list.querySelector('.strip');
  if(oldStrip)tickerObserver.unobserve(oldStrip);
  heading.querySelector('.more')?.remove();
  list.classList.remove('scrolling');
  list.replaceChildren();
  list.scrollLeft=0;
  $(id+'Time').textContent=wave?hhmm(wave[0])+' UTC':'';
  if(!wave){
    list.textContent=i<0?'Waiting for the first midnight':'Happy New Year!';
    return;
  }
  const codes=wave[1].slice().sort((a,b)=>nameOf(a).localeCompare(nameOf(b)));
  const more=document.createElement('button');more.className='more';
  more.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5"/></svg>All '+codes.length;
  more.ariaLabel=more.title='Show all '+codes.length+' places at '+hhmm(wave[0])+' UTC';
  more.onclick=()=>{
    $('details').replaceChildren(...codes.map(place));
    openPanel('details',date.format(wave[0])+' · '+hhmm(wave[0])+' UTC');
  };
  heading.append(more);
  const belt=document.createElement('div'),strip=document.createElement('div');
  belt.className='belt';strip.className='strip';
  strip.append(...codes.map(place));
  belt.append(strip);list.append(belt);
  fitTicker(list);
  tickerObserver.observe(strip);
}
for(const list of document.querySelectorAll('.wave-list'))tickerObserver.observe(list);

const compactKey='midnight2027.compact';
function setCompact(compact){
  $('timeline').classList.toggle('compact',compact);
  const button=$('toggleTimeline');
  button.setAttribute('aria-expanded',String(!compact));
  button.ariaLabel=button.title=(compact?'Expand':'Collapse')+' playback controls';
}
try{setCompact(localStorage.getItem(compactKey)==='true')}catch{}
$('toggleTimeline').onclick=()=>{
  const compact=!$('timeline').classList.contains('compact');
  setCompact(compact);
  try{localStorage.setItem(compactKey,String(compact))}catch{}
};
const ticks=[];
for(let h=0;h<=25;h++){
  const tick=document.createElement('i');
  tick.className='tick';tick.style.left=h*4+'%';tick.style.fontStyle='normal';
  if([0,4,8,11,14,17,20,23,25].includes(h)){
    tick.classList.add('major',h===0?'start':h===25?'end':[4,11,17,23].includes(h)?'optional':h===14?'center':'minor');
    const prefix=h===0?'<b>Dec 31</b> ':h===14?'<b>Jan 1</b> ':'';
    tick.innerHTML='<span>'+prefix+hhmm(start+h*hour)+(h===25?' UTC':'')+'</span>';
  }
  $('ticks').append(tick);ticks.push(tick);
}
function update(){
  now=preview??Date.now();
  const wave=waves.findLastIndex(([instant])=>now>=instant);
  if(wave!==index){index=wave;mapDirty=true}
  if(!tip.hidden&&hoverPoint)showTip(...hoverPoint);
  const live=preview===null;
  $('live').textContent=live?'Live':'Go live';$('live').classList.toggle('preview',!live);
  $('date').textContent=date.format(now)+', '+new Date(now).getUTCFullYear();
  $('time').textContent=hhmm(now,true);$('time').dateTime=new Date(now).toISOString();
  $('prev').disabled=now<=start;$('next').disabled=now>=end;
  $('latestLabel').textContent=index<0?'Before midnight':'Latest arrivals';
  $('nextLabel').textContent=now>=end?'All crossings complete':'Up next';
  const next=waves[index+1]?.[0];
  const secs=Math.ceil((next-now)/1000);
  $('count').textContent=!next?'':secs>=86400?'in '+Math.floor(secs/86400)+'d':'in '+new Date(secs*1000).toISOString().slice(secs>=3600?11:14,19);
  const pos=clamp((now-start)/(end-start),0,1);
  $('slider').value=Math.round(pos*1500);
  $('slider').setAttribute('aria-valuetext',date.format(now)+' '+hhmm(now)+' UTC');
  $('track').style.setProperty('--pct',pos*100+'%');
  ticks.forEach((tick,i)=>tick.classList.toggle('past',i<=pos*25));
  if(lastList!==index){
    showList('latest',index);showList('next',index+1);lastList=index;
  }
  const band=Math.floor(now/300000);
  if(band!==labelBand){
    labelBand=band;mapDirty=true;
    if(autoView&&zoom>1)viewDirty=true;
  }
  if(viewDirty)setView();
  if(mapDirty)drawMap();
  drawBeam();
}
function stop(){
  playing=false;
  $('play').querySelector('use').setAttribute('href','#triangle');
  $('play').ariaLabel=$('play').title='Play the sweep';
}
function seek(t){
  stop();preview=t==null?null:clamp(t,start,end);tip.hidden=true;
  if(zoom>1&&!autoView){
    const upcoming=px((zero-(preview??Date.now()))/hour*15,0);
    if(upcoming<20||upcoming>width-20){
      panX+=width/2-upcoming;viewDirty=true;
    }
  }
  update();
}
$('slider').oninput=e=>seek(start+Number(e.target.value)*60000);
$('prev').onclick=()=>seek(waves.findLast(([t])=>t<now)?.[0]??start);
$('next').onclick=()=>seek(waves.find(([t])=>t>now)?.[0]??end);
$('live').onclick=()=>seek(null);
let frame;
function requestDraw(){
  if(!frame) frame=requestAnimationFrame(t=>{
    frame=null;
    if(playing){
      if(t-lastStep<30){requestDraw();return}
      preview=Math.min(end,preview+Math.min(150,t-lastStep)*(end-start)/60000);
      lastStep=t;
      if(preview>=end)stop();else requestDraw();
    }
    update();
  });
}
$('play').onclick=()=>{
  if(playing){stop();return}
  if(preview===null||preview>=end)preview=start;
  if(zoom>1)zoomTo(1);
  tip.hidden=true;playing=true;lastStep=performance.now();
  $('play').querySelector('use').setAttribute('href','#bars');
  $('play').ariaLabel=$('play').title='Pause';
  requestDraw();
};
setTheme(theme);
resize();
new ResizeObserver(resize).observe(stage);
setInterval(()=>{if(preview===null)update()},1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)update()});
