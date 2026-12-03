// Check solid envelopes in the working mockup, in world mm. A positive gap on
// any projection axis separates the complete solids, including their interiors.
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('outputs/working_mockup_3d.html', 'utf8');
const [,frames,meta] = html.match(/const DATA=(.*),META=(.*),DIMS=/).map((s,i)=>i?JSON.parse(s):s);
const cfg = meta.mockup_settings;
const scene = {};
vm.createContext(scene);
const read = name => fs.readFileSync('src/rmd/templates/'+name+'.js','utf8');
let mockup = read('mockup_geometry');
if(!html.includes(mockup.trim()) || !html.includes(read('cloth_wings').trim()))throw Error('Rebuild the viewer first');
// Collect each printed part or hardware solid as one conservative convex body.
for(const name of ['ring','prism','boxAt','cylBetween']){
  mockup=mockup.replace('function '+name+'(', 'function '+name+'(...args){const parent=poly, pts=[];poly=p=>{for(const v of p)pts.push(v)};raw_'+name+'(...args);poly=parent;capture("'+name+'",pts,args);}\n function raw_'+name+'(');
}
vm.runInContext(mockup+'\n'+read('cloth_wings'),scene);
function box(c,h){
  return [-1,1].flatMap(i=>[-1,1].flatMap(j=>[-1,1].map(k=>[c[0]+i*h[0],c[1]+j*h[1],c[2]+k*h[2]])));
}
const axes=[[1,0,0],...Array.from({length:40},(_,i)=>[0,Math.cos(i*Math.PI/40),Math.sin(i*Math.PI/40)])];
function bounds(points,pad=0){
  return axes.map(([a,b,c])=>{
    let lo=Infinity,hi=-Infinity;
    for(const [x,y,z] of points){const t=a*x+b*y+c*z;lo=Math.min(lo,t);hi=Math.max(hi,t);}
    return [lo-pad,hi+pad];
  });
}
function gap(a,b){return Math.max(...a.map(([lo,hi],i)=>Math.max(lo-b[i][1],b[i][0]-hi)));}
function geometry(frame){
  const solids=[], wings=[];
  const add=(name,pts,pad=0,anchor='fixed',arm=null)=>solids.push({name,pts,pad,anchor,arm});
  const joints=pose(frame);
  function joint(p){
    const key=Object.keys(joints).find(key=>Math.hypot(joints[key][0]-p[1],joints[key][1]-p[2])<1e-5);
    if(!key)throw Error('Unknown pivot '+p);
    return key;
  }

  scene.capture=(name,pts,args)=>{
    // Extrusions/rings only need the boundary vertices once for projection.
    const unique=Array.from(new Map(pts.map(p=>[p.join(','),p])).values());
    let anchor='fixed', arm=null, label=name;
    if(name==='ring') {anchor=joint(args[0]);label=anchor+' hardware';}
    if(name==='prism' && args[2]!=='#536a7c'){
      const side=pts[0][1]>0?'R':'L';
      if(args[2]==='#ffe23b'){anchor=side+'S';arm=side+'E';label=side+' shoulder L';}
      else {
        [anchor,arm]=args[3].map(joint);
        label=anchor+'–'+arm+' link';
      }
    }
    add(label,unique,0,anchor,arm);
    // The renderer tessellates the circular bosses on fixed world angles.
    if(label.endsWith(' link'))solids.at(-1).radialPad=9.5*(1-Math.cos(Math.PI/24));
  };
  // Directly emitted faces comprise the input shaft and the outer L.
  // Bound each entire solid from its two axial end faces.
  const direct=new Map();
  scene.drawMockup(frame,cfg,(pts,color)=>{
    const key=color+' '+Math.sign(pts[0][1]);
    if(!direct.has(key))direct.set(key,[]);
    direct.get(key).push(...pts);
  },true,false,true);
  for(const [name,pts] of direct){
    const side=name.endsWith('-1')?'L':'R';
    const shaft=name.startsWith('#8795a3');
    add(side+(shaft?' input shaft':' outer L'),pts,0,side+(shaft?'O':'E'),side+(shaft?'A':'T'));
  }
  for(const g of frame.gears){
    const r=Math.max(...meta.gear_profiles[g.profile].map(p=>Math.hypot(...p)));
    add(g.name,box(g.center,[g.face_width_mm/2,r,r]));
  }
  for(const shaft of frame.parts.filter(p=>/motor_shaft|shoulder_shaft/.test(p.name))){
    const [x,y,z]=shaft.p,end=shaft.q[0];
    add(shaft.name,box([(x+end)/2,y,z],[Math.abs(end-x)/2,3,3]));
  }
  for(const b of meta.boxes)add(b.name,box(b.center,b.size.map(v=>v/2)));
  const wall=cfg.support_planes_x_mm[0]-cfg.printed_wall.thickness/2;
  const ground=frame.gears[0].center[2]-cfg.printed_wall.input_height;
  const face=meta.face_mount,chin=ground+(cfg.printed_wall.height-face.height)/2;
  add('head',face.vertices.flatMap(([u,v,d])=>[[wall-face.gap-d,-u,chin+v],[wall-face.gap,-u,chin+v]]));
  for(const [u,v,d] of face.eyes)add('eye',box([wall-face.gap-d-1.5,-u,chin+v],[1.5,7.5,7.5]));
  for(const [u,v] of face.post_centers){
    for(let i=1;i<face.post_profile.length;i++){
      const [a,r]=face.post_profile[i-1],[b,s]=face.post_profile[i];
      add('face post',box([wall-(a+b)/2,-u,chin+v],[(b-a)/2,Math.max(r,s),Math.max(r,s)]));
    }
  }
  for(const cloth of [false,true]){
    let index=-1, current;
    scene.drawWingPanels(frame,cloth?meta.rear_wings:meta.cloth_wings,(pts,color)=>{
      if(['#22232a','#30313a','#272830'].includes(color)){
        index++;current={name:(index<2?'R':'L')+(index%2?' outer':' inner')+(cloth?' cloth':' rigid'),pts:[]};wings.push(current);
      }
      current.pts.push(...pts);
    },(a,b)=>current.pts.push(a,b),cloth);
  }
  for(const w of wings){
    const side=w.name[0],outer=w.name.includes('outer');
    w.anchor=side+(outer?'E':'S');w.arm=side+(outer?'T':'E');
    w.pad=w.name.includes('cloth')?.75:0;
  }
  return {solids,wings,ground};
}

function pose(frame){
  const parts=Object.fromEntries(frame.parts.map(p=>[p.name,p]));
  const out={};
  for(const side of ['R','L']){
    for(const [k,n,end] of [['O','crank1','p'],['A','crank1','q'],['D','crank2_direct','q'],['S','rocker1','p'],['B','rocker1','q'],['E','inner_spar','q'],['Q','elbow_horn','q'],['T','outer_spar','q']])
      out[side+k]=parts[side+'/'+n][end].slice(1);
  }
  return out;
}
const base=pose(frames[0]);
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]], plus=(a,b)=>[a[0]+b[0],a[1]+b[1]];
const norm=p=>Math.hypot(...p), angle=p=>Math.atan2(p[1],p[0]);
const rotate=(p,t)=>[Math.cos(t)*p[0]-Math.sin(t)*p[1],Math.sin(t)*p[0]+Math.cos(t)*p[1]];
const vec=(a,b)=>sub(base['R'+a],base['R'+b]);
const length=(a,b)=>norm(vec(a,b));
// Circle closure on the saved assembly branch. Bound the angle throughout
// the interval using the change of center bearing and the cosine rule.
function closure(pivot,center,reference,arm,rod,delta){
  const v=sub(center,pivot),d=norm(v),lo=d-delta,hi=d+delta;
  if(lo<=0)throw Error('Interval spans pivot');
  const cosine=r=>(arm*arm+r*r-rod*rod)/(2*arm*r);
  const critical=Math.sqrt(Math.max(0,arm*arm-rod*rod));
  const cs=[cosine(lo),cosine(hi)];
  if(critical>lo&&critical<hi)cs.push(cosine(critical));
  const acos=x=>Math.acos(Math.min(1,Math.max(-1,x)));
  const phi=acos(cosine(d)), sign=Math.sign(reference);
  const rotation=angle(v)+sign*phi;
  const error=Math.asin(delta/d)+Math.max(...cs.map(c=>Math.abs(acos(c)-phi)));
  return {point:plus(pivot,rotate([arm,0],rotation)),error};
}
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
function sample(t,h){
  const O=base.RO,S=base.RS,A=plus(O,rotate(vec('A','O'),t)),D=plus(O,rotate(vec('D','O'),t));
  const aBound=length('A','O')*h,dBound=length('D','O')*h;
  const shoulder=closure(S,A,cross(sub(base.RA,S),vec('B','S')),length('B','S'),length('B','A'),aBound);
  const B=shoulder.point, turn=angle(sub(B,S))-angle(vec('B','S'));
  const E=plus(S,rotate(vec('E','S'),turn)),eBound=length('E','S')*shoulder.error;
  const elbow=closure(E,D,cross(vec('D','E'),vec('Q','E')),length('Q','E'),length('Q','D'),dBound+eBound);
  const Q=elbow.point, outerTurn=angle(sub(Q,E))-angle(vec('Q','E'));
  const T=plus(E,rotate(vec('T','E'),outerTurn)),right={O,A,D,S,B,E,Q,T};
  const displacement={O:0,S:0,A:aBound,D:dBound,B:length('B','S')*shoulder.error,E:eBound,
    Q:eBound+length('Q','E')*elbow.error,T:eBound+length('T','E')*elbow.error};
  const points={};
  for(const [k,[y,z]] of Object.entries(right)){points['R'+k]=[y,z];points['L'+k]=[-y,z];}
  return {points,displacement,shoulder:shoulder.error,outer:elbow.error,h};
}
function hull(points){
  const sorted=points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  function chain(seq){const out=[];for(const p of seq){
    while(out.length>1&&cross(sub(out.at(-1),out.at(-2)),sub(p,out.at(-1)))<=0)out.pop();
    out.push(p);
  }return out.slice(0,-1);}
  return chain(sorted).concat(chain(sorted.reverse()));
}
const {solids,wings,ground}=geometry(frames[0]);
for(const p of [...solids,...wings]){
  const x=p.pts.map(q=>q[0]);p.axial=[Math.min(...x)-p.pad,Math.max(...x)+p.pad];
  const origin=base[p.anchor]||[0,0];
  p.local=hull(p.pts.map(q=>sub(q.slice(1),origin)));
  p.radius=Math.max(...p.local.map(norm));
}
function swept(p,state){
  if(p.anchor==='fixed' && p.staticBounds)return p.staticBounds;
  const origin=state.points[p.anchor]||[0,0],k=p.anchor.slice(1),end=p.arm?.slice(1);
  let rotation=0,error=0,move=state.displacement[k]||0;
  if(p.arm){
    const direction=sub(state.points[p.arm],origin),ref=sub(base[p.arm],base[p.anchor]);
    rotation=angle(direction)-angle(ref);
    if(k==='S')error=state.shoulder;
    else if(k==='E')error=state.outer;
    else if(k==='O')error=state.h;
    else {
      const ratio=(move+state.displacement[end])/norm(ref);
      error=ratio<1?Math.asin(ratio):Math.PI;
    }
  }
  const pts=p.local.map(v=>[0,...plus(origin,rotate(v,rotation))]);
  const b=bounds(pts,p.pad+(p.radialPad||0)+move+p.radius*error);b[0]=p.axial;
  if(p.anchor==='fixed')p.staticBounds=b;
  return b;
}
for(const frame of frames){
  const predicted=sample(frame.theta_deg*Math.PI/180,0).points;
  for(const [k,p] of Object.entries(pose(frame)))if(norm(sub(p,predicted[k]))>1e-6)throw Error('Pose mismatch '+k);
}
const pairs=[];
for(const [i,w] of wings.entries())for(const p of [...solids,...wings.slice(0,i)]){
  // Tangency of the leading rod to its own mounting face is intentional.
  const mount=w.name.endsWith('cloth')&&p.name===w.name[0]+(w.name.includes('inner')?' shoulder L':' outer L');
  if(mount && Math.abs(w.axial[0]-p.axial[1])<1e-8)continue;
  // The adhesive layer locates the cardboard against its own link.
  const rigid = w.name.endsWith('rigid') || p.name.endsWith('rigid');
  const ownLink = w.name.endsWith('rigid') && p.name===w.name[0]+(w.name.includes('inner')?' shoulder L':' outer L');
  pairs.push([w,p,rigid && !ownLink ? 2 : 0]);
}
let certifiedFloor=Infinity,intervals=0;
function verify(t,h,pending,checkFloor){
  const state=sample(t,h),cache=new Map();
  function envelope(p){if(!cache.has(p))cache.set(p,swept(p,state));return cache.get(p);}
  const unresolved=pending.filter(([w,p,margin])=>gap(envelope(w),envelope(p))<=margin+1e-8);
  // The axis at index 21 is vertical. Certify the lowest point to 1 mm.
  if(checkFloor){
    const low=Math.min(...wings.map(w=>envelope(w)[21][0]))-ground;
    if(low>=-141){certifiedFloor=Math.min(certifiedFloor,low);checkFloor=false;}
  }
  intervals++;
  if(!unresolved.length&&!checkFloor)return;
  if(h<1e-6)throw Error('Unresolved at '+(t*180/Math.PI)+' degrees: '+unresolved.map(([a,b])=>a.name+' / '+b.name));
  verify(t-h/2,h/2,unresolved,checkFloor);verify(t+h/2,h/2,unresolved,checkFloor);
}
for(let i=0;i<72;i++)verify((i+.5)*Math.PI/36,Math.PI/72,pairs,true);
console.log('Certified',pairs.length,'wing/solid pairs across 360 degrees in',intervals,'intervals. Lowest swept envelope relative to wall base:',certifiedFloor.toFixed(2),'mm.');
