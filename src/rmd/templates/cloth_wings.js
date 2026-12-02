// The rigid shoulder sheet and the rear cloth fan attach to different members.
function drawHybridWings(frame, model, poly, line, mount=()=>{}) {
 const parts=Object.fromEntries(frame.parts.map(part=>[part.name,part]));
 for(const side of ['R','L'])for(const cloth of [false,true]){
  const {p,q}=parts[side+(cloth?'/outer_spar':'/inner_spar')];
  const length=Math.hypot(q[1]-p[1],q[2]-p[2]),uy=(q[1]-p[1])/length,
        uz=(q[2]-p[2])/length,sign=Math.sign(uy);
  const at=([u,v],dx)=>[p[0]+dx+(cloth?v:0),p[1]+uy*u+(cloth?0:sign*uz*v),p[2]+uz*u-(cloth?0:sign*uy*v)];
  const offset=cloth?model.rear_offset_mm:-model.front_offset_mm;
  const points=(cloth?model.cloth_outline:model.rigid_outline).map(point=>at(point,offset));
  poly(points,cloth?'#292a31':'#202128');
  if(cloth){
   for(const [a,b] of model.cloth_rods)line(at(a,offset),at(b,offset),'#73747a',1.3);
   const a=at([30,0],offset), b=at([30+model.leading_rod_mm,2],offset);
   line(a,b,'#767780',2);
  }else{
   const rear=points.map(([x,y,z])=>[x-model.rigid_thickness_mm,y,z]);
   poly(rear,'#282930');
   for(let i=0;i<points.length;i++){
    const k=(i+1)%points.length;
    poly([points[i],points[k],rear[k],rear[i]],'#494950');
   }
  }
  for(const point of (cloth?model.cloth_mounts:model.rigid_mounts)){
   const a=at(point,cloth?1.85:-1.85),b=at(point,offset);
   line(a,b,'#72747e',3);
   mount(a,b,cloth?parts[side+'/outer_spar'].name:parts[side+'/inner_spar'].name);
  }
 }
}
