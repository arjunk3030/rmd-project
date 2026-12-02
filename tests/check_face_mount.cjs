// Check the viewer's actual front hardware polygons against each post section.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('outputs/working_mockup_3d.html','utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const elements = new Map();
let fills=0;
const ctx = new Proxy({}, {get: (_,key) => (...args) => {
  for(const v of args) if(typeof v==='number') assert(Number.isFinite(v));
  if(key==='fill') fills++;
},set:()=>true});
function element(id){
  if(!elements.has(id))elements.set(id,{value:id==='speed'?'1':0,
    checked:['cover','hardware','structure'].includes(id),width:980,height:640,style:{},
    parentElement:{style:{}},appendChild(){},getContext(){return ctx;}});
  return elements.get(id);
}
const sandbox={document:{getElementById:element,createElement(){return{};},body:{classList:{add(){}}}},
               window:{},console,requestAnimationFrame(){}};
vm.runInNewContext(script,sandbox);
const {frames,cfg,model,face,drawMockup}=vm.runInNewContext(
  '({frames:DATA,cfg:META.mockup_settings,model:META.face_mount,face:mountedFace,drawMockup})',sandbox);
assert(element('cover').checked && face.length>500);
let before=fills;element('cover').onchange();const visible=fills-before;
before=fills;element('cover').checked=false;element('cover').onchange();
assert.equal(visible-(fills-before),face.length);
const input=frames[0].parts.find(p=>p.name==='R/crank1').p;
const wall=Math.min(...cfg.support_planes_x_mm)-cfg.printed_wall.thickness/2;
const faceBack=wall-model.gap;
assert.equal(model.post_centers.length,3);
assert.equal(model.post_centers[0][1],model.post_centers[1][1]);
assert(model.post_centers[2][1]<model.post_centers[0][1] && model.post_centers[2][0]===0);
assert(cfg.shoulder_outline.length>100);
assert.equal(Math.abs(frames[0].parts.find(p=>p.name==='L/crank1').p[1]-input[1]),66);
const tipRadius=Math.max(...vm.runInNewContext('META.gear_profiles.printed25',sandbox).map(([u,v])=>Math.hypot(u,v)));
assert(Math.abs(cfg.printed_wall.input_height-tipRadius-3.5)<.05);
assert.equal(frames[0].parts.some(p=>p.name==='top_motor_shaft'),false);
for(const side of ['R','L']){
  const holes=frames[0].parts.find(p=>p.name===side+'/rocker1').p;
  assert(Math.abs(input[2]+40-(holes[2]+cfg.printed_wall.bore/2)-1.464)<.001);
}
const chin=input[2]-cfg.printed_wall.input_height+(cfg.printed_wall.height-model.height)/2;
const posts=model.post_centers.map(([u,v])=>[-u,chin+v]);
function distance(y,z,poly){
  let inside=false,min=Infinity;
  for(let i=0;i<poly.length;i++){
    const [,a,b]=poly[i],[,c,d]=poly[(i+1)%poly.length],dy=c-a,dz=d-b;
    const length=dy*dy+dz*dz;
    const t=length?Math.max(0,Math.min(1,((y-a)*dy+(z-b)*dz)/length)):0;
    min=Math.min(min,Math.hypot(y-a-t*dy,z-b-t*dz));
    if((b>z)!==(d>z)&&y<a+dy*(z-b)/dz)inside=!inside;
  }
  return inside?0:min;
}
let moving=Infinity, axial=Infinity;
for(const frame of frames){
  drawMockup(frame,cfg,poly=>{
    const xs=poly.map(p=>p[0]),lo=Math.min(...xs),hi=Math.max(...xs);
    axial=Math.min(axial,lo-faceBack);
    for(let i=1;i<model.post_profile.length;i++){
      const [a,ra]=model.post_profile[i-1],[b,rb]=model.post_profile[i];
      if(lo>wall-a||hi<wall-b)continue;
      for(const [y,z] of posts)moving=Math.min(moving,distance(y,z,poly)-Math.max(ra,rb));
    }
  },true,false,false);
}
assert(Math.min(axial,moving)>1, 'post clearance '+moving);
assert(Math.abs(Math.max(...face.flatMap(p=>p.points.map(q=>q[0])))-wall)<1e-5);
console.log(frames.length,'poses, gap to moving geometry:',moving.toFixed(2),
            'mm; face axial gap:',axial.toFixed(2),'mm');

// Conservative clearance check for the hybrid wings. Project each potential
// contact into the two axes perpendicular to the spacer, or use bounding boxes
// for the panels. The matching spar surface at the spacer seat is intentional.
const hybrid = vm.runInNewContext('META.hybrid_wing',sandbox);
const drawHybrid = vm.runInNewContext('drawHybridWings',sandbox);
const bounds = points => [0,1,2].map(i=>[Math.min(...points.map(p=>p[i])),Math.max(...points.map(p=>p[i]))]);
const boxGap = (a,b) => Math.hypot(...a.map(([lo,hi],i)=>Math.max(0,lo-b[i][1],b[i][0]-hi)));
let panelGap=Infinity, mountGap=Infinity;
for(const frame of frames){
  const panels=[], mounts=[], hardware=[];
  drawHybrid(frame,hybrid,p=>panels.push({p,b:bounds(p)}),()=>{},(a,b)=>mounts.push([a,b]));
  drawMockup(frame,cfg,(p,color)=>hardware.push({p,color,b:bounds(p)}),true,false,true);
  for(const {points:p} of face)hardware.push({p,b:bounds(p)});
  for(const panel of panels)for(const {p,b} of hardware){
    let gap=boxGap(panel.b,b);
    if(gap<4){
      // A plane through the wing face separates it from some objects whose
      // world-axis bounding boxes overlap it.
      const [a,v,w]=panel.p;
      const u=v.map((q,i)=>q-a[i]), t=w.map((q,i)=>q-a[i]);
      const n=[u[1]*t[2]-u[2]*t[1],u[2]*t[0]-u[0]*t[2],u[0]*t[1]-u[1]*t[0]];
      const len=Math.hypot(...n);
      if(len>1e-8){
        const d=p.map(q=>q.reduce((sum,x,i)=>sum+(x-a[i])*n[i]/len,0));
        gap=Math.max(gap,Math.min(...d),-Math.max(...d));
      }
    }
    panelGap=Math.min(panelGap,gap);
  }
  for(const [a,b] of mounts)for(const item of hardware){
    const [lo,hi]=item.b[0], from=Math.min(a[0],b[0]),to=Math.max(a[0],b[0]);
    if(hi<=from+1e-5||lo>=to-1e-5)continue;
    mountGap=Math.min(mountGap,distance(a[1],a[2],item.p)-hybrid.mount_radius_mm);
  }
}
console.log('Hybrid projected clearance:',panelGap.toFixed(2),'mm panels;',mountGap.toFixed(2),'mm spacers');
assert(panelGap>1 && mountGap>1);
