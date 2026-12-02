// Each moving segment carries both a rigid sheet and a rear-facing cloth fan.
function drawHybridWings(frame, model, poly, line, mount=()=>{}) {
 const parts=Object.fromEntries(frame.parts.map(part=>[part.name,part]));
 for(const side of ['R','L'])for(const outer of [false,true]){
  const spar=parts[side+(outer?'/outer_spar':'/inner_spar')];
  const {p,q}=spar;
  const length=Math.hypot(q[1]-p[1],q[2]-p[2]),uy=(q[1]-p[1])/length,
        uz=(q[2]-p[2])/length,sign=Math.sign(uy);
  const at=(u,drop,dx)=>[p[0]+dx,p[1]+uy*u+sign*uz*drop,p[2]+uz*u-sign*uy*drop];
  const offset=outer?model.rear_offset_mm:-model.front_offset_mm;
  const rigid=(outer?model.outer_rigid_outline:model.rigid_outline).map(([u,v])=>at(u,v,offset));
  const skin=rigid.map(([x,y,z])=>[x+Math.sign(offset)*model.rigid_thickness_mm,y,z]);
  poly(rigid,'#202128');poly(skin,'#282930');
  for(let i=0;i<rigid.length;i++){
   const k=(i+1)%rigid.length;
   poly([rigid[i],rigid[k],skin[k],skin[i]],'#494950');
  }
  const clothPoint=([u,v])=>at(u,outer?0:model.inner_cloth_drop_mm,offset+v);
  poly((outer?model.cloth_outline:model.inner_cloth_outline).map(clothPoint),'#292a31');
  for(const [a,b] of (outer?model.cloth_rods:model.inner_cloth_rods))
   line(clothPoint(a),clothPoint(b),'#73747a',1.3);
  const leading=outer?[[30,0],[30+model.leading_rod_mm,2]]:[[41,0],[83,0]];
  line(...leading.map(clothPoint),'#767780',2);
  for(const [u,v] of (outer?model.cloth_mounts:model.rigid_mounts)){
   const a=at(u,v,Math.sign(offset)*1.85),b=at(u,v,offset);
   line(a,b,'#72747e',3);
   mount(a,b,spar.name);
  }
 }
}
