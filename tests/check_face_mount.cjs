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

const layouts=vm.runInNewContext('META.cloth_wings',sandbox);
assert.equal(layouts.length,2);
assert.deepEqual(Array.from(layouts,p=>p.lines.length),[2,3]);
assert.deepEqual(Array.from(vm.runInNewContext('META.rear_wings',sandbox),p=>p.lines.length),[3,5]);
element('membranes').checked=true;
vm.runInNewContext(`const originalWingDraw=drawWingPanels; let layers=[];
drawWingPanels=(...args)=>{layers.push(args[4]);originalWingDraw(...args);};`,sandbox);
for(let i=0;i<frames.length;i++){
  const layers=vm.runInNewContext('layers=[];frame='+i+';draw();layers',sandbox);
  assert.deepEqual(Array.from(layers),[false,true]);
}
console.log('Rigid and cloth layers drawn together in every saved pose');
