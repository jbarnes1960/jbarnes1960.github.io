(function(){
"use strict";
var FILES={CS:"map-colorado-springs.json", AU:"map-austin.json"};
var cache={};
var area="CS";
var view=null, fit=null, size={w:520,h:560};
var data=null, selectedId=null, selectedName="", selectedArea="", drag=null;
var box, svg, statusEl, detailEl;
var matchNames=null;

function $(id){return document.getElementById(id);}
function mx(lng){return (lng+180)/360;}
function my(lat){
  var s=Math.sin(lat*Math.PI/180);
  return 0.5-Math.log((1+s)/(1-s))/(4*Math.PI);
}
function normName(s){
  return String(s||"").toLowerCase().replace(/&/g," and ").replace(/[^a-z0-9]+/g," ").trim();
}
function currentArea(){
  var st=window.__hoa && window.__hoa.state;
  if(st && (st.area==="CS" || st.area==="AU" || st.area==="both")) return st.area;
  return area;
}
function matchKey(areaKey, name){
  return String(areaKey||"")+"|"+normName(name);
}
function matchingRecords(){
  if(window.__hoa && window.__hoa.searchResults) return window.__hoa.searchResults();
  return [];
}
function refreshMatches(){
  var recs=matchingRecords();
  var set={};
  recs.forEach(function(r){
    if(area==="both" || r.a===area) set[matchKey(r.a, r.n)]=r;
  });
  matchNames=set;
}
function visibleAssocs(){
  if(!data) return [];
  return (data.assoc||[]).filter(function(a){
    if(a.lat==null || a.lng==null) return false;
    if(!matchNames) return true;
    return !!matchNames[matchKey(a.area, a.name)];
  });
}
function computeFit(pts){
  if(!pts || !pts.length) pts=visibleAssocs();
  if(!pts.length) pts=(data && data.assoc || []).filter(function(a){return a.lat!=null;});
  var minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  pts.forEach(function(a){
    var x=mx(a.lng), y=my(a.lat);
    if(x<minX) minX=x; if(x>maxX) maxX=x; if(y<minY) minY=y; if(y>maxY) maxY=y;
  });
  (data && data.polys || []).forEach(function(p){
    if(pts.length && pts.length<8){
      var hit=pts.some(function(a){return a.id===p.a;});
      if(!hit) return;
    } else if(pts.length>=8){
      return;
    }
    (p.rings||[]).forEach(function(ring){
      ring.forEach(function(pt){
        var x=mx(pt[0]), y=my(pt[1]);
        if(x<minX) minX=x; if(x>maxX) maxX=x; if(y<minY) minY=y; if(y>maxY) maxY=y;
      });
    });
  });
  if(!isFinite(minX)){ minX=0; maxX=1; minY=0; maxY=1; }
  var padX=Math.max(0.0008, (maxX-minX)*0.08);
  var padY=Math.max(0.0008, (maxY-minY)*0.08);
  minX-=padX; maxX+=padX; minY-=padY; maxY+=padY;
  var sx=size.w/Math.max(1e-9, maxX-minX);
  var sy=size.h/Math.max(1e-9, maxY-minY);
  fit={cx:(minX+maxX)/2, cy:(minY+maxY)/2, scale:Math.min(sx,sy)*0.94};
  if(!view) view={cx:fit.cx, cy:fit.cy, scale:fit.scale};
}
function toScreen(lng, lat){
  var v=view||fit;
  return [(mx(lng)-v.cx)*v.scale+size.w/2, (my(lat)-v.cy)*v.scale+size.h/2];
}
function pathOf(pts, close){
  var s="";
  for(var i=0;i<pts.length;i++){
    var p=toScreen(pts[i][0], pts[i][1]);
    s+=(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1);
  }
  return close?s+"Z":s;
}
function findAssoc(name, areaKey){
  var want=normName(name);
  var list=(data && data.assoc)||[];
  for(var i=0;i<list.length;i++){
    if(normName(list[i].name)===want && (!areaKey || list[i].area===areaKey)) return list[i];
  }
  return null;
}
function polysFor(id){
  return ((data && data.polys)||[]).filter(function(p){return p.a===id;});
}
function draw(){
  if(!data||!svg) return;
  refreshMatches();
  var vis=visibleAssocs();
  if(!view) computeFit(vis);
  else computeFit(vis);
  var ids={};
  vis.forEach(function(a){ ids[a.id]=a; });
  var html="";
  (data.city||[]).forEach(function(ring){
    html+='<path d="'+pathOf(ring,true)+'" fill="none" stroke="#7f93a8" stroke-width="1.3"/>';
  });
  (data.roads||[]).forEach(function(line){
    html+='<path d="'+pathOf(line,false)+'" fill="none" stroke="#c5d0dc" stroke-width="0.9" opacity="0.9"/>';
  });
  ((data.polys)||[]).forEach(function(p){
    var a=ids[p.a];
    if(!a) return;
    var sel=a.id===selectedId;
    var col=a.type==="condo"?"#0b2a5b":"#1a4fa0";
    (p.rings||[]).forEach(function(ring){
      html+='<path class="hoa-poly" data-id="'+a.id+'" d="'+pathOf(ring,true)+'" fill="'+col+'" fill-opacity="'+(sel?"0.38":"0.14")+'" stroke="'+(sel?"#f2b705":col)+'" stroke-width="'+(sel?"2.6":"1.2")+'" stroke-dasharray="'+(sel?"0":"4 3")+'"/>';
    });
  });
  var cell=36, groups={};
  vis.forEach(function(a){
    var p=toScreen(a.lng, a.lat);
    if(p[0]<-30||p[1]<-30||p[0]>size.w+30||p[1]>size.h+30) return;
    var key=Math.floor(p[0]/cell)+":"+Math.floor(p[1]/cell);
    if(!groups[key]) groups[key]={x:0,y:0,items:[]};
    groups[key].items.push(a); groups[key].x+=p[0]; groups[key].y+=p[1];
  });
  Object.keys(groups).forEach(function(k){
    var g=groups[k];
    var x=g.x/g.items.length, y=g.y/g.items.length;
    var onlySelected=g.items.length>1 && selectedId && g.items.some(function(a){return a.id===selectedId;}) && g.items.length<=3;
    if(g.items.length===1 || onlySelected){
      g.items.forEach(function(a){
        var p=toScreen(a.lng, a.lat);
        var col=a.type==="condo"?"#0b2a5b":"#1a4fa0";
        var sel=a.id===selectedId;
        html+='<g class="hoa-pin" data-id="'+a.id+'"><circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="'+(sel?8:5)+'" fill="'+(sel?"#f2b705":col)+'" stroke="#fff" stroke-width="'+(sel?3:1.3)+'"/>';
        if(a.basis==="subdivision") html+='<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="1.7" fill="#fff"/>';
        html+='<title>'+String(a.name).replace(/[<&>]/g,"")+'</title></g>';
      });
    } else {
      var nc=g.items.filter(function(a){return a.type==="condo";}).length;
      var col=nc===g.items.length?"#0b2a5b":(nc===0?"#1a4fa0":"#c8702a");
      var r=Math.min(18, 9+Math.sqrt(g.items.length)*2);
      html+='<g class="hoa-cluster" data-x="'+x.toFixed(1)+'" data-y="'+y.toFixed(1)+'"><circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+r.toFixed(1)+'" fill="'+col+'" fill-opacity="0.88" stroke="#fff" stroke-width="2"/><text x="'+x.toFixed(1)+'" y="'+y.toFixed(1)+'" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="#fff">'+g.items.length+'</text></g>';
    }
  });
  svg.setAttribute("viewBox","0 0 "+size.w+" "+size.h);
  svg.innerHTML=html;
  var label=area==="CS"?"Colorado Springs":(area==="AU"?"Austin area":"Colorado Springs and Austin area");
  statusEl.textContent=label+": "+vis.length+" matching mapped HOA"+(vis.length===1?"":"s")+" shown. Roads and city lines are the basemap. Subdivision polygons and points are approximate. Confirm coverage with the title company or the seller’s disclosure.";
}
function resize(){
  if(!box) return;
  size.w=Math.max(260, box.clientWidth||520);
  size.h=Math.max(420, Math.min(680, Math.round(window.innerHeight*0.72)));
  svg.style.height=size.h+"px";
  draw();
}
function fetchMap(key){
  if(cache[key]) return Promise.resolve(cache[key]);
  return fetch(FILES[key]).then(function(r){
    if(!r.ok) throw new Error("map");
    return r.json();
  }).then(function(json){ cache[key]=json; return json; });
}
function stampMap(json, areaKey){
  return {
    assoc:(json.assoc||[]).map(function(a){
      var copy={}, k;
      for(k in a) if(Object.prototype.hasOwnProperty.call(a,k)) copy[k]=a[k];
      copy.area=areaKey;
      copy.id=areaKey+":"+a.id;
      return copy;
    }),
    polys:(json.polys||[]).map(function(p){
      return {a:areaKey+":"+p.a, rings:p.rings};
    }),
    roads:json.roads||[],
    city:json.city||[]
  };
}
function mergeMaps(cs, au){
  var left=stampMap(cs,"CS"), right=stampMap(au,"AU");
  return {
    assoc:left.assoc.concat(right.assoc),
    polys:left.polys.concat(right.polys),
    roads:left.roads.concat(right.roads),
    city:left.city.concat(right.city)
  };
}
function loadArea(next, keepView){
  area=next;
  statusEl.textContent="Loading map…";
  var ready=next==="both"
    ? Promise.all([fetchMap("CS"), fetchMap("AU")]).then(function(pair){ return mergeMaps(pair[0], pair[1]); })
    : fetchMap(next).then(function(json){ return stampMap(json, next); });
  return ready.then(function(json){
    data=json;
    if(!keepView) view=null;
    resize();
  }).catch(function(){
    statusEl.textContent="The map file could not be loaded. Search still works.";
  });
}
function zoomToAssoc(assoc){
  if(!assoc || assoc.lat==null) return;
  var rings=[];
  polysFor(assoc.id).forEach(function(p){ (p.rings||[]).forEach(function(r){ rings.push(r); }); });
  if(rings.length){
    var pts=[{lat:assoc.lat, lng:assoc.lng, id:assoc.id}];
    rings.forEach(function(ring){
      ring.forEach(function(pt){ pts.push({lat:pt[1], lng:pt[0], id:assoc.id}); });
    });
    view=null;
    computeFit(pts);
    view={cx:fit.cx, cy:fit.cy, scale:fit.scale};
  } else {
    computeFit(visibleAssocs());
    var target=Math.max(fit.scale*8, (view||fit).scale);
    view={cx:mx(assoc.lng), cy:my(assoc.lat), scale:Math.min(fit.scale*40, target)};
  }
  draw();
}
function showDetail(rec){
  if(!detailEl) return;
  if(!rec){ detailEl.hidden=true; detailEl.innerHTML=""; return; }
  detailEl.hidden=false;
  detailEl.innerHTML=(window.__hoa && window.__hoa.cardHtml)?window.__hoa.cardHtml(rec):"";
}
function focusRecord(rec, fromMap){
  if(!rec) return;
  selectedName=rec.n;
  selectedArea=rec.a;
  var next=currentArea();
  var switched=next!==area || !data;
  var go=switched?loadArea(next, false):Promise.resolve();
  go.then(function(){
    var assoc=findAssoc(rec.n, rec.a);
    selectedId=assoc?assoc.id:null;
    if(assoc) zoomToAssoc(assoc);
    else draw();
    showDetail(rec);
    if(fromMap && window.__hoa && window.__hoa.revealRecord) window.__hoa.revealRecord(rec.i);
    else if(window.__hoa && window.__hoa.highlightRecord) window.__hoa.highlightRecord(rec.i);
  });
}
function syncFromSearch(){
  var next=currentArea();
  var switched=next!==area || !data;
  var go=switched?loadArea(next, false):Promise.resolve();
  go.then(function(){
    var selected=null;
    if(selectedName){
      var recs=matchingRecords();
      selected=recs.filter(function(r){return r.n===selectedName && r.a===selectedArea;})[0]||null;
      if(!selected){ selectedId=null; selectedName=""; selectedArea=""; showDetail(null); }
    }
    if(selected){
      var assoc=findAssoc(selected.n, selected.a);
      selectedId=assoc?assoc.id:null;
      if(assoc) zoomToAssoc(assoc);
      else { view=null; draw(); }
      showDetail(selected);
    } else {
      view=null;
      draw();
    }
  });
}
function zoomBy(f, cx, cy){
  var v=view||fit;
  var ns=Math.max(fit.scale*0.6, Math.min(fit.scale*50, v.scale*f));
  var px=cx==null?size.w/2:cx, py=cy==null?size.h/2:cy;
  var wx=v.cx+(px-size.w/2)/v.scale;
  var wy=v.cy+(py-size.h/2)/v.scale;
  view={scale:ns, cx:wx-(px-size.w/2)/ns, cy:wy-(py-size.h/2)/ns};
  draw();
}
function bind(){
  box=$("hoaMapBox"); svg=$("hoaMapSvg"); statusEl=$("hoaMapStatus"); detailEl=$("hoaMapCard");
  if(!box) return;
  $("hoaMapZoomIn").addEventListener("click", function(){ zoomBy(1.5); });
  $("hoaMapZoomOut").addEventListener("click", function(){ zoomBy(1/1.5); });
  $("hoaMapReset").addEventListener("click", function(){ view=null; selectedId=null; selectedName=""; selectedArea=""; showDetail(null); draw(); });
  box.addEventListener("pointerdown", function(e){
    if(e.target.closest && e.target.closest(".hoa-map-zoom")) return;
    drag={x:e.clientX, y:e.clientY, cx:(view||fit).cx, cy:(view||fit).cy, moved:false};
  });
  box.addEventListener("pointermove", function(e){
    if(!drag) return;
    var dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    if(Math.abs(dx)+Math.abs(dy)>3) drag.moved=true;
    if(!drag.moved) return;
    var v=view||fit;
    view={scale:v.scale, cx:drag.cx-dx/v.scale, cy:drag.cy-dy/v.scale};
    draw();
  });
  box.addEventListener("pointerup", function(){ setTimeout(function(){ drag=null; }, 0); });
  box.addEventListener("wheel", function(e){
    e.preventDefault();
    var rect=box.getBoundingClientRect();
    zoomBy(e.deltaY<0?1.15:1/1.15, e.clientX-rect.left, e.clientY-rect.top);
  }, {passive:false});
  box.addEventListener("click", function(e){
    if(e.target.closest && e.target.closest(".hoa-map-zoom")) return;
    if(drag && drag.moved) return;
    var pin=e.target.closest && e.target.closest(".hoa-pin, .hoa-poly");
    if(pin){
      var id=pin.getAttribute("data-id");
      var assoc=((data && data.assoc)||[]).filter(function(a){return a.id===id;})[0];
      if(!assoc) return;
      var rec=matchNames && matchNames[matchKey(assoc.area, assoc.name)];
      if(!rec && window.__hoa && window.__hoa.recs){
        rec=window.__hoa.recs.filter(function(r){return r.a===assoc.area && normName(r.n)===normName(assoc.name);})[0];
      }
      if(rec) focusRecord(rec, true);
      return;
    }
    var cl=e.target.closest && e.target.closest(".hoa-cluster");
    if(cl){
      zoomBy(2.1, +cl.getAttribute("data-x"), +cl.getAttribute("data-y"));
    }
  });
  window.addEventListener("resize", resize);
  window.__hoaMapSync=syncFromSearch;
  window.__hoaMapClear=function(){
    view=null; selectedId=null; selectedName=""; selectedArea=""; showDetail(null);
  };
  window.__hoaMapFocus=function(index){
    var rec=window.__hoa && window.__hoa.recs && window.__hoa.recs[index];
    if(rec) focusRecord(rec, false);
  };
  syncFromSearch();
}
if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", bind);
else bind();
})();
