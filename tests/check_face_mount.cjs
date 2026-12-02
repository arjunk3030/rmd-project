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
const wall=Math.min(...cfg.support_planes_x_mm)-2;
const faceBack=wall-model.gap;
const posts=model.post_centers.map(([u])=>[-u,input[2]+model.post_rise]);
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
const motor=frames[0].gears.find(g=>g.name==='motor_pinion').center;
const collar=Math.min(...posts.map(([y,z])=>Math.hypot(y-motor[1],z-motor[2])-5.5-5));
assert(Math.min(axial,moving,collar)>1);
assert(Math.abs(Math.max(...face.flatMap(p=>p.points.map(q=>q[0])))-wall)<1e-5);
console.log(frames.length,'poses, gap to moving geometry:',moving.toFixed(2),
            'mm; face axial gap:',axial.toFixed(2),'mm; motor collar to foot:',collar.toFixed(2),'mm');
