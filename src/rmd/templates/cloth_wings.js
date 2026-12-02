// Each pattern follows its own spar, including the axial offset between the links.
function drawWingPanels(frame, patterns, poly, line, cloth) {
 const parts=Object.fromEntries(frame.parts.map(part=>[part.name,part]));
 for(const side of ['R','L'])for(const [i,name] of ['inner_spar','outer_spar'].entries()){
  const {p,q}=parts[side+'/'+name], length=Math.hypot(q[1]-p[1],q[2]-p[2]);
  const uy=(q[1]-p[1])/length,uz=(q[2]-p[2])/length,sign=Math.sign(uy);
  const at=([u,v])=>cloth ? [p[0]+v,p[1]+uy*u,p[2]+uz*u] : [p[0]+Math.sign(p[0])*2.2,p[1]+uy*u+sign*uz*v,p[2]+uz*u-sign*uy*v];
  const {outline,lines}=patterns[i], points=outline.map(at);
  if(cloth){
   poly(points,i?'rgba(41,42,48,.94)':'rgba(32,33,38,.94)');
   for(let j=0;j<points.length;j++)line(points[j],points[(j+1)%points.length],'#52545c',.9);
   for(const [a,b] of lines)line(at(a),at(b),'#686b73',1.25);
  }else{
   // 2 mm sheet preview. Each sheet is rigidly attached to its own link.
   const back=points.map(([x,y,z])=>[x+Math.sign(x)*2,y,z]);
   poly(points,'#1c1d21');poly(back,i?'#28292f':'#222329');
   for(let j=0;j<points.length;j++){
    const k=(j+1)%points.length;
    poly([points[j],points[k],back[k],back[j]],'#3f4148');
   }
  }
 }
}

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
   const a=at([30,0],offset), b=at([150,0],offset);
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
